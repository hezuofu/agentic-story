import { randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import type { Database, Queries } from './db.js';
import { maintainJobLease } from './job-lease.js';
import { resolveSelectedMediaModel } from './model-registry.js';
import { episodeBoards, requireAdoptedShot, type Shot } from './production.js';
import { ProviderRejected, type MediaProvider, type MediaResult } from './media-provider.js';
import { LocalMediaStore, MediaStoreUnavailable, mediaType, type MediaKind } from './media-store.js';
import { auditWriting, WritingError } from './writing.js';

type Reference = { asset_id: string; asset_version: number; name: string };
export async function generationInput(db: Queries, keys: string[], input: {
  episode: string; board: string; shot: number; kind: MediaKind;
}, shot: Shot, settings: { aspect_ratio: string; visual_style: string }) {
  const references = input.kind === 'audio' ? [] : (await db.query<Reference>(`SELECT m.asset_id, m.asset_version, e.name
    FROM story_entity_media m JOIN story_production_entities e ON (e.workspace_id,e.project_id,e.id) = (m.workspace_id,m.project_id,m.entity_id)
    WHERE m.workspace_id = $1 AND m.project_id = $2 AND m.entity_id = ANY($3::text[]) AND m.adopted ORDER BY m.entity_id`,
  [...keys, shot.entities ?? []])).rows;
  if (input.kind === 'video') {
    const { rows: [image] } = await db.query<Reference>(`SELECT asset_id, asset_version, '镜头参考图' AS name FROM story_shot_media
      WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND board_id = $4 AND shot_index = $5 AND kind = 'image'`,
    [...keys, input.episode, input.board, input.shot]);
    if (image) references.unshift(image);
  }
  const prompt = input.kind === 'audio' ? (shot.dialogue || shot.sound || shot.description) : [shot.prompt || shot.description,
    `Visual style: ${settings.visual_style}. Aspect ratio: ${settings.aspect_ratio}.`, shot.framing, shot.angle, shot.movement,
    shot.negativePrompt ? `Avoid: ${shot.negativePrompt}` : ''].filter(Boolean).join('\n');
  return { prompt, references, aspect_ratio: settings.aspect_ratio, shot_seconds: shot.seconds ?? 5 };
}
type Job = { id: string; workspace_id: string; project_id: string; kind: MediaKind; provider: string; model: string; prompt: string;
  references_json: Reference[]; aspect_ratio: string | null; shot_seconds: number | null;
  episode_id: string; board_id: string; shot_index: number; status: string; remote_id: string | null; attempts: number; error: string | null };
type Asset = { id: string; kind: MediaKind; name: string; version: number; mime_type: string; storage_key: string; job_id: string | null; bytes: number };
const jobKeys = (job: Job) => [job.workspace_id, job.project_id, job.id];

export async function mediaList(db: Queries, actor: Identity, project: string) {
  const keys = [actor.workspace_id, project];
  const { rows: jobs } = await db.query<Job>(`SELECT id, kind, provider, model, episode_id, board_id, shot_index, status, remote_id, attempts, error
    FROM story_generation_jobs WHERE workspace_id = $1 AND project_id = $2 ORDER BY created_at DESC LIMIT 100`, keys);
  const { rows: assets } = await db.query<Omit<Asset, 'storage_key'> & { shot_candidate: boolean }>(`SELECT id, kind, name, version, mime_type, bytes, job_id,
    EXISTS (SELECT 1 FROM story_shot_media_candidates c WHERE c.workspace_id = a.workspace_id AND c.project_id = a.project_id
      AND c.asset_id = a.id AND c.asset_version = a.version) AS shot_candidate
    FROM story_media_assets a WHERE workspace_id = $1 AND project_id = $2 ORDER BY created_at DESC LIMIT 100`, keys);
  return { jobs, assets };
}

export async function findAsset(db: Queries, actor: Identity, project: string, asset: string, version: number) {
  const { rows: [result] } = await db.query<Asset>(`SELECT id, kind, name, version, mime_type, storage_key, job_id, bytes
    FROM story_media_assets WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND version = $4`, [actor.workspace_id, project, asset, version]);
  if (!result) throw new WritingError(404, '素材不存在');
  return result;
}

async function verifiedMedia(store: LocalMediaStore, bytes: Uint8Array, kind: MediaKind, inputMime: string) {
  const mime = mediaType(kind, inputMime);
  const key = await store.putVerified(bytes, kind, mime);
  return { key, mime };
}

async function verifyUpload(store: LocalMediaStore, bytes: Uint8Array, kind: MediaKind, mime: string) {
  return verifiedMedia(store, bytes, kind, mime).catch((error: unknown) => {
    if (error instanceof MediaStoreUnavailable) throw error;
    throw new WritingError(400, '无法读取该媒体文件');
  });
}

async function insertUpload(client: Queries, keys: string[], id: string, version: number, kind: MediaKind, name: string,
  media: { mime: string; key: string }, bytes: number) {
  await client.query(`INSERT INTO story_media_assets (workspace_id, project_id, id, kind, name, version, mime_type, bytes, storage_key)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`, [...keys, id, kind, name, version, media.mime, bytes, media.key]);
}

export async function uploadMedia(db: Database, store: LocalMediaStore, actor: Identity, project: string, kind: MediaKind, name: string,
  inputMime: string, bytes: Uint8Array, request: string, parent?: { id: string; version: number }) {
  const media = await verifyUpload(store, bytes, kind, inputMime);
  const id = parent?.id ?? randomUUID();
  return db.transaction(async (client) => {
    const keys = [actor.workspace_id, project];
    await client.query('SELECT id FROM story_projects WHERE workspace_id = $1 AND id = $2 FOR UPDATE', keys);
    let version = 1;
    if (parent) {
      const pinned = await client.query(`SELECT 1 FROM story_shot_media_candidates
        WHERE workspace_id = $1 AND project_id = $2 AND asset_id = $3`, [...keys, id]);
      if (pinned.rowCount) throw new WritingError(409, '请在对应镜头中上传新的候选素材');
      const { rows: [latest] } = await client.query<{ version: number; kind: MediaKind }>(`SELECT version, kind FROM story_media_assets
        WHERE workspace_id = $1 AND project_id = $2 AND id = $3 ORDER BY version DESC LIMIT 1`, [...keys, id]);
      if (!latest || latest.version !== parent.version || latest.kind !== kind) throw new WritingError(409, '素材版本已变化或格式类型不符');
      version = latest.version + 1;
    }
    await insertUpload(client, keys, id, version, kind, name, media, bytes.byteLength);
    await auditWriting(client, actor, project, 'media.uploaded', request);
    return { id, version };
  });
}

export async function uploadShotCandidate(db: Database, store: LocalMediaStore, actor: Identity, project: string,
  target: { episode: string; board: string; shot: number; kind: MediaKind }, name: string, mime: string, bytes: Uint8Array, request: string) {
  const keys = [actor.workspace_id, project];
  const scope = [...keys, target.episode];
  await requireAdoptedShot(db, scope, target.board, target.shot);
  const media = await verifyUpload(store, bytes, target.kind, mime);
  const id = randomUUID();
  return db.transaction(async (client) => {
    await requireAdoptedShot(client, scope, target.board, target.shot, true);
    await insertUpload(client, keys, id, 1, target.kind, name, media, bytes.byteLength);
    await client.query(`INSERT INTO story_shot_media_candidates (workspace_id, project_id, episode_id, board_id, shot_index, asset_id, asset_version)
      VALUES ($1, $2, $3, $4, $5, $6, 1)`, [...scope, target.board, target.shot, id]);
    await auditWriting(client, actor, project, 'shot.candidate_uploaded', request);
    return { id, version: 1 };
  });
}

export async function enqueueMedia(db: Database, actor: Identity, project: string, provider: MediaProvider, input: {
  episode: string; board: string; shot: number; kind: MediaKind; key: string;
}, request: string) {
  return (await enqueueMediaBatch(db, actor, project, provider, [input], request))[0];
}

export async function enqueueMediaBatch(db: Database, actor: Identity, project: string, provider: MediaProvider, inputs: {
  episode: string; board: string; shot: number; kind: MediaKind; key: string;
}[], request: string) {
  if (!inputs.length || inputs.length > 250) throw new WritingError(400, '请选择 1 至 250 个镜头');
  return db.transaction(async (client) => {
    await client.query('SELECT id FROM story_workspaces WHERE id = $1 FOR UPDATE', [actor.workspace_id]);
    const batch = [];
    for (const input of inputs) batch.push(await queueShot(client, actor, project, provider, input, request));
    return batch;
  });
}

async function queueShot(client: Queries, actor: Identity, project: string, provider: MediaProvider, input: {
  episode: string; board: string; shot: number; kind: MediaKind; key: string;
}, request: string) {
    const keys = [actor.workspace_id, project];
    const { rows: [existing] } = await client.query<Job>('SELECT * FROM story_generation_jobs WHERE workspace_id = $1 AND request_key = $2', [actor.workspace_id, input.key]);
    if (existing) {
      if (existing.project_id !== project || existing.episode_id !== input.episode || existing.board_id !== input.board ||
          existing.shot_index !== input.shot || existing.kind !== input.kind) throw new WritingError(409, '此请求编号已用于其他生成任务');
      return { id: existing.id, created: false };
    }
    await client.query('SELECT id FROM story_episodes WHERE workspace_id = $1 AND project_id = $2 AND id = $3 FOR UPDATE', [...keys, input.episode]);
    const { episode, boards } = await episodeBoards(client, actor, project, input.episode);
    const shot = boards.find((board) => board.id === input.board)?.scenes.flatMap((scene) => scene.shots)[input.shot];
    if (episode.adopted_board !== input.board || !shot) throw new WritingError(409, '请从已采用的分镜选择镜头');
    const { rows: [settings] } = await client.query<{ visual_style: string; aspect_ratio: string }>('SELECT visual_style, aspect_ratio FROM story_projects WHERE workspace_id = $1 AND id = $2', keys);
    const model = await resolveSelectedMediaModel(client, input.kind);
    const snapshot = await generationInput(client, keys, input, shot, settings);
    const id = randomUUID();
    await client.query(`INSERT INTO story_generation_jobs (workspace_id, project_id, id, episode_id, board_id, shot_index, kind, provider, model, prompt, request_key, references_json, aspect_ratio, shot_seconds, model_id, model_version)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,$16)`, [...keys, id, input.episode, input.board, input.shot, input.kind, provider.id, model.provider_model_id, snapshot.prompt, input.key,
      JSON.stringify(snapshot.references), snapshot.aspect_ratio, snapshot.shot_seconds, model.id, model.version]);
    await auditWriting(client, actor, project, 'generation.queued', request);
    return { id, created: true };
}

export async function changeJob(db: Database, actor: Identity, project: string, id: string,
  intent: 'retry' | 'cancel' | 'reconcile', request: string, remote?: string) {
  return db.transaction(async (client) => {
    const keys = [actor.workspace_id, project, id];
    const { rows: [job] } = await client.query<Job>(`SELECT * FROM story_generation_jobs WHERE workspace_id = $1 AND project_id = $2 AND id = $3 FOR UPDATE`, keys);
    if (!job) throw new WritingError(404, '生成任务不存在');
    const next = intent === 'retry' && job.status === 'failed' ? 'queued'
      : intent === 'cancel' && ['queued', 'running'].includes(job.status) ? 'cancelled'
      : intent === 'reconcile' && job.status === 'needs_review' && remote ? 'running' : null;
    if (!next) throw new WritingError(409, '当前任务状态不允许此操作');
    await client.query(`UPDATE story_generation_jobs SET status = $4, remote_id = $5, next_run = now(), lease = NULL, lease_until = NULL, error = NULL
      WHERE workspace_id = $1 AND project_id = $2 AND id = $3`, [...keys, next, intent === 'reconcile' ? remote : next === 'queued' ? null : job.remote_id]);
    if (job.attempts && (intent === 'cancel' || intent === 'reconcile')) await client.query(`UPDATE story_generation_attempts
      SET status = $5, remote_id = $6 WHERE workspace_id = $1 AND project_id = $2 AND job_id = $3 AND number = $4`,
    [...keys, job.attempts, next, remote ?? job.remote_id]);
    await auditWriting(client, actor, project, `generation.${intent}`, request);
  });
}

async function claim(db: Database, provider: string, budget: number) {
  if (budget <= 0) return undefined;
  return db.transaction(async (client) => {
    await client.query(`UPDATE story_generation_jobs SET status = 'needs_review', lease = NULL, lease_until = NULL, error = '提交结果未知，请核对供应商任务'
      WHERE provider = $1 AND status = 'submitting' AND lease_until <= now()`, [provider]);
    await client.query(`UPDATE story_generation_attempts a SET status = 'needs_review', error = j.error FROM story_generation_jobs j
      WHERE j.workspace_id = a.workspace_id AND j.project_id = a.project_id AND j.id = a.job_id AND j.attempts = a.number
      AND j.provider = $1 AND j.status = 'needs_review' AND a.status = 'submitting'`, [provider]);
    const { rows: [job] } = await client.query<Job>(`SELECT * FROM story_generation_jobs
      WHERE provider = $1 AND status IN ('queued', 'running') AND next_run <= now() AND (lease_until IS NULL OR lease_until <= now())
      ORDER BY next_run, created_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`, [provider]);
    if (!job) return undefined;
    const keys = jobKeys(job);
    if (job.status === 'queued') {
      const { rows: [workspace] } = await client.query<{ media_daily_limit: number | null }>(
        'SELECT media_daily_limit FROM story_workspaces WHERE id = $1 FOR UPDATE', [job.workspace_id]);
      const { rows: [usage] } = await client.query<{ total: number }>(`SELECT count(*)::int AS total FROM story_generation_attempts
        WHERE workspace_id = $1 AND started_at >= now() - interval '24 hours'`, [job.workspace_id]);
      if (usage.total >= Math.min(workspace.media_daily_limit ?? budget, budget)) {
        await client.query(`UPDATE story_generation_jobs SET status = 'failed', error = '已达到 24 小时生成次数上限'
          WHERE workspace_id = $1 AND project_id = $2 AND id = $3`, keys);
        return undefined;
      }
      job.attempts++;
      await client.query(`INSERT INTO story_generation_attempts (workspace_id, project_id, job_id, number, status)
        VALUES ($1,$2,$3,$4,'submitting')`, [...keys, job.attempts]);
    }
    const lease = randomUUID();
    await client.query(`UPDATE story_generation_jobs SET status = $4, lease = $5, lease_until = now() + interval '100 seconds', attempts = $6
      WHERE workspace_id = $1 AND project_id = $2 AND id = $3`, [...keys, job.status === 'queued' ? 'submitting' : 'running', lease, job.attempts]);
    return { job, lease };
  });
}

export async function runMediaJob(db: Database, store: LocalMediaStore, provider: MediaProvider, budget: number) {
  const claimResult = await claim(db, provider.id, budget);
  if (!claimResult) return false;
  const { job, lease } = claimResult;
  const keys = jobKeys(job);
  const stopRenewing = maintainJobLease(() => db.query(`UPDATE story_generation_jobs
    SET lease_until = now() + interval '100 seconds'
    WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND lease = $4`, [...keys, lease]));
  let result: MediaResult | undefined;
  let media: Awaited<ReturnType<typeof verifiedMedia>> | undefined;
  let submitted = false;
  let status: string;
  let error: string | null = null;
  try {
    if (job.status === 'running' && job.remote_id) {
      result = await provider.poll(job.kind, job.remote_id, job.model);
    } else {
      const references = provider.referenceKinds?.includes(job.kind) ? await Promise.all(job.references_json.map(async (ref) => {
        const { rows: [asset] } = await db.query<Asset>(`SELECT mime_type, storage_key FROM story_media_assets
          WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND version = $4`, [job.workspace_id, job.project_id, ref.asset_id, ref.asset_version]);
        return { name: ref.name, mime: asset.mime_type, path: await store.localPath(asset.storage_key) };
      })) : [];
      submitted = true;
      result = await provider.submit(job.kind, job.model, job.prompt, `${job.id}-${job.attempts}`, {
        references, aspectRatio: job.aspect_ratio ?? undefined, seconds: job.shot_seconds ?? undefined,
      });
    }
    if (result.state === 'ready') {
      media = await verifiedMedia(store, result.bytes, job.kind, result.mime);
      status = 'succeeded';
    } else status = 'running';
  } catch (failure) {
    if (failure instanceof ProviderRejected) {
      status = 'failed';
      error = '供应商拒绝或生成失败';
    } else if (job.status === 'running') {
      status = 'running';
      error = '获取结果暂时失败，正在重试';
    } else if (!submitted) {
      status = 'failed';
      error = '无法读取参考素材，未向供应商提交任务，可重试';
    } else {
      status = 'needs_review';
      error = result?.state === 'ready' ? '供应商已返回结果，但未能保存可用素材，请核对供应商任务' : '提交结果未知，请核对供应商任务';
    }
  } finally { await stopRenewing(); }
  const remote = result?.state === 'pending' ? result.id : job.remote_id;
  await db.transaction(async (client) => {
    const updated = await client.query(`UPDATE story_generation_jobs SET status = $5, lease = NULL, lease_until = NULL, remote_id = $6,
      error = $7, next_run = CASE WHEN $7::text IS NULL THEN now() + interval '10 seconds' ELSE now() + interval '60 seconds' END
      WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND lease = $4`, [...keys, lease, status, remote, error]);
    if (!updated.rowCount) return;
    if (media && result?.state === 'ready') await client.query(`INSERT INTO story_media_assets
      (workspace_id, project_id, id, kind, name, mime_type, bytes, storage_key, job_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (workspace_id, project_id, job_id) DO NOTHING`, [job.workspace_id, job.project_id, randomUUID(), job.kind,
      `镜头 ${job.shot_index + 1} · ${job.model}`, media.mime, result.bytes.byteLength, media.key, job.id]);
    await client.query(`UPDATE story_generation_attempts SET status = $5, remote_id = $6, error = $7
      WHERE workspace_id = $1 AND project_id = $2 AND job_id = $3 AND number = $4`, [...keys, job.attempts, status, remote, error]);
  });
  return true;
}

export function startMediaWorker(db: Database, store: LocalMediaStore, provider: MediaProvider, budget: number) {
  let active: Promise<unknown> | undefined;
  const timer = setInterval(() => {
    if (active) return;
    active = runMediaJob(db, store, provider, budget).catch(() => console.error('Media worker database operation failed'))
      .finally(() => { active = undefined; });
  }, 1000);
  return async () => { clearInterval(timer); await active; };
}
