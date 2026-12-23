import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import type { Database, Queries } from './db.js';
import { maintainJobLease } from './job-lease.js';
import { LocalMediaStore } from './media-store.js';
import type { Export, MediaClip, Tracks } from './timeline.js';

const execute = promisify(execFile);
const formatOptions = ['-protocol_whitelist', 'file,pipe', '-format_whitelist', 'png_pipe,jpeg_pipe,webp_pipe,image2,mov,matroska,webm,mp3,wav,ogg'];

function srtTime(seconds: number) {
  let ms = Math.round(seconds * 1000);
  const hours = Math.floor(ms / 3_600_000);
  ms %= 3_600_000;
  return `${String(hours).padStart(2, '0')}:${String(Math.floor(ms / 60_000)).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
}

async function renderMp4(db: Queries, store: LocalMediaStore, job: Export) {
  const { rows: [timeline] } = await db.query<{ tracks: Tracks }>(`SELECT tracks FROM story_timelines
    WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4`, [job.workspace_id, job.project_id, job.episode_id, job.timeline_id]);
  if (!timeline) throw new Error('Timeline revision missing');
  const { tracks } = timeline;
  const input = async (clip: MediaClip) => {
    const { rows: [asset] } = await db.query<{ kind: string; storage_key: string }>(`SELECT kind, storage_key FROM story_media_assets
      WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND version = $4`, [job.workspace_id, job.project_id, clip.asset, clip.version]);
    if (!asset) throw new Error('Media version missing');
    return { ...asset, path: await store.localPath(asset.storage_key) };
  };
  const clips: Awaited<ReturnType<typeof input>>[] = [];
  const audio: typeof clips = [];
  for (const clip of tracks.video) clips.push(await input(clip));
  for (const clip of tracks.audio) audio.push(await input(clip));
  const tempRoot = await realpath(tmpdir());
  const work = await mkdtemp(join(tempRoot, 'story-render-'));
  try {
    const duration = tracks.video.reduce((sum, clip) => sum + clip.duration, 0).toFixed(3);
    const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-filter_complex_threads', '2'];
    for (const clip of [...clips, ...audio]) args.push('-threads', '2', ...formatOptions, '-i', clip.path);
    if (tracks.subtitles.length) {
      const captions = tracks.subtitles.map((item, index) => `${index + 1}\n${srtTime(item.at)} --> ${srtTime(item.at + item.duration)}\n${item.text.replace(/</g, '‹').replace(/>/g, '›')}`);
      const captionPath = join(work, 'captions.srt');
      await writeFile(captionPath, captions.join('\n\n') + '\n', 'utf8');
      args.push('-protocol_whitelist', 'file,pipe', '-f', 'srt', '-i', captionPath);
    }
    const filters = tracks.video.map((clip, index) => {
      const head = clips[index].kind === 'image' ? '' : `trim=start=${clip.start}:duration=${clip.duration},`;
      return `[${index}:v]${head}setpts=PTS-STARTPTS,scale=${job.width}:${job.height}:force_original_aspect_ratio=decrease:force_divisible_by=2,` +
        `pad=${job.width}:${job.height}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,fps=${job.fps},` +
        `tpad=stop_mode=clone:stop_duration=${clip.duration},trim=duration=${clip.duration}[v${index}]`;
    });
    filters.push(tracks.video.map((_, index) => `[v${index}]`).join('') + `concat=n=${tracks.video.length}:v=1:a=0[v]`);
    if (audio.length) {
      for (const [index, clip] of tracks.audio.entries()) filters.push(`[${clips.length + index}:a]atrim=start=${clip.start}:duration=${clip.duration},` +
        `asetpts=PTS-STARTPTS,aresample=48000,volume=${clip.volume},adelay=${Math.round(clip.at * 1000)}:all=1[a${index}]`);
      filters.push(tracks.audio.map((_, index) => `[a${index}]`).join('') + `amix=inputs=${audio.length}:normalize=0,alimiter=limit=0.95,apad[a]`);
    }
    args.push('-filter_complex', filters.join(';'), '-map', '[v]');
    if (audio.length) args.push('-map', '[a]', '-c:a', 'aac', '-b:a', '96k');
    if (tracks.subtitles.length) args.push('-map', `${clips.length + audio.length}:s`, '-c:s', 'mov_text', '-disposition:s:0', 'default');
    const output = join(work, 'story.mp4');
    args.push('-t', duration, '-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast', '-crf', '24', '-maxrate', '1450k', '-bufsize', '2900k',
      '-movflags', '+faststart', '-f', 'mp4', output);
    await execute(process.env.FFMPEG_PATH ?? 'ffmpeg', args, { timeout: 240_000, maxBuffer: 256_000, windowsHide: true });
    const content = await readFile(output);
    return await store.putVerified(content, 'video', 'video/mp4');
  } finally {
    if (dirname(work) === tempRoot && basename(work).startsWith('story-render-')) await rm(work, { recursive: true, force: true });
  }
}

export async function runExportJob(db: Database, store: LocalMediaStore) {
  const lease = randomUUID();
  const job = await db.transaction(async (client) => {
    const { rows: [candidate] } = await client.query<Export>(`SELECT * FROM story_exports
      WHERE status = 'queued' OR (status = 'running' AND lease_until <= now())
      ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED`);
    if (!candidate) return null;
    await client.query(`UPDATE story_exports SET status = 'running', lease = $5, lease_until = now() + interval '5 minutes', attempts = attempts + 1
      WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4`,
    [candidate.workspace_id, candidate.project_id, candidate.episode_id, candidate.id, lease]);
    return candidate;
  });
  if (!job) return false;
  const keys = [job.workspace_id, job.project_id, job.episode_id, job.id, lease];
  const stopRenewing = maintainJobLease(() => db.query(`UPDATE story_exports SET lease_until = now() + interval '5 minutes'
    WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4 AND lease = $5`, keys));
  let storage: string | null = null;
  try { storage = await renderMp4(db, store, job); } catch (error) {
    console.error('Story render failed', { id: job.id, code: (error as NodeJS.ErrnoException)?.code });
  } finally { await stopRenewing(); }
  await db.query(`UPDATE story_exports SET status = $6, storage_key = $7, error = $8, lease = NULL, lease_until = NULL
    WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4 AND lease = $5`,
  [...keys, storage ? 'succeeded' : 'failed', storage, storage ? null : '渲染失败，请检查素材和 FFmpeg']);
  return true;
}

export function startExportWorker(db: Database, store: LocalMediaStore) {
  let active: Promise<unknown> | undefined;
  const timer = setInterval(() => {
    if (active) return;
    active = runExportJob(db, store).catch(() => console.error('Export worker database operation failed')).finally(() => { active = undefined; });
  }, 1000);
  return async () => { clearInterval(timer); await active; };
}
