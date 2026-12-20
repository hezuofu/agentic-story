import { execFile } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { mediaLimit, mediaType, type MediaKind } from './media-store.js';

export class ProviderRejected extends Error {}
export type MediaResult = { state: 'pending'; id: string } | { state: 'ready'; mime: string; bytes: Uint8Array };
export type MediaInput = { references: { name: string; mime: string; path: string }[]; aspectRatio?: string; seconds?: number };
export interface MediaProvider {
  id: string;
  models: Partial<Record<MediaKind, string>>;
  referenceKinds?: MediaKind[];
  submit(kind: MediaKind, model: string, prompt: string, key: string, input?: MediaInput): Promise<MediaResult>;
  poll(kind: MediaKind, id: string, model?: string): Promise<MediaResult>;
}

type Json = Record<string, any>;

async function bytesFrom(response: Response) {
  if (!response.ok || !response.body) throw new Error('Provider media download failed');
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > mediaLimit) throw new Error('Provider media exceeds size limit');
      parts.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  return Buffer.concat(parts, size);
}

function httpMediaProvider(env: NodeJS.ProcessEnv): MediaProvider | undefined {
  if (!env.STORY_MEDIA_BASE_URL) return undefined;
  const base = new URL(env.STORY_MEDIA_BASE_URL.endsWith('/') ? env.STORY_MEDIA_BASE_URL : `${env.STORY_MEDIA_BASE_URL}/`);
  if (base.protocol !== 'https:' && base.hostname !== 'localhost' && base.hostname !== '127.0.0.1') throw new Error('Media provider requires HTTPS');
  const resultHosts = new Set([base.hostname, ...(env.STORY_MEDIA_RESULT_HOSTS ?? '').split(',').map((host) => host.trim()).filter(Boolean)]);
  const models = { image: env.STORY_IMAGE_MODEL, video: env.STORY_VIDEO_MODEL, audio: env.STORY_AUDIO_MODEL };
  const agnesVideo = env.STORY_VIDEO_PROTOCOL === 'agnes';
  const referenceKinds = (['image', 'video'] as const).filter((kind) => Boolean(kind === 'image' ? env.STORY_IMAGE_REFERENCE_FIELD : !agnesVideo && env.STORY_VIDEO_REFERENCE_FIELD));
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (env.STORY_MEDIA_API_KEY) headers.Authorization = `Bearer ${env.STORY_MEDIA_API_KEY}`;
  const defaultMime = { image: 'image/png', video: 'video/mp4', audio: 'audio/mpeg' };
  const request = async (path: string, options: RequestInit = {}) => {
    const target = new URL(path, base);
    if (target.origin !== base.origin) throw new Error('Invalid media provider route');
    const response = await fetch(target, { ...options, headers: { ...headers, ...options.headers }, signal: AbortSignal.timeout(30_000), redirect: 'error' });
    if (!response.ok) {
      if ([400, 401, 403, 404, 422, 429].includes(response.status)) throw new ProviderRejected(`Media provider HTTP ${response.status}`);
      throw new Error(`Media provider HTTP ${response.status}`);
    }
    return response;
  };
  const result = async (kind: MediaKind, response: Response): Promise<MediaResult> => {
    const type = response.headers.get('content-type') ?? '';
    if (/^(image|video|audio)\//.test(type)) return { state: 'ready', mime: mediaType(kind, type), bytes: await bytesFrom(response) };
    const json: Json = JSON.parse((await bytesFrom(response)).toString('utf8'));
    const inner: Json = Array.isArray(json.data) ? (json.data[0] ?? {}) : (json.data ?? {});
    const status = String(inner.status ?? json.status ?? '').toLowerCase();
    if (['failed', 'failure', 'cancelled', 'canceled', 'error'].includes(status)) throw new ProviderRejected(`Media provider task ${status}`);
    const b64 = inner.b64_json ?? json.b64_json;
    if (typeof b64 === 'string') return { state: 'ready', mime: mediaType(kind, inner.mime_type ?? defaultMime[kind]), bytes: Buffer.from(b64, 'base64') };
    const remoteUrl = inner.url ?? inner.video_url ?? json.url ?? json.video_url ?? inner.output?.url ?? json.output?.url;
    if (typeof remoteUrl === 'string') {
      const url = new URL(remoteUrl);
      if (url.protocol !== 'https:' || !resultHosts.has(url.hostname) || url.username || url.password) throw new Error('Media result host is not configured');
      const media = await fetch(url, { signal: AbortSignal.timeout(30_000), redirect: 'error' });
      const contentType = media.headers.get('content-type')?.split(';')[0];
      return { state: 'ready', mime: mediaType(kind, contentType === 'application/octet-stream' ? defaultMime[kind] : contentType ?? defaultMime[kind]), bytes: await bytesFrom(media) };
    }
    const id = (agnesVideo && kind === 'video' ? inner.video_id ?? json.video_id : undefined) ?? inner.task_id ?? json.task_id ?? inner.id ?? json.id;
    if (typeof id === 'string' && id.length <= 200) return { state: 'pending', id };
    throw new Error('Media provider response did not contain a result or task ID');
  };
  return {
    id: env.STORY_MEDIA_PROVIDER_ID ?? 'http', models, referenceKinds,
    async submit(kind, model, prompt, key, input) {
      const path = kind === 'image' ? 'images/generations' : kind === 'audio' ? 'audio/speech' : env.STORY_VIDEO_SUBMIT_PATH ?? 'videos';
      const body: Record<string, unknown> = kind === 'audio' ? { model, input: prompt, voice: env.STORY_AUDIO_VOICE ?? 'alloy' }
        : kind === 'image' ? { model, prompt, n: 1, response_format: 'b64_json' }
          : agnesVideo ? { model, prompt, mode: 'text', size: '720P', aspect_ratio: input?.aspectRatio ?? '9:16',
            seconds: String(Math.min(12, Math.max(4, Math.round(input?.seconds ?? 5)))) }
          : { model, prompt, ...(env.STORY_VIDEO_MODE ? { mode: env.STORY_VIDEO_MODE } : {}) };
      const field = kind === 'image' ? env.STORY_IMAGE_REFERENCE_FIELD : kind === 'video' ? env.STORY_VIDEO_REFERENCE_FIELD : undefined;
      if (field && input?.references.length && !(agnesVideo && kind === 'video')) {
        const images = [];
        let total = 0;
        for (const reference of input.references) {
          const bytes = await readFile(reference.path);
          total += bytes.length;
          if (total > mediaLimit) throw new ProviderRejected('Reference images exceed size limit');
          images.push(`data:${reference.mime};base64,${bytes.toString('base64')}`);
        }
        body[field] = images;
      }
      return result(kind, await request(path, { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify(body) }));
    },
    async poll(kind, id, model) {
      if (agnesVideo && kind === 'video') {
        const params = new URLSearchParams({ video_id: id, model_name: model ?? models.video ?? '' });
        return result(kind, await request(`/agnesapi?${params}`));
      }
      const template = env.STORY_MEDIA_POLL_PATH ?? 'videos/{id}';
      const response = await request(template.replace('{id}', encodeURIComponent(id)));
      const content = env.STORY_VIDEO_CONTENT_PATH;
      if (kind === 'video' && content && response.headers.get('content-type')?.includes('json')) {
        const json = await response.clone().json() as Json;
        const status = String(json.data?.status ?? json.status ?? '').toLowerCase();
        if (['completed', 'succeeded', 'success'].includes(status)) {
          return result(kind, await request(content.replace('{id}', encodeURIComponent(id))));
        }
      }
      return result(kind, response);
    },
  };
}

export function configuredMediaProvider(env = process.env): MediaProvider | undefined {
  const http = httpMediaProvider(env);
  if (env.STORY_LOCAL_ENGLISH_TTS !== '1' || http?.models.audio) return http;
  return {
    id: http?.id ?? 'local-speech',
    models: { ...http?.models, audio: 'flite-en' },
    referenceKinds: http?.referenceKinds,
    async submit(kind, model, prompt, key, input) {
      if (kind !== 'audio' || model !== 'flite-en') {
        if (!http) throw new ProviderRejected('No provider for this media type');
        return http.submit(kind, model, prompt, key, input);
      }
      if (!/^[\x20-\x7e\r\n\t]{1,3000}$/.test(prompt) || !/[a-z]/i.test(prompt)) {
        throw new ProviderRejected('Local English TTS requires English text (up to 3000 characters)');
      }
      const root = await realpath(tmpdir());
      const directory = await mkdtemp(join(root, 'story-tts-'));
      try {
        await writeFile(join(directory, 'input.txt'), prompt, 'utf8');
        await promisify(execFile)(env.FFMPEG_PATH ?? 'ffmpeg', [
          '-v', 'error', '-nostdin', '-f', 'lavfi', '-i', 'flite=textfile=input.txt:voice=slt', '-t', '180', '-c:a', 'pcm_s16le', 'voice.wav',
        ], { cwd: directory, timeout: 30_000, windowsHide: true });
        return { state: 'ready', mime: 'audio/wav', bytes: await readFile(join(directory, 'voice.wav')) };
      } catch {
        throw new ProviderRejected('Local speech synthesis failed');
      } finally {
        if (dirname(directory) === root && basename(directory).startsWith('story-tts-')) await rm(directory, { recursive: true, force: true });
      }
    },
    async poll(kind, id, model) {
      if (!http) throw new ProviderRejected('Local speech has no remote task');
      return http.poll(kind, id, model);
    },
  };
}
