import type { Identity } from './accounts.js';
import type { Database, Queries } from './db.js';
import { findAsset } from './media.js';
import type { MediaKind } from './media-store.js';
import { requireAdoptedShot } from './production.js';
import { auditWriting, WritingError } from './writing.js';

export type ShotAsset = { shot_index: number; kind: MediaKind; asset_id: string; asset_version: number };

export async function shotMedia(db: Queries, actor: Identity, project: string, episode: string, board: string) {
  const keys = [actor.workspace_id, project, episode, board];
  const { rows: adopted } = await db.query<ShotAsset>(`SELECT shot_index, kind, asset_id, asset_version FROM story_shot_media
    WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND board_id = $4`, keys);
  const { rows: jobs } = await db.query<{ id: string; shot_index: number; kind: MediaKind; status: string; error: string | null; asset_id: string | null; asset_version: number | null }>(`
    SELECT j.id, j.shot_index, j.kind, j.status, j.error, a.id AS asset_id, a.version AS asset_version
    FROM story_generation_jobs j LEFT JOIN story_media_assets a ON a.workspace_id = j.workspace_id AND a.project_id = j.project_id AND a.job_id = j.id
    WHERE j.workspace_id = $1 AND j.project_id = $2 AND j.episode_id = $3 AND j.board_id = $4
    ORDER BY j.created_at DESC, j.id`, keys);
  const { rows: candidates } = await db.query<ShotAsset & { name: string }>(`SELECT m.shot_index, a.kind, m.asset_id, m.asset_version, a.name
    FROM story_shot_media_candidates m JOIN story_media_assets a ON a.workspace_id = m.workspace_id AND a.project_id = m.project_id
      AND a.id = m.asset_id AND a.version = m.asset_version
    WHERE m.workspace_id = $1 AND m.project_id = $2 AND m.episode_id = $3 AND m.board_id = $4
    ORDER BY m.created_at DESC, m.asset_id`, keys);
  return { adopted, jobs, candidates };
}

export async function adoptShotMedia(db: Database, actor: Identity, project: string, episode: string,
  board: string, shot: number, asset: string, version: number, expected: string, request: string) {
  await db.transaction(async (client) => {
    const scope = [actor.workspace_id, project, episode];
    await requireAdoptedShot(client, scope, board, shot, true);
    const media = await findAsset(client, actor, project, asset, version);
    if (media.job_id) {
      const { rowCount } = await client.query(`SELECT id FROM story_generation_jobs WHERE workspace_id = $1 AND project_id = $2
        AND episode_id = $3 AND board_id = $4 AND shot_index = $5 AND id = $6 AND status = 'succeeded'`, [...scope, board, shot, media.job_id]);
      if (!rowCount) throw new WritingError(409, '素材不属于当前镜头版本');
    }
    const { rows: [candidate] } = await client.query<{ episode_id: string; board_id: string; shot_index: number }>(`SELECT episode_id, board_id, shot_index
      FROM story_shot_media_candidates WHERE workspace_id = $1 AND project_id = $2 AND asset_id = $3 AND asset_version = $4`,
    [actor.workspace_id, project, asset, version]);
    if (candidate && (candidate.episode_id !== episode || candidate.board_id !== board || candidate.shot_index !== shot)) {
      throw new WritingError(409, '上传候选不属于当前镜头版本');
    }
    const keys = [...scope, board, shot, media.kind];
    const { rows: [current] } = await client.query<ShotAsset>(`SELECT asset_id, asset_version FROM story_shot_media
      WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND board_id = $4 AND shot_index = $5 AND kind = $6`, keys);
    if ((current ? `${current.asset_id}:${current.asset_version}` : '') !== expected) throw new WritingError(409, '镜头素材已变化，请刷新');
    await client.query(`INSERT INTO story_shot_media (workspace_id, project_id, episode_id, board_id, shot_index, kind, asset_id, asset_version)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (workspace_id, project_id, episode_id, board_id, shot_index, kind)
      DO UPDATE SET asset_id = EXCLUDED.asset_id, asset_version = EXCLUDED.asset_version`, [...keys, asset, version]);
    await auditWriting(client, actor, project, 'shot.media_adopted', request);
  });
}

export async function entityMedia(db: Queries, actor: Identity, project: string) {
  const { rows } = await db.query<{ entity_id: string; asset_id: string; asset_version: number; adopted: boolean; name: string }>(`
    SELECT m.entity_id, m.asset_id, m.asset_version, m.adopted, a.name FROM story_entity_media m
    JOIN story_media_assets a ON a.workspace_id = m.workspace_id AND a.project_id = m.project_id AND a.id = m.asset_id AND a.version = m.asset_version
    WHERE m.workspace_id = $1 AND m.project_id = $2 ORDER BY m.adopted DESC, a.created_at DESC, a.id`, [actor.workspace_id, project]);
  return rows;
}

export async function updateEntityMedia(db: Database, actor: Identity, project: string, entity: string,
  asset: string, version: number, adopt: boolean, request: string) {
  await db.transaction(async (client) => {
    const keys = [actor.workspace_id, project, entity];
    const { rowCount } = await client.query('SELECT id FROM story_production_entities WHERE workspace_id = $1 AND project_id = $2 AND id = $3 FOR UPDATE', keys);
    if (!rowCount) throw new WritingError(404, '资产不存在');
    if ((await findAsset(client, actor, project, asset, version)).kind !== 'image') throw new WritingError(400, '资产候选须为图片');
    if (adopt) {
      await client.query(`UPDATE story_entity_media SET adopted = false WHERE workspace_id = $1 AND project_id = $2 AND entity_id = $3 AND adopted`, keys);
      const result = await client.query(`UPDATE story_entity_media SET adopted = true WHERE workspace_id = $1 AND project_id = $2
        AND entity_id = $3 AND asset_id = $4 AND asset_version = $5`, [...keys, asset, version]);
      if (!result.rowCount) throw new WritingError(409, '请先添加候选版本');
    } else {
      await client.query(`INSERT INTO story_entity_media (workspace_id, project_id, entity_id, asset_id, asset_version)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, [...keys, asset, version]);
    }
    await auditWriting(client, actor, project, adopt ? 'entity.media_adopted' : 'entity.media_linked', request);
  });
}
