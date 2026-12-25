import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type MediaKind = 'image' | 'video' | 'audio';
export class MediaStoreUnavailable extends Error {}
export const mediaLimit = 40 * 1024 * 1024;
const allowedTypes: Record<MediaKind, string[]> = {
  image: ['image/png', 'image/jpeg', 'image/webp'], video: ['video/mp4', 'video/webm'], audio: ['audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/ogg'],
};

export function mediaType(kind: MediaKind, type: string) {
  const clean = type.split(';', 1)[0].toLowerCase().trim();
  if (!allowedTypes[kind].includes(clean)) throw new Error('Unsupported media type');
  return clean;
}

export class LocalMediaStore {
  readonly directory: string;

  constructor(directory = process.env.STORY_MEDIA_DIR ?? fileURLToPath(new URL('../../.tmp/media', import.meta.url))) {
    this.directory = resolve(directory);
  }

  path(key: string) {
    if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Invalid storage key');
    return join(this.directory, key);
  }

  async put(bytes: Uint8Array, validate?: (path: string) => Promise<void>) {
    if (!bytes.length || bytes.length > mediaLimit) throw new Error('Media exceeds upload size or is empty');
    const key = createHash('sha256').update(bytes).digest('hex');
    await mkdir(this.directory, { recursive: true });
    const temporary = join(this.directory, `${key}.${randomUUID()}`);
    try {
      await writeFile(temporary, bytes, { flag: 'wx' });
      await validate?.(temporary);
      await rename(temporary, this.path(key));
    } finally {
      await unlink(temporary).catch((error) => { if (error.code !== 'ENOENT') throw error; });
    }
    return key;
  }

  async localPath(key: string) { return this.path(key); }

  async read(key: string) { return readFile(await this.localPath(key)); }

  async remove(key: string) { await unlink(this.path(key)).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; }); }

  async verifyStoredObject(key: string) {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(this.path(key))) hash.update(chunk);
    return hash.digest('hex') === key;
  }

  putVerified(bytes: Uint8Array, kind: MediaKind, mime: string) {
    return this.put(bytes, (path) => this.inspectPath(path, kind, mime));
  }

  async inspect(key: string, kind: MediaKind, mime: string) {
    return this.inspectPath(await this.localPath(key), kind, mime);
  }

  private async inspectPath(path: string, kind: MediaKind, mime: string) {
    const report = await new Promise<string>((resolveReport, reject) => {
      const child = spawn(process.env.FFPROBE_PATH ?? 'ffprobe', ['-v', 'error', '-protocol_whitelist', 'file,pipe',
        '-format_whitelist', 'png_pipe,jpeg_pipe,webp_pipe,image2,mov,matroska,webm,mp3,wav,ogg', '-show_entries',
        'format=format_name:stream=codec_type,codec_name', '-of', 'json', path],
      { signal: AbortSignal.timeout(10_000), stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
      let output = '';
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        output += chunk;
        if (output.length > 64_000) child.kill();
      });
      child.once('error', reject);
      child.once('close', (code) => code === 0 ? resolveReport(output) : reject(new Error('Media cannot be decoded')));
    });
    const result = JSON.parse(report) as { format?: { format_name?: string }; streams?: { codec_type: string; codec_name: string }[] };
    const formats: Record<string, RegExp> = { 'image/png': /^(png_pipe|image2)$/, 'image/jpeg': /^(jpeg_pipe|image2)$/, 'image/webp': /^webp_pipe$/,
      'video/mp4': /(^|,)mp4(,|$)/, 'video/webm': /(^|,)webm(,|$)/, 'audio/mpeg': /^mp3$/, 'audio/wav': /^wav$/, 'audio/mp4': /(^|,)mp4(,|$)/, 'audio/ogg': /^ogg$/ };
    const streamType = kind === 'audio' ? 'audio' : 'video';
    if (!formats[mime]?.test(result.format?.format_name ?? '') || !result.streams?.some((stream) => stream.codec_type === streamType)) {
      throw new Error('Media contents do not match the declared format');
    }
  }
}
