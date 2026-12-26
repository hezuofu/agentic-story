import { randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import type { Database, Queries } from './db.js';
import { auditWriting, WritingError } from './writing.js';
import { resolveSelectedMediaModel } from './model-registry.js';
import { ensureOpeningBalance, recordCreditSpend } from './business-catalog.js';
import { generationInput } from './media.js';
import type { Scene } from './production.js';

const generationCredits = 16;
type QuoteItem = Awaited<ReturnType<typeof generationInput>> & {
  shot_index: number; kind: MediaKind; model_id: string; model_version: number; provider_model_id: string; provider: string; unit_credits: number;
};

export type MediaKind = 'image' | 'video' | 'audio';
export type QuoteInput = {
  episode: string;
  board: string;
  shots: number[];
  kinds: MediaKind[];
  model?: string;
  models?: Partial<Record<MediaKind, string>>;
  provider?: string;
  unitCredits?: number;
  priceKnown?: boolean;
};

export type QuotePreview = {
  episode: string; board: string; scope: number[]; kinds: MediaKind[]; model: string; provider: string;
  count: number; unitCredits: number; totalCredits: number; priceKnown: boolean;
  remainingCredits: number; tasks: number; batches: number; scriptRevision: string | null; configBaseline: string | null;
  items: QuoteItem[];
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
    ? (board.scenes as Scene[]).flatMap((scene) => scene.shots ?? []) : [];
  if (shots.some((index) => !flat[index])) throw new WritingError(400, '镜头范围超出当前分镜');
  const { rows: [budget] } = await db.query<{ credit_balance: number }>(
    'SELECT credit_balance FROM story_workspaces WHERE id = $1', [actor.workspace_id]);
  const { rows: [tasks] } = await db.query<{ total: number }>(
    'SELECT count(*)::int AS total FROM story_generation_jobs WHERE workspace_id = $1 AND project_id = $2', keys);
  const { rows: [count] } = await db.query<{ total: number }>(
    'SELECT count(*)::int AS total FROM story_generation_batches WHERE workspace_id = $1 AND project_id = $2', keys);
  if (input.model && kinds.length > 1) throw new WritingError(400, '多种媒体类型请分别指定模型');
  const { rows: [settings] } = await db.query<{ aspect_ratio: string; visual_style: string }>(
    'SELECT aspect_ratio, visual_style FROM story_projects WHERE workspace_id = $1 AND id = $2', keys);
  const items: QuoteItem[] = [];
  const provider = input.provider ?? 'agnes';
  for (const kind of kinds) {
    const model = await resolveSelectedMediaModel(db, kind, input.models?.[kind] ?? input.model);
    for (const shot of shots) items.push({
      ...await generationInput(db, keys, { ...input, shot, kind }, flat[shot], settings),
      shot_index: shot, kind, model_id: model.id, model_version: model.version, provider_model_id: model.provider_model_id,
      provider, unit_credits: generationCredits,
    });
  }
  return {
    episode: input.episode, board: input.board, scope: shots, kinds,
    model: [...new Set(items.map((item) => item.provider_model_id))].join(', '), provider, items,
    count: items.length, unitCredits: generationCredits, totalCredits: items.length * generationCredits,
    priceKnown: true,
    remainingCredits: budget.credit_balance, tasks: tasks.total, batches: count.total,
    scriptRevision: board.script_revision, configBaseline: board.config_baseline,
  };
}

/** 创建报价单（pending），仍不创建任务、不扣费；过期或基线变更需重新确认。 */
export async function createQuote(db: Database, actor: Identity, project: string, input: QuoteInput, request: string) {
  return db.transaction(async (client) => {
  const preview = await quotePreview(client, actor, project, input);
  const id = randomUUID();
  const keys = scopeOf(actor, project);
  await client.query(`INSERT INTO story_generation_quotes
    (workspace_id, project_id, id, episode_id, board_id, scope_json, kinds_json, model, provider, count,
     unit_credits, total_credits, price_known, config_baseline, expires_at, requested_by)
    VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11,$12,$13,$14, now() + interval '15 minutes',$15)`,
  [...keys, id, preview.episode, preview.board, JSON.stringify(preview.scope),
    JSON.stringify(preview.kinds), preview.model, preview.provider, preview.count, preview.unitCredits,
    preview.totalCredits, preview.priceKnown, preview.configBaseline, actor.id]);
  for (const item of preview.items) await client.query(`INSERT INTO story_generation_quote_items
    (workspace_id, project_id, quote_id, shot_index, kind, model_id, model_version, provider, provider_model_id,
     prompt, aspect_ratio, shot_seconds, references_json, unit_credits)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14)`,
  [...keys, id, item.shot_index, item.kind, item.model_id, item.model_version, item.provider, item.provider_model_id,
    item.prompt, item.aspect_ratio, item.shot_seconds, JSON.stringify(item.references), item.unit_credits]);
  await auditWriting(client, actor, project, 'quote.created', request);
  return { id, ...preview, state: 'pending' };
  });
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
    const { rows: [workspace] } = await client.query<{ credit_balance: number }>(
      'SELECT credit_balance FROM story_workspaces WHERE id = $1 FOR UPDATE', [actor.workspace_id]);
    const { rows: [existing] } = await client.query<{ id: string; quote_id: string; credits: number; job_count: number; project_id: string; requested_by: string }>(
      `SELECT b.id, b.quote_id, b.credits, b.job_count, b.project_id, q.requested_by FROM story_generation_batches b
        JOIN story_generation_quotes q ON (q.workspace_id,q.project_id,q.id) = (b.workspace_id,b.project_id,b.quote_id)
        WHERE b.workspace_id = $1 AND b.idempotency_key = $2`, [actor.workspace_id, idempotencyKey]);
    if (existing) {
      if (existing.project_id !== project || existing.quote_id !== quoteId || existing.requested_by !== actor.id) {
        throw new WritingError(409, '此幂等键已用于其他报价');
      }
      const { id, quote_id, credits, job_count } = existing;
      return { batch: { id, quote_id, credits, job_count }, created: false, credits: workspace.credit_balance, jobsCreated: 0 };
    }
    const { rows: [quote] } = await client.query<{
      id: string; episode_id: string; board_id: string; scope_json: number[]; kinds_json: MediaKind[];
      model: string; provider: string; count: number; unit_credits: number; total_credits: number; price_known: boolean;
      state: string; config_baseline: string | null; expires_at: Date; requested_by: string | null;
    }>(`SELECT * FROM story_generation_quotes
      WHERE workspace_id = $1 AND project_id = $2 AND id = $3 FOR UPDATE`, [...keys, quoteId]);
    if (!quote) throw new WritingError(404, '报价单不存在');
    if (quote.state === 'confirmed') throw new WritingError(409, '此报价单已确认，请查询原批次');
    if (quote.state !== 'pending' || new Date(quote.expires_at).getTime() <= Date.now()) throw new WritingError(409, '报价单已过期，请重新确认');
    if (quote.requested_by !== actor.id) throw new WritingError(404, '报价单不存在');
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

    const { rows: jobs } = await client.query<Omit<QuoteItem, 'references'> & { references_json: unknown; status: string }>(
      `SELECT i.*, m.status FROM story_generation_quote_items i JOIN story_model_profiles m ON m.id = i.model_id
       WHERE i.workspace_id = $1 AND i.project_id = $2 AND i.quote_id = $3 ORDER BY i.shot_index,i.kind FOR SHARE OF m`, [...keys, quoteId]);
    if (jobs.length !== quote.count || jobs.some((job) => job.status !== 'enabled') ||
      jobs.reduce((sum, job) => sum + job.unit_credits, 0) !== quote.total_credits) {
      throw new WritingError(409, '报价明细或模型状态已变化，请重新报价');
    }
    await ensureOpeningBalance(client, actor.workspace_id);
    const batchId = randomUUID();
    await client.query(`INSERT INTO story_generation_batches
      (workspace_id, project_id, id, quote_id, idempotency_key, credits, job_count)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`, [...keys, batchId, quoteId, idempotencyKey, quote.total_credits, jobs.length]);
    for (const job of jobs) {
      await client.query(`INSERT INTO story_generation_jobs
        (workspace_id, project_id, id, episode_id, board_id, shot_index, kind, provider, model, prompt,
         request_key, aspect_ratio, shot_seconds, batch_id, references_json, model_id, model_version)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17)`,
      [...keys, randomUUID(), quote.episode_id, quote.board_id, job.shot_index, job.kind, job.provider,
        job.provider_model_id, job.prompt, randomUUID(), job.aspect_ratio, job.shot_seconds, batchId,
        JSON.stringify(job.references_json), job.model_id, job.model_version]);
    }
    await client.query('UPDATE story_workspaces SET credit_balance = credit_balance - $2 WHERE id = $1',
      [actor.workspace_id, quote.total_credits]);
    await client.query(`UPDATE story_generation_quotes SET state = 'confirmed'
      WHERE workspace_id = $1 AND project_id = $2 AND id = $3`, [...keys, quoteId]);
    await auditWriting(client, actor, project, 'quote.confirmed', request);
    const { rows: [balance] } = await client.query<{ credit_balance: number }>(
      'SELECT credit_balance FROM story_workspaces WHERE id = $1', [actor.workspace_id]);
    await recordCreditSpend(client, actor.workspace_id, project, batchId, `生成批次 · ${quote.model}`, quote.total_credits, balance.credit_balance);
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
