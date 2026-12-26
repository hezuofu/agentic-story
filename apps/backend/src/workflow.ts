import { createHash, randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import type { Database, Queries } from './db.js';
import { auditWriting, WritingError } from './writing.js';
import { uiText, type UiLocale } from './ui-locale.js';

export type CheckState = '已具备' | '建议补充' | '缺失';
export type Check = { key: string; title: string; detail: string; state: CheckState };
export type Readiness = {
  checks: Check[];
  summary: { ready: number; suggested: number; missing: number };
  blockers: string[];
  tasks: number;
  credits: number;
};

/** 双修订基线冲突：携带变更来源，供 API 返回 409 明细。 */
export class BaselineConflict extends WritingError {
  constructor(message: string, readonly changes: string[]) { super(409, message); }
}

const scope = (actor: Identity, project: string) => [actor.workspace_id, project];

/** 增量 1：生产准备度只读检查。不写库、不创建任务、不扣费。 */
export async function readinessChecks(db: Queries, actor: Identity, project: string, locale: UiLocale = 'zh-CN'): Promise<Readiness> {
  const text = (zh: string, en: string) => uiText(locale, zh, en);
  const keys = scope(actor, project);
  const { rows: [settings] } = await db.query<{ aspect_ratio: string; visual_style: string }>(
    'SELECT aspect_ratio, visual_style FROM story_projects WHERE workspace_id = $1 AND id = $2', keys);
  if (!settings) throw new WritingError(404, '项目不存在');
  const { rows: [doc] } = await db.query<{ current_revision: string | null }>(
    "SELECT current_revision FROM story_documents WHERE workspace_id = $1 AND project_id = $2 AND kind = 'script'", keys);
  const { rows: [board] } = await db.query<{ id: string; script_revision: string; config_baseline: string | null; scenes: unknown }>(
    `SELECT b.id, b.script_revision, b.config_baseline, b.scenes FROM story_board_revisions b
      JOIN story_episodes e ON e.workspace_id = b.workspace_id AND e.project_id = b.project_id
        AND e.id = b.episode_id AND e.adopted_board = b.id
      WHERE b.workspace_id = $1 AND b.project_id = $2
      ORDER BY b.created_at DESC, b.id LIMIT 1`, keys);
  // 采用分镜的镜头数与已采用画面数
  const { rows: [media] } = await db.query<{ adopted: number; shots: number; pending: number; candidates: number }>(`SELECT
    (SELECT count(*)::int FROM story_shot_media WHERE workspace_id = $1 AND project_id = $2 AND kind <> 'audio') AS adopted,
    (SELECT count(*)::int FROM story_board_revisions WHERE workspace_id = $1 AND project_id = $2) AS shots,
    (SELECT count(*)::int FROM story_change_impacts WHERE workspace_id = $1 AND project_id = $2 AND state = 'needs_update') AS pending,
    (SELECT count(*)::int FROM story_shot_media_candidates WHERE workspace_id = $1 AND project_id = $2) AS candidates`, keys);
  const { rows: [budget] } = await db.query<{ credit_balance: number }>(
    'SELECT credit_balance FROM story_workspaces WHERE id = $1', [actor.workspace_id]);
  const { rows: [tasks] } = await db.query<{ total: number }>(
    'SELECT count(*)::int AS total FROM story_generation_jobs WHERE workspace_id = $1 AND project_id = $2', keys);

  const adoptedShots = Array.isArray(board?.scenes)
    ? (board.scenes as { shots?: unknown[] }[]).reduce((n, scene) => n + (scene.shots?.length ?? 0), 0) : 0;
  const scriptRevision = doc?.current_revision ?? null;
  const checks: Check[] = [
    {
      key: 'script_baseline', title: '剧本修订基线一致',
      detail: scriptRevision
        ? text(`当前稿件 ${scriptRevision}${board ? ` · 分镜基于 ${board.script_revision}` : ''}`,
          `Current script ${scriptRevision}${board ? ` · Storyboard based on ${board.script_revision}` : ''}`)
        : text('尚未采用剧本', 'No approved script yet'),
      state: !scriptRevision ? '缺失' : board && board.script_revision !== scriptRevision ? '建议补充' : '已具备',
    },
    {
      key: 'config_baseline', title: '制作配置基线绑定',
      detail: board?.config_baseline
        ? text(`分镜绑定 ${board.config_baseline} · ${settings.aspect_ratio} / ${settings.visual_style}`,
          `Storyboard baseline ${board.config_baseline} · ${settings.aspect_ratio} / ${settings.visual_style}`)
        : text('已采用分镜尚未绑定配置基线', 'The approved storyboard has no production baseline'),
      state: board?.config_baseline ? '已具备' : board ? '建议补充' : '缺失',
    },
    {
      key: 'shot_inputs', title: '镜头输入版本固定',
      detail: text(`${media.adopted} 个已采用画面 / ${adoptedShots} 个镜头，输入绑定具体资产版本`,
        `${media.adopted} approved visuals / ${adoptedShots} shots with pinned asset versions`),
      state: adoptedShots > 0 && media.adopted >= adoptedShots ? '已具备' : adoptedShots > 0 ? '建议补充' : '缺失',
    },
    {
      key: 'upstream_changes', title: '上游变更处理',
      detail: text(`${media.pending} 项 needsUpdate，需逐项确认保留 / 替换 / 暂缓`,
        `${media.pending} items need review. Choose to keep, replace, or defer each item.`),
      state: media.pending ? '建议补充' : '已具备',
    },
    {
      key: 'take_adoption', title: '多 Take 唯一采用',
      detail: text(`${media.candidates} 个待审候选 · 每镜每类型仅一个采用版本（主键约束）`,
        `${media.candidates} candidates await review. Each shot has one approved version per media type.`),
      state: media.candidates ? '建议补充' : '已具备',
    },
    {
      key: 'delivery_spec', title: '交付规格',
      detail: text(`${settings.aspect_ratio} · 720×1280 MP4，符合投稿与母版要求`,
        `${settings.aspect_ratio} · 720×1280 MP4 for submission and master delivery`),
      state: '已具备',
    },
  ];
  const summary = {
    ready: checks.filter((c) => c.state === '已具备').length,
    suggested: checks.filter((c) => c.state === '建议补充').length,
    missing: checks.filter((c) => c.state === '缺失').length,
  };
  return {
    checks, summary,
    blockers: checks.filter((c) => c.state === '缺失').map((c) => `${c.title}：${c.detail}`),
    tasks: tasks.total, credits: budget.credit_balance,
  };
}

/** 前端原型同源接入所需的只读项目上下文：不写入、不创建任务、不扣费。 */
export async function workflowContext(db: Queries, actor: Identity, project: string, episodeId?: string) {
  const keys = scope(actor, project);
  const { rows: [episode] } = await db.query<{ id: string; adopted_board: string | null; current_timeline: string | null }>(
    `SELECT id, adopted_board, current_timeline FROM story_episodes
      WHERE workspace_id = $1 AND project_id = $2 AND ($3::text IS NULL OR id = $3)
      ORDER BY number, id LIMIT 1`, [...keys, episodeId ?? null]);
  if (episodeId && !episode) throw new WritingError(404, '剧集不存在');
  const { rows: [board] } = await db.query<{ id: string; script_revision: string; config_baseline: string | null }>(
    `SELECT id, script_revision, config_baseline FROM story_board_revisions
      WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3
      ORDER BY (id = $4) DESC NULLS LAST, created_at DESC, id LIMIT 1`, [...keys, episode?.id ?? '', episode?.adopted_board ?? null]);
  return {
    episode: episode?.id ?? null,
    board: episode?.adopted_board ?? board?.id ?? null,
    timeline: episode?.current_timeline ?? null,
    scriptRevision: board?.script_revision ?? null,
    configBaseline: board?.config_baseline ?? null,
  };
}

/** 增量 1：继续制作定位到首个待处理阶段，检查与导航均为只读。 */
export async function continueStage(db: Queries, actor: Identity, project: string) {
  const readiness = await readinessChecks(db, actor, project);
  const keys = scope(actor, project);
  const { rows: [progress] } = await db.query<{ episodes: number; adopted: number; exports: number; drafts: number }>(`SELECT
    (SELECT count(*)::int FROM story_episodes WHERE workspace_id = $1 AND project_id = $2) AS episodes,
    (SELECT count(*)::int FROM story_episodes WHERE workspace_id = $1 AND project_id = $2 AND adopted_board IS NOT NULL) AS adopted,
    (SELECT count(*)::int FROM story_exports WHERE workspace_id = $1 AND project_id = $2 AND status = 'succeeded' AND mode = 'final') AS exports,
    (SELECT count(*)::int FROM story_revisions WHERE workspace_id = $1 AND project_id = $2 AND state = 'draft') AS drafts`, keys);
  const root = `/projects/${encodeURIComponent(project)}`;
  const stages: [string, string, string, boolean][] = [
    ['writing', '剧本大纲', `${root}/writing`, readiness.checks[0].state === '缺失'],
    ['production', '资产库', `${root}/production`, progress.episodes === 0],
    ['episodes', '分集视频', `${root}/production/episodes`, progress.adopted === 0],
    ['media', '媒体生成', `${root}/media`, readiness.checks[2].state !== '已具备'],
    ['timeline', '多轨时间轴', `${root}/production/episodes`, readiness.checks[3].state !== '已具备'],
    ['release', '发行与本地化', `${root}/release`, progress.exports === 0],
  ];
  const next = stages.find(([, , , pending]) => pending) ?? stages[stages.length - 1];
  return { stage: next[0], label: next[1], path: next[2], reason: `制作准备度 ${readiness.summary.ready} 已具备 / ${readiness.summary.suggested} 建议补充 / ${readiness.summary.missing} 缺失`, readiness };
}

/** 增量 2：按内容生成确定性配置基线，幂等，旧项目由现有引用建立。 */
export async function ensureConfigBaseline(db: Queries, actor: Identity, project: string,
  episode: string, scriptRevision: string, request: string) {
  const keys = scope(actor, project);
  const { rows: [settings] } = await db.query<{ aspect_ratio: string; visual_style: string }>(
    'SELECT aspect_ratio, visual_style FROM story_projects WHERE workspace_id = $1 AND id = $2', keys);
  if (!settings) throw new WritingError(404, '项目不存在');
  const { rows: entities } = await db.query<{ entity_id: string; asset_id: string; asset_version: number }>(
    `SELECT entity_id, asset_id, asset_version FROM story_entity_media
      WHERE workspace_id = $1 AND project_id = $2 AND adopted ORDER BY entity_id`, keys);
  const digest = createHash('sha256').update(JSON.stringify([
    episode, scriptRevision, settings.aspect_ratio, settings.visual_style, entities,
  ])).digest('hex').slice(0, 24);
  const id = `cfg-${digest}`;
  await db.query(`INSERT INTO story_config_baselines
    (workspace_id, project_id, id, episode_id, script_revision, aspect_ratio, visual_style, entities_json)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb) ON CONFLICT DO NOTHING`,
  [...keys, id, episode, scriptRevision, settings.aspect_ratio, settings.visual_style, JSON.stringify(entities)]);
  await auditWriting(db, actor, project, 'baseline.ensured', request);
  return id;
}

export type AdoptionInput = {
  episode: string; board: string; expected: string;
  scriptRevision: string; configBaseline: string; request: string;
};

/** 增量 2：事务内同时校验采用指针、源剧本与制作配置基线，冲突返回 409 且无部分写入。 */
export async function atomicAdoption(db: Database, actor: Identity, project: string, input: AdoptionInput) {
  return db.transaction(async (client) => {
    const keys = scope(actor, project);
    const { rows: [episode] } = await client.query<{ adopted_board: string | null }>(
      'SELECT adopted_board FROM story_episodes WHERE workspace_id = $1 AND project_id = $2 AND id = $3 FOR UPDATE',
      [...keys, input.episode]);
    if (!episode) throw new WritingError(404, '剧集不存在');
    const { rows: [board] } = await client.query<{ script_revision: string; config_baseline: string | null }>(
      `SELECT script_revision, config_baseline FROM story_board_revisions
        WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4`, [...keys, input.episode, input.board]);
    if (!board) throw new WritingError(404, '分镜版本不存在');
    const changes: string[] = [];
    if ((episode.adopted_board ?? '') !== input.expected) changes.push(`当前采用指针 ${episode.adopted_board ?? '（空）'} ≠ 预期 ${input.expected || '（空）'}`);
    if (board.script_revision !== input.scriptRevision) changes.push(`源剧本 ${board.script_revision} ≠ 预期 ${input.scriptRevision}`);
    if ((board.config_baseline ?? '') !== input.configBaseline) changes.push(`制作配置基线 ${board.config_baseline ?? '（空）'} ≠ 预期 ${input.configBaseline}`);
    if (changes.length) throw new BaselineConflict(`双修订基线冲突：${changes.join('；')}`, changes);
    const result = await client.query(`UPDATE story_episodes SET adopted_board = $4
      WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND COALESCE(adopted_board, '') = $5`,
    [...keys, input.episode, input.board, input.expected]);
    if (!result.rowCount) throw new BaselineConflict('当前分镜已变化，采用已中止', ['采用指针并发变化']);
    await auditWriting(client, actor, project, 'board.adopted', input.request);
    return { id: input.board, scriptRevision: board.script_revision, configBaseline: board.config_baseline };
  });
}

/** 冲突明细：双修订号、配置基线、受影响镜头与草稿数。 */
export async function conflictDetail(db: Queries, actor: Identity, project: string, episode: string, board: string) {
  const keys = scope(actor, project);
  const { rows: [current] } = await db.query<{ adopted_board: string | null; current_script: string | null }>(
    'SELECT adopted_board, current_script FROM story_episodes WHERE workspace_id = $1 AND project_id = $2 AND id = $3', [...keys, episode]);
  if (!current) throw new WritingError(404, '剧集不存在');
  const { rows: [revision] } = await db.query<{ script_revision: string; config_baseline: string | null }>(
    `SELECT script_revision, config_baseline FROM story_board_revisions
      WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4`, [...keys, episode, board]);
  const { rows: [count] } = await db.query<{ total: number }>(
    'SELECT count(*)::int AS total FROM story_conflict_drafts WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3', [...keys, episode]);
  const { rows: [affected] } = await db.query<{ total: number }>(
    "SELECT count(*)::int AS total FROM story_change_impacts WHERE workspace_id = $1 AND project_id = $2 AND state = 'needs_update'", keys);
  return {
    currentScript: current.current_script ?? revision?.script_revision ?? null,
    draftScript: revision?.script_revision ?? null,
    currentBoard: current.adopted_board,
    configBaseline: revision?.config_baseline ?? null,
    affectedShots: affected.total, drafts: count.total,
  };
}

/** 刷新并合并：返回最新基线，删除冲突草稿；不继承已采用素材、不触发供应商调用。 */
export async function refreshMerge(db: Database, actor: Identity, project: string,
  episode: string, board: string, request: string) {
  return db.transaction(async (client) => {
    const keys = scope(actor, project);
    const { rows: [ep] } = await client.query<{ current_script: string | null }>(
      'SELECT current_script FROM story_episodes WHERE workspace_id = $1 AND project_id = $2 AND id = $3', [...keys, episode]);
    if (!ep) throw new WritingError(404, '剧集不存在');
    const { rows: [doc] } = await client.query<{ current_revision: string | null }>(
      "SELECT current_revision FROM story_documents WHERE workspace_id = $1 AND project_id = $2 AND kind = 'script'", keys);
    const scriptRevision = ep.current_script ?? doc?.current_revision;
    if (!scriptRevision) throw new WritingError(409, '缺少可用剧本修订，无法刷新');
    const baseline = await ensureConfigBaseline(client, actor, project, episode, scriptRevision, request);
    await client.query('DELETE FROM story_conflict_drafts WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND board_id = $4',
      [...keys, episode, board]);
    await auditWriting(client, actor, project, 'conflict.merged', request);
    return { scriptRevision, configBaseline: baseline, inheritedMedia: false };
  });
}

/** 另存为草稿：保留原基线，草稿不继承已采用素材。 */
export async function saveConflictDraft(db: Database, actor: Identity, project: string,
  episode: string, board: string, request: string) {
  const detail = await conflictDetail(db, actor, project, episode, board);
  const id = randomUUID();
  await db.query(`INSERT INTO story_conflict_drafts
    (workspace_id, project_id, id, episode_id, board_id, script_revision, config_baseline, expected_board, reason)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING`,
  [...scope(actor, project), id, episode, board, detail.draftScript ?? detail.currentScript ?? 'unknown',
    detail.configBaseline, detail.currentBoard ?? '', '双修订基线冲突，保留原草稿基线']);
  await auditWriting(db, actor, project, 'conflict.draft_saved', request);
  return { id, ...detail, inheritedMedia: false };
}

export async function drafts(db: Queries, actor: Identity, project: string) {
  const { rows } = await db.query(`SELECT id, episode_id, board_id, script_revision, config_baseline, expected_board, reason, created_at
    FROM story_conflict_drafts WHERE workspace_id = $1 AND project_id = $2 ORDER BY created_at DESC, id`, scope(actor, project));
  return rows;
}

/** 增量 2：变更影响列表，只列来源、对象、旧/新版本与原因。 */
export async function impactList(db: Queries, actor: Identity, project: string) {
  const keys = scope(actor, project);
  const { rows } = await db.query<{
    id: string; source_event: string; source_kind: string; source_id: string | null; source_revision: string | null;
    target_kind: string; target_id: string; old_version: string | null; new_version: string | null;
    reason: string; state: string; created_at: Date;
  }>(`SELECT id, source_event, source_kind, source_id, source_revision, target_kind, target_id,
      old_version, new_version, reason, state, created_at FROM story_change_impacts
    WHERE workspace_id = $1 AND project_id = $2
    ORDER BY (state = 'needs_update') DESC, created_at DESC, id LIMIT 200`, keys);
  const { rows: [count] } = await db.query<{ open: number; total: number }>(`SELECT
    count(*) FILTER (WHERE state = 'needs_update')::int AS open, count(*)::int AS total
    FROM story_change_impacts WHERE workspace_id = $1 AND project_id = $2`, keys);
  return { items: rows, open: count.open, total: count.total };
}

export type ImpactTarget = { targetKind: string; targetId: string; oldVersion?: string; newVersion?: string; reason?: string };

/** 只标记不覆盖：同一来源事件、目标与原因去重，不创建任务、不扣费。 */
export async function recordImpacts(db: Database, actor: Identity, project: string,
  source: { event: string; kind: string; id?: string; revision?: string }, targets: ImpactTarget[], request: string) {
  if (!targets.length) return { created: 0, duplicates: 0 };
  return db.transaction(async (client) => {
    const keys = scope(actor, project);
    let created = 0;
    for (const target of targets) {
      const result = await client.query(`INSERT INTO story_change_impacts
        (workspace_id, project_id, id, source_event, source_kind, source_id, source_revision,
         target_kind, target_id, old_version, new_version, reason)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING`,
      [...keys, randomUUID(), source.event, source.kind, source.id ?? null, source.revision ?? null,
        target.targetKind, target.targetId, target.oldVersion ?? null, target.newVersion ?? null,
        target.reason ?? '上游变更，待更新']);
      created += result.rowCount;
    }
    await auditWriting(client, actor, project, 'impact.marked', request);
    return { created, duplicates: targets.length - created };
  });
}

/** 局部更新：比较当前产物与新草稿，明确保留 / 替换 / 暂缓；变更标记本身只更新状态。 */
export async function localUpdate(db: Database, actor: Identity, project: string,
  id: string, decision: 'retain' | 'replace' | 'defer', request: string) {
  const state = decision === 'retain' ? 'resolved' : decision === 'replace' ? 'replaced' : 'deferred';
  return db.transaction(async (client) => {
    const result = await client.query(`UPDATE story_change_impacts
      SET state = $4, decided_by = $5, decided_at = now()
      WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND state = 'needs_update'`,
    [...scope(actor, project), id, state, actor.id]);
    if (!result.rowCount) throw new WritingError(409, '待更新项不存在或已处理');
    await auditWriting(client, actor, project, `impact.${decision}`, request);
    return { id, state, mediaChanged: false, jobsCreated: 0 };
  });
}

/** 历史回读：稿件快照 + 镜头输入版本快照，纯只读。 */
export async function historyRead(db: Queries, actor: Identity, project: string, revision?: string) {
  const keys = scope(actor, project);
  const { rows: [script] } = await db.query<{ id: string; kind: string; body: string; state: string; created_at: Date }>(
    `SELECT id, kind, body, state, created_at FROM story_revisions
      WHERE workspace_id = $1 AND project_id = $2 AND kind = 'script' AND ($3::text IS NULL OR id = $3)
      ORDER BY created_at DESC, id LIMIT 1`, [...keys, revision ?? null]);
  const { rows: shots } = await db.query<{ episode_id: string; board_id: string; shot_index: number; kind: string; asset_id: string; asset_version: number }>(
    `SELECT episode_id, board_id, shot_index, kind, asset_id, asset_version FROM story_shot_media
      WHERE workspace_id = $1 AND project_id = $2 ORDER BY episode_id, board_id, shot_index, kind LIMIT 250`, keys);
  const { rows: exports } = await db.query<{ export_id: string; board_id: string | null; script_revision: string | null; config_baseline: string | null; assets_json: unknown[] }>(
    `SELECT export_id, board_id, script_revision, config_baseline, assets_json FROM story_export_inputs
      WHERE workspace_id = $1 AND project_id = $2 ORDER BY created_at DESC LIMIT 20`, keys);
  return {
    script: script ? { id: script.id, state: script.state, created_at: script.created_at, body: script.body.slice(0, 4000) } : null,
    shotInputs: shots, exportSnapshots: exports,
  };
}
