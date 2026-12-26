import { randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import type { Database, Queries } from './db.js';
import { exportDimensions, type Tracks } from './timeline.js';
import { auditWriting, WritingError } from './writing.js';
import { uiText, type UiLocale } from './ui-locale.js';

export type DeliveryCheck = { key: string; title: string; detail: string; state: '通过' | '越界' | '缺失' };
export type DeliveryResult = {
  checks: DeliveryCheck[]; blockers: string[]; passed: boolean;
  duration: number; timelineId: string | null; clips: number;
};

export class DeliveryBlocked extends WritingError {
  constructor(readonly blockers: string[]) { super(409, `交付检查未通过：${blockers.join('；')}`); }
}

const scope = (actor: Identity, project: string) => [actor.workspace_id, project];

/** 增量 4：导出前只读检查画面缺失、旧素材引用、时长、音频与字幕越界。 */
export async function deliveryChecks(db: Queries, actor: Identity, project: string,
  episode: string, timelineId?: string, locale: UiLocale = 'zh-CN'): Promise<DeliveryResult> {
  const text = (zh: string, en: string) => uiText(locale, zh, en);
  const keys = scope(actor, project);
  const { rows: [episodeRow] } = await db.query<{ current_timeline: string | null; adopted_board: string | null }>(
    'SELECT current_timeline, adopted_board FROM story_episodes WHERE workspace_id = $1 AND project_id = $2 AND id = $3',
    [...keys, episode]);
  if (!episodeRow) throw new WritingError(404, '剧集不存在');
  const id = timelineId ?? episodeRow.current_timeline;
  const { rows: [timeline] } = await db.query<{ id: string; tracks: Tracks }>(
    `SELECT id, tracks FROM story_timelines
      WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND ($4::text IS NULL OR id = $4)
      ORDER BY created_at DESC, id LIMIT 1`, [...keys, episode, id ?? null]);
  const tracks: Tracks = timeline?.tracks ?? { video: [], audio: [], subtitles: [] };
  const { rows: [board] } = await db.query<{ scenes: unknown }>(
    `SELECT scenes FROM story_board_revisions
      WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4`,
    [...keys, episode, episodeRow.adopted_board ?? '']);
  const expectedShots = board && Array.isArray(board.scenes)
    ? (board.scenes as { shots?: unknown[] }[]).reduce((n, scene) => n + (scene.shots?.length ?? 0), 0) : 0;
  const duration = tracks.video.reduce((sum, clip) => sum + (Number(clip.duration) || 0), 0);
  const { rows: [impacts] } = await db.query<{ stale: number }>(
    `SELECT count(*)::int AS stale FROM story_change_impacts
      WHERE workspace_id = $1 AND project_id = $2 AND state = 'needs_update' AND target_kind IN ('shot', 'timeline')`, keys);
  const { rows: adopted } = await db.query<{ asset_id: string; asset_version: number }>(
    `SELECT asset_id, asset_version FROM story_shot_media
      WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND kind <> 'audio'`, [...keys, episode]);
  const adoptedKeys = new Set(adopted.map((item) => `${item.asset_id}:${item.asset_version}`));
  const staleClips = tracks.video.filter((clip) => !adoptedKeys.has(`${clip.asset}:${clip.version}`)).length;
  const invalidVideo = tracks.video.filter((clip) => !(Number(clip.duration) > 0) || Number(clip.start) < 0);
  const audioOver = tracks.audio.filter((clip) => Number(clip.at) + Number(clip.duration) > duration + 0.001);
  const captionOver = tracks.subtitles.filter((item) => Number(item.at) + Number(item.duration) > duration + 0.001);

  const checks: DeliveryCheck[] = [
    {
      key: 'visual_missing', title: '画面缺失',
      detail: text(`${tracks.video.length} 个画面片段 / ${expectedShots} 个已采用镜头`, `${tracks.video.length} visual clips / ${expectedShots} approved shots`),
      state: tracks.video.length === 0 || (expectedShots > 0 && tracks.video.length < expectedShots) || invalidVideo.length ? '缺失' : '通过',
    },
    {
      key: 'stale_refs', title: '旧素材引用',
      detail: text(`${staleClips} 个片段引用非采用版本 · ${impacts.stale} 项待更新`, `${staleClips} clips reference unapproved versions · ${impacts.stale} items need updates`),
      state: staleClips || impacts.stale ? '越界' : '通过',
    },
    {
      key: 'duration', title: '时长与片段',
      detail: text(`总时长 ${duration.toFixed(2)}s · ${invalidVideo.length} 个无效片段`, `Duration ${duration.toFixed(2)}s · ${invalidVideo.length} invalid clips`),
      state: duration <= 0 || duration > 3600 || invalidVideo.length ? '缺失' : '通过',
    },
    {
      key: 'audio_bounds', title: '音频轨道边界',
      detail: text(`${tracks.audio.length} 条音轨 · ${audioOver.length} 条越界`, `${tracks.audio.length} audio clips · ${audioOver.length} out of bounds`),
      state: audioOver.length ? '越界' : '通过',
    },
    {
      key: 'caption_bounds', title: '字幕时间点',
      detail: text(`${tracks.subtitles.length} 条字幕 · ${captionOver.length} 条越界`, `${tracks.subtitles.length} subtitles · ${captionOver.length} out of bounds`),
      state: captionOver.length ? '越界' : '通过',
    },
    {
      key: 'input_snapshot', title: '输入版本固定',
      detail: timeline
        ? text(`时间线 ${timeline.id} · 片段绑定具体资产版本`, `Timeline ${timeline.id} · Clips use pinned asset versions`)
        : text('尚无时间线', 'No timeline yet'),
      state: timeline ? '通过' : '缺失',
    },
  ];
  const blockers = checks.filter((c) => c.state !== '通过').map((c) => `${c.title}：${c.detail}`);
  return {
    checks, blockers, passed: blockers.length === 0,
    duration, timelineId: timeline?.id ?? null, clips: tracks.video.length + tracks.audio.length,
  };
}

/** 提交导出：失败项阻止提交；通过则创建 queued 导出并记录固定输入版本快照。 */
export async function submitExport(db: Database, actor: Identity, project: string, input: {
  episode: string; timeline?: string; mode?: 'preview' | 'final'; allowStale?: boolean;
}, request: string) {
  const checks = await deliveryChecks(db, actor, project, input.episode, input.timeline);
  if (!checks.timelineId) throw new DeliveryBlocked(['尚无时间线，无法提交导出']);
  const blockers = input.allowStale
    ? checks.blockers.filter((text) => !text.startsWith('旧素材引用')) : checks.blockers;
  if (blockers.length) throw new DeliveryBlocked(blockers);
  const mode = input.mode ?? 'final';
  const keys = scope(actor, project);
  return db.transaction(async (client) => {
    const { rows: [settings] } = await client.query<{ aspect_ratio: string }>(
      'SELECT aspect_ratio FROM story_projects WHERE workspace_id = $1 AND id = $2', keys);
    const { width, height } = exportDimensions(settings.aspect_ratio, mode);
    const { rows: [timeline] } = await client.query<{ tracks: Tracks }>(
      'SELECT tracks FROM story_timelines WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4',
      [...keys, input.episode, checks.timelineId]);
    const { rows: [board] } = await client.query<{ board_id: string; script_revision: string; config_baseline: string | null }>(
      `SELECT b.id AS board_id, b.script_revision, b.config_baseline FROM story_board_revisions b JOIN story_episodes e
        ON (e.workspace_id, e.project_id, e.id, e.adopted_board) = (b.workspace_id, b.project_id, b.episode_id, b.id)
        WHERE b.workspace_id = $1 AND b.project_id = $2 AND e.id = $3`, [...keys, input.episode]);
    const id = randomUUID();
    const inserted = await client.query(`INSERT INTO story_exports
      (workspace_id, project_id, episode_id, id, timeline_id, mode, width, height, fps)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,30)
      ON CONFLICT (workspace_id, project_id, episode_id, timeline_id, mode) DO NOTHING`,
    [...keys, input.episode, id, checks.timelineId, mode, width, height]);
    const { rows: [record] } = await client.query<{ id: string; status: string }>(
      `SELECT id, status FROM story_exports
        WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND timeline_id = $4 AND mode = $5`,
      [...keys, input.episode, checks.timelineId, mode]);
    const assets = [...(timeline?.tracks.video ?? []), ...(timeline?.tracks.audio ?? [])]
      .map((clip) => ({ asset: clip.asset, version: clip.version, duration: clip.duration }));
    await client.query(`INSERT INTO story_export_inputs
      (workspace_id, project_id, episode_id, export_id, timeline_id, board_id, script_revision, config_baseline, checks_json, assets_json)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb)
      ON CONFLICT (workspace_id, project_id, episode_id, export_id) DO NOTHING`,
    [...keys, input.episode, record.id, checks.timelineId, board?.board_id ?? null,
      board?.script_revision ?? null, board?.config_baseline ?? null,
      JSON.stringify(checks.checks), JSON.stringify(assets)]);
    await auditWriting(client, actor, project, 'export.submitted', request);
    return { exportId: record.id, status: record.status, created: Boolean(inserted.rowCount), mode,
      inputSnapshot: { assets: assets.length, scriptRevision: board?.script_revision ?? null,
        configBaseline: board?.config_baseline ?? null } };
  });
}

/** 历史导出固定输入版本回读。 */
export async function exportHistory(db: Queries, actor: Identity, project: string) {
  const { rows } = await db.query(`SELECT x.id AS export_id, x.episode_id, x.timeline_id, i.script_revision,
      i.config_baseline, i.assets_json, i.checks_json, x.created_at, x.status, x.mode, x.width, x.height, e.number
    FROM story_exports x JOIN story_episodes e
      ON (e.workspace_id, e.project_id, e.id) = (x.workspace_id, x.project_id, x.episode_id)
    LEFT JOIN story_export_inputs i
      ON (x.workspace_id, x.project_id, x.episode_id, x.id) = (i.workspace_id, i.project_id, i.episode_id, i.export_id)
    WHERE x.workspace_id = $1 AND x.project_id = $2 ORDER BY x.created_at DESC, x.id LIMIT 50`, scope(actor, project));
  return rows;
}
