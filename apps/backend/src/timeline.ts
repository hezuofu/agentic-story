import { randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import type { Database, Queries } from './db.js';
import { findAsset, mediaList } from './media.js';
import { auditWriting, WritingError, writingText } from './writing.js';
import { episodeBoards } from './production.js';
import { shotMedia } from './shot-media.js';

export type MediaClip = { asset: string; version: number; start: number; duration: number };
export type AudioClip = MediaClip & { at: number; volume: number };
export type Caption = { at: number; duration: number; text: string };
export type Tracks = { video: MediaClip[]; audio: AudioClip[]; subtitles: Caption[] };
export type Timeline = { id: string; tracks: Tracks };
export type RenderMode = 'preview' | 'final';
export function exportDimensions(ratio: string, mode: RenderMode) {
  const short = mode === 'preview' ? 360 : 720;
  const long = mode === 'preview' ? 640 : 1280;
  return { width: ratio === '16:9' ? long : short, height: ratio === '9:16' ? long : short };
}
export type Export = { workspace_id: string; project_id: string; episode_id: string; id: string; timeline_id: string; mode: RenderMode;
  width: number; height: number; fps: number; status: string; attempts: number; storage_key: string | null; error: string | null };

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new WritingError(400, '时间线结构无效');
  return value as Record<string, unknown>;
}

function range(value: unknown, min: number, max: number, name: string) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new WritingError(400, `${name}须在 ${min} 到 ${max} 之间`);
  return Math.round(value * 1000) / 1000;
}

export function parseTracks(value: unknown): Tracks {
  const track = record(value);
  const video = track.video;
  const audio = track.audio ?? [];
  const subtitles = track.subtitles ?? [];
  if (!Array.isArray(video) || video.length < 1 || video.length > 24 || !Array.isArray(audio) || audio.length > 24 || !Array.isArray(subtitles) || subtitles.length > 120) {
    throw new WritingError(400, '时间线须含 1 至 24 个画面片段，最多 24 个音频片段和 120 条字幕');
  }
  const clip = (item: Record<string, unknown>): MediaClip => {
    if (!Number.isInteger(item.version)) throw new WritingError(400, '素材版本须为整数');
    return { asset: writingText(item.asset, 80), version: range(item.version, 1, 2147483647, '素材版本'),
      start: range(item.start ?? 0, 0, 3600, '素材起点'), duration: range(item.duration, 0.2, 60, '片段时长') };
  };
  const scenes = video.map((item) => clip(record(item)));
  const seconds = scenes.reduce((sum, entry) => sum + entry.duration, 0);
  if (seconds > 180.001) throw new WritingError(400, '成片时长最多 180 秒');
  const sources = audio.map((item) => {
    const entry = record(item);
    return { ...clip(entry), at: range(entry.at ?? 0, 0, seconds, '音频起点'), volume: range(entry.volume ?? 1, 0, 2, '音量') };
  });
  const captions = subtitles.map((item) => {
    const entry = record(item);
    const text = writingText(entry.text, 500).replace(/\r\n?/g, '\n').split('\n').map((line) => line.trim()).filter(Boolean).join('\n');
    return { at: range(entry.at, 0, seconds, '字幕起点'), duration: range(entry.duration, 0.2, 60, '字幕时长'), text };
  }).sort((a, b) => a.at - b.at);
  if ([...sources, ...captions].some((item) => item.at + item.duration > seconds + 0.001)) throw new WritingError(400, '音频或字幕超出成片时长');
  if (captions.some((item, index) => index > 0 && captions[index - 1].at + captions[index - 1].duration > item.at + 0.001)) {
    throw new WritingError(400, '字幕时间不能重叠');
  }
  return { video: scenes, audio: sources, subtitles: captions };
}

export async function timelineData(db: Queries, actor: Identity, project: string, episode: string) {
  const keys = [actor.workspace_id, project, episode];
  const { rows: [record] } = await db.query<{ title: string; current_timeline: string | null }>(`SELECT title, current_timeline FROM story_episodes
    WHERE workspace_id = $1 AND project_id = $2 AND id = $3`, keys);
  if (!record) throw new WritingError(404, '剧集不存在');
  const { rows: [current] } = await db.query<Timeline>(`SELECT id, tracks FROM story_timelines
    WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4`, [...keys, record.current_timeline]);
  const { rows: exports } = await db.query<Export>(`SELECT id, timeline_id, status, attempts, mode, error FROM story_exports
    WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 ORDER BY created_at DESC LIMIT 50`, keys);
  return { episode: record, current, exports, assets: (await mediaList(db, actor, project)).assets };
}

export async function saveTimeline(db: Database, actor: Identity, project: string, episode: string, tracks: Tracks, expected: string, request: string) {
  return db.transaction((client) => writeTimeline(client, actor, project, episode, tracks, expected, request));
}

async function writeTimeline(client: Queries, actor: Identity, project: string, episode: string, tracks: Tracks, expected: string, request: string) {
  const id = randomUUID();
    const keys = [actor.workspace_id, project, episode];
    const { rows: [current] } = await client.query<{ current_timeline: string | null }>(`SELECT current_timeline FROM story_episodes
      WHERE workspace_id = $1 AND project_id = $2 AND id = $3 FOR UPDATE`, keys);
    if (!current) throw new WritingError(404, '剧集不存在');
    if ((current.current_timeline ?? '') !== expected) throw new WritingError(409, '时间线已经变化');
    for (const [format, clips] of [['video', tracks.video], ['audio', tracks.audio]] as const) {
      for (const clip of clips) {
        const asset = await findAsset(client, actor, project, clip.asset, clip.version);
        if (format === 'audio' ? asset.kind !== 'audio' : asset.kind === 'audio') throw new WritingError(400, '素材类型与轨道不符');
      }
    }
    await client.query(`INSERT INTO story_timelines (workspace_id, project_id, episode_id, id, parent_id, tracks)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb)`, [...keys, id, current.current_timeline, JSON.stringify(tracks)]);
    for (const clip of [...tracks.video, ...tracks.audio]) await client.query(`INSERT INTO story_timeline_media_refs
      (workspace_id, project_id, episode_id, timeline_id, asset_id, asset_version) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
    [...keys, id, clip.asset, clip.version]);
    await client.query(`UPDATE story_episodes SET current_timeline = $4 WHERE workspace_id = $1 AND project_id = $2 AND id = $3`, [...keys, id]);
    await auditWriting(client, actor, project, 'timeline.saved', request);
    return id;
}

export async function enqueueExport(db: Database, actor: Identity, project: string, episode: string, timeline: string, mode: RenderMode, request: string) {
  return db.transaction(async (client) => {
    const keys = [actor.workspace_id, project, episode, timeline];
    const { rowCount } = await client.query(`SELECT id FROM story_timelines WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4`, keys);
    if (!rowCount) throw new WritingError(404, '时间线不存在');
    const { rows: [settings] } = await client.query<{ aspect_ratio: string }>('SELECT aspect_ratio FROM story_projects WHERE workspace_id = $1 AND id = $2', keys.slice(0, 2));
    const { width, height } = exportDimensions(settings.aspect_ratio, mode);
    const { rows: [render] } = await client.query<Pick<Export, 'id' | 'status'>>(`INSERT INTO story_exports
      (workspace_id, project_id, episode_id, timeline_id, mode, id, width, height, fps) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,30)
      ON CONFLICT (workspace_id, project_id, episode_id, timeline_id, mode) DO UPDATE SET
      status = CASE WHEN story_exports.status = 'failed' THEN 'queued' ELSE story_exports.status END, error = NULL RETURNING id, status`,
    [...keys, mode, randomUUID(), width, height]);
    await auditWriting(client, actor, project, `export.${mode}_requested`, request);
    return render;
  });
}

export async function importShotTimeline(db: Database, actor: Identity, project: string, episode: string, board: string, expected: string, request: string,
  audioMode: 'preserve' | 'replace' = 'preserve') {
  return db.transaction(async (client) => {
    const scope = [actor.workspace_id, project, episode];
    const { rows: [record] } = await client.query<{ current_timeline: string | null }>(`SELECT current_timeline FROM story_episodes
      WHERE workspace_id = $1 AND project_id = $2 AND id = $3 FOR UPDATE`, scope);
    if (!record) throw new WritingError(404, '剧集不存在');
    if ((record.current_timeline ?? '') !== expected) throw new WritingError(409, '时间线已经变化');
    const production = await episodeBoards(client, actor, project, episode);
    if (production.episode.adopted_board !== board) throw new WritingError(409, '已采用的分镜已变化');
    const { adopted } = await shotMedia(client, actor, project, episode, board);
    const shots = production.boards[0].scenes.flatMap((scene) => scene.shots);
    const video = shots.map((shot, index) => {
      const item = adopted.find((entry) => entry.shot_index === index && entry.kind === 'video') ??
        adopted.find((entry) => entry.shot_index === index && entry.kind === 'image');
      if (!item) throw new WritingError(409, `镜头 ${index + 1} 尚未采用画面`);
      return { asset: item.asset_id, version: item.asset_version, start: 0, duration: Math.round(shot.seconds * 1000) / 1000 };
    });
    const { rows: [previous] } = await client.query<Timeline>(`SELECT id, tracks FROM story_timelines
      WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4`, [...scope, record.current_timeline]);
    let audio = previous?.tracks.audio ?? [];
    if (!previous || audioMode === 'replace') {
      const byShot = new Map(adopted.filter((item) => item.kind === 'audio').map((item) => [item.shot_index, item]));
      let atMs = 0;
      audio = video.flatMap((clip, index) => {
        const at = atMs / 1000;
        atMs += Math.round(clip.duration * 1000);
        const item = byShot.get(index);
        return item ? [{ asset: item.asset_id, version: item.asset_version, start: 0, duration: clip.duration, at, volume: 1 }] : [];
      });
      if (previous && !audio.length) throw new WritingError(409, '当前分镜未采用镜头音频，原音频轨未修改');
    }
    const tracks = parseTracks({ video, audio, subtitles: previous?.tracks.subtitles ?? [] });
    return writeTimeline(client, actor, project, episode, tracks, expected, request);
  });
}

export async function getExport(db: Queries, actor: Identity, project: string, episode: string, id: string) {
  const { rows: [render] } = await db.query<Export>(`SELECT * FROM story_exports WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4`,
    [actor.workspace_id, project, episode, id]);
  if (!render) throw new WritingError(404, '导出任务不存在');
  return render;
}
