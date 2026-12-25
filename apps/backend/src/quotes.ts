import { randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import type { Database, Queries } from './db.js';
import { auditWriting, WritingError } from './writing.js';

export type MediaKind = 'image' | 'video' | 'audio';
export type QuoteInput = {
  episode: string;
  board: string;
  shots: number[];
  kinds: MediaKind[];
  model?: string;
  provider?: string;
  unitCredits?: number;
  priceKnown?: boolean;
};

export type QuotePreview = {
  episode: string; board: string; scope: number[]; kinds: MediaKind[]; model: string; provider: string;
  count: number; unitCredits: number; totalCredits: number; priceKnown: boolean;
  remainingCredits: number; tasks: number; batches: number; scriptRevision: string | null; configBaseline: string | null;
};

const scopeOf = (actor: Identity, project: string) => [actor.workspace_id, project];
const kindOf = (value: unknown): MediaKind | undefined =>
  value === 'image' || value === 'video' || value === 'audio' ? value : undefined;

/** 只读估价：展示范围/模型/数量/单价/总价/剩余额度，不创建任务、不扣费。 */
export async function quotePreview(db: Queries, actor: Identity, project: string, input: QuoteInput): Promise<QuotePreview> {
  const keys = scopeOf(actor, project);
  const shots = [...new Set(input.shots)].filter((n) => Number.isInteger(n) && n >= 0 && n < 250).sort((a, b) => a - b);
  const kinds = [...new Set(input.kinds)].filter((k) => k === 'image' || k === 'video' || k === 'audio');
  if (!shots.length || !kinds.length) throw new WritingError(400, '请选择镜头范围与生成类型');
  const { rows: [board] } = await db.query<{ id: string; script_revision: string; config_baseline: string | null; scenes: unknown }>(
    `SELECT id, script_revision, config_baseline, scenes FROM story_board_revisions
      WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4`, [...keys, input.episode, input.board]);
  if (!board) throw new WritingError(404, '分镜版本不存在');
  const flat = Array.isArray(board.scenes)
    ? (board.scenes as { shots?: unknown[] }[]).flatMap((scene) => scene.shots ?? []) : [];
  if (shots.some((index) => !flat[index])) throw new WritingError(400, '镜头范围超出当前分镜');
  const { rows: [budget] } = await db.query<{ credit_balance: number }>(
    'SELECT credit_balance FROM story_workspaces WHERE id = $1', [actor.workspace_id]);
  const { rows: [tasks] } = await db.query<{ total: number }>(
    'SELECT count(*)::int AS total FROM story_generation_jobs WHERE workspace_id = $1 AND project_id = $2', keys);
  const { rows: [count] } = await db.query<{ total: number }>(
    'SELECT count(*)::int AS total FROM story_generation_batches WHERE workspace_id = $1 AND project_id = $2', keys);
  const unit = input.unitCredits ?? 16;
  const total = shots.length * kinds.length;
  return {
    episode: input.episode, board: input.board, scope: shots, kinds,
    model: input.model ?? 'agnes-video-2.5-flash', provider: input.provider ?? 'agnes',
    count: total, unitCredits: unit, totalCredits: total * unit,
    priceKnown: input.priceKnown ?? true,
    remainingCredits: budget.credit_balance, tasks: tasks.total, batches: count.total,
    scriptRevision: board.script_revision, configBaseline: board.config_baseline,
  };
}

/** 创建报价单（pending），仍不创建任务、不扣费；过期或基线变更需重新确认。 */
export async function createQuote(db: Database, actor: Identity, project: string, input: QuoteInput, request: string) {
  const preview = await quotePreview(db, actor, project, input);
  const id = randomUUID();
  await db.query(`INSERT INTO story_generation_quotes
    (workspace_id, project_id, id, episode_id, board_id, scope_json, kinds_json, model, provider, count,
     unit_credits, total_credits, price_known, config_baseline, expires_at)
    VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11,$12,$13,$14, now() + interval '15 minutes')`,
  [...scopeOf(actor, project), id, preview.episode, preview.board, JSON.stringify(preview.scope),
    JSON.stringify(preview.kinds), preview.model, preview.provider, preview.count, preview.unitCredits,
    preview.totalCredits, preview.priceKnown, preview.configBaseline]);
  await auditWriting(db, actor, project, 'quote.created', request);
  return { id, ...preview, state: 'pending' };
}

export type ConfirmResult = {
  batch: { id: string; quote_id: string; credits: number; job_count: number };
  created: boolean; credits: number; jobsCreated: number;
};

/** 确认：事务内复核余额与基线并原子创建批次；重复确认返回原批次不重复扣费。 */
export async function confirmQuote(db: Database, actor: Identity, project: string,
  quoteId: string, idempotencyKey: string, request: string): Promise<ConfirmResult> {
  if (!idempotencyKey || idempotencyKey.length > 200) throw new WritingError(400, '缺少有效的幂等键');
  return db.transaction(async (client) => {
    const keys = scopeOf(actor, project);
    const { rows: [existing] } = await client.query<{ id: string; quote_id: string; credits: number; job_count: number }>(
      `SELECT id, quote_id, credits, job_count FROM story_generation_batches
        WHERE workspace_id = $1 AND idempotency_key = $2`, [actor.workspace_id, idempotencyKey]);
    if (existing) {
      const { rows: [balance] } = await client.query<{ credit_balance: number }>(
        'SELECT credit_balance FROM story_workspaces WHERE id = $1', [actor.workspace_id]);
      return { batch: existing, created: false, credits: balance.credit_balance, jobsCreated: 0 };
    }
    // 锁工作区行：并发用尽预算时只有一个事务能继续
    const { rows: [workspace] } = await client.query<{ credit_balance: number }>(
      'SELECT credit_balance FROM story_workspaces WHERE id = $1 FOR UPDATE', [actor.workspace_id]);
    const { rows: [quote] } = await client.query<{
      id: string; episode_id: string; board_id: string; scope_json: number[]; kinds_json: MediaKind[];
      model: string; provider: string; count: number; unit_credits: number; total_credits: number; price_known: boolean;
      state: string; config_baseline: string | null; expires_at: Date;
    }>(`SELECT * FROM story_generation_quotes
      WHERE workspace_id = $1 AND project_id = $2 AND id = $3 FOR UPDATE`, [...keys, quoteId]);
    if (!quote) throw new WritingError(404, '报价单不存在');
    if (quote.state === 'confirmed') throw new WritingError(409, '此报价单已确认，请查询原批次');
    if (quote.state !== 'pending' || new Date(quote.expires_at).getTime() <= Date.now()) throw new WritingError(409, '报价单已过期，请重新确认');
    const { rows: [board] } = await client.query<{ config_baseline: string | null; scenes: unknown }>(
      `SELECT config_baseline, scenes FROM story_board_revisions
        WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4`,
      [...keys, quote.episode_id, quote.board_id]);
    if (!board || (board.config_baseline ?? '') !== (quote.config_baseline ?? '')) {
      await client.query(`UPDATE story_generation_quotes SET state = 'expired'
        WHERE workspace_id = $1 AND project_id = $2 AND id = $3`, [...keys, quoteId]);
      throw new WritingError(409, '制作配置基线已变化，报价作废，请重新确认');
    }
    if (workspace.credit_balance < quote.total_credits) throw new WritingError(402, '余额不足，未创建任务、未扣费');
    if (!quote.price_known) throw new WritingError(409, '供应商费用未知，需显式确认后重试');

    const { rows: [settings] } = await client.query<{ aspect_ratio: string }>(
      'SELECT aspect_ratio FROM story_projects WHERE workspace_id = $1 AND id = $2', keys);
    const flat = Array.isArray(board.scenes)
      ? (board.scenes as { shots?: { description?: string; dialogue?: string; seconds?: number }[] }[]).flatMap((scene) => scene.shots ?? []) : [];
    const jobs: { shot: number; kind: MediaKind; prompt: string; seconds: number }[] = [];
    for (const shot of quote.scope_json) for (const kind of quote.kinds_json) {
      const source = flat[shot];
      if (!source) throw new WritingError(409, '镜头范围已变化，请重新确认');
      jobs.push({ shot, kind, seconds: source.seconds ?? 5,
        prompt: `${source.description ?? ''}${kind === 'audio' ? `\n${source.dialogue ?? ''}` : ''}`.trim() || `镜头 ${shot + 1} ${kind}` });
    }
    const batchId = randomUUID();
    await client.query(`INSERT INTO story_generation_batches
      (workspace_id, project_id, id, quote_id, idempotency_key, credits, job_count)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`, [...keys, batchId, quoteId, idempotencyKey, quote.total_credits, jobs.length]);
    for (const job of jobs) {
      await client.query(`INSERT INTO story_generation_jobs
        (workspace_id, project_id, id, episode_id, board_id, shot_index, kind, provider, model, prompt,
         request_key, aspect_ratio, shot_seconds, batch_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [...keys, randomUUID(), quote.episode_id, quote.board_id, job.shot, job.kind, quote.provider,
        quote.model, job.prompt, randomUUID(), settings.aspect_ratio, job.seconds, batchId]);
    }
    await client.query('UPDATE story_workspaces SET credit_balance = credit_balance - $2 WHERE id = $1',
      [actor.workspace_id, quote.total_credits]);
    await client.query(`UPDATE story_generation_quotes SET state = 'confirmed'
      WHERE workspace_id = $1 AND project_id = $2 AND id = $3`, [...keys, quoteId]);
    await auditWriting(client, actor, project, 'quote.confirmed', request);
    const { rows: [balance] } = await client.query<{ credit_balance: number }>(
      'SELECT credit_balance FROM story_workspaces WHERE id = $1', [actor.workspace_id]);
    return {
      batch: { id: batchId, quote_id: quoteId, credits: quote.total_credits, job_count: jobs.length },
      created: true, credits: balance.credit_balance, jobsCreated: jobs.length,
    };
  });
}

export async function batches(db: Queries, actor: Identity, project: string) {
  const { rows } = await db.query(`SELECT b.id, b.quote_id, b.credits, b.job_count, b.created_at, q.model, q.scope_json, q.kinds_json
    FROM story_generation_batches b JOIN story_generation_quotes q
      ON (q.workspace_id, q.project_id, q.id) = (b.workspace_id, b.project_id, b.quote_id)
    WHERE b.workspace_id = $1 AND b.project_id = $2 ORDER BY b.created_at DESC, b.id LIMIT 50`, scopeOf(actor, project));
  return rows;
}

/** 每个镜头每种媒体类型仅一个采用版本：主键冲突时先撤销旧采用再写入，事务内原子。 */
export async function adoptTake(db: Database, actor: Identity, project: string, input: {
  episode: string; board: string; shot: number; kind: MediaKind; asset: string; version: number;
}, request: string) {
  const kind = kindOf(input.kind);
  if (!kind) throw new WritingError(400, '媒体类型无效');
  if (!Number.isInteger(input.version) || input.version < 1) throw new WritingError(400, '资产版本无效');
  return db.transaction(async (client) => {
    const keys = scopeOf(actor, project);
    const { rows: [asset] } = await client.query<{ id: string }>(
      `SELECT id FROM story_media_assets WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND version = $4`,
      [...keys, input.asset, input.version]);
    if (!asset) throw new WritingError(404, '候选资产不存在');
    const { rows: [episode] } = await client.query<{ adopted_board: string | null }>(
      'SELECT adopted_board FROM story_episodes WHERE workspace_id = $1 AND project_id = $2 AND id = $3',
      [...keys, input.episode]);
    if (!episode || episode.adopted_board !== input.board) throw new WritingError(409, '请从已采用的分镜选择镜头');
    await client.query(`DELETE FROM story_shot_media
      WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND board_id = $4 AND shot_index = $5 AND kind = $6`,
    [...keys, input.episode, input.board, input.shot, kind]);
    await client.query(`INSERT INTO story_shot_media
      (workspace_id, project_id, episode_id, board_id, shot_index, kind, asset_id, asset_version)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [...keys, input.episode, input.board, input.shot, kind, input.asset, input.version]);
    await client.query(`UPDATE story_change_impacts SET state = 'resolved', decided_by = $4, decided_at = now()
      WHERE workspace_id = $1 AND project_id = $2 AND state = 'needs_update'
        AND target_kind = 'shot' AND target_id = $3`,
    [...keys, `${input.episode}:${input.board}:${input.shot}:${kind}`, actor.id]);
    await auditWriting(client, actor, project, 'take.adopted', request);
    return { adopted: `${input.asset}@v${input.version}`, unique: true };
  });
}
