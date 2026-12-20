import { randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import type { Database, Queries } from './db.js';
import { seedEpisodes, type Creation } from './creation.js';

export const documentKinds = { bible: '故事圣经', outline: '大纲', script: '剧本' } as const;
export type DocumentKind = keyof typeof documentKinds;
export const documentLimit = 100_000;

export class WritingError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function documentKind(value: unknown): DocumentKind {
  if (typeof value !== 'string' || !Object.hasOwn(documentKinds, value)) throw new WritingError(400, '稿件类型无效');
  return value as DocumentKind;
}

export function writingText(value: unknown, max: number) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || value.includes('\0')) {
    throw new WritingError(400, `内容须在 ${max} 个字符以内，且不能为空`);
  }
  return value;
}

export type Revision = { id: string; kind: DocumentKind; body: string; state: string; current: boolean; created_at: Date };

export async function revisions(db: Queries, workspace: string, project: string, kind: DocumentKind, episode?: string) {
  if (episode) await requireScriptEpisode(db, workspace, project, kind, episode);
  const { rows } = await db.query<Revision>(`SELECT r.id, r.kind, r.body, r.state, r.created_at,
    COALESCE(r.id = CASE WHEN $4::text IS NULL THEN d.current_revision ELSE ep.current_script END, false) AS current
    FROM story_revisions r JOIN story_documents d USING (workspace_id, project_id, kind)
    LEFT JOIN story_episodes ep ON ep.workspace_id = r.workspace_id AND ep.project_id = r.project_id AND ep.id = r.episode_id
    WHERE r.workspace_id = $1 AND r.project_id = $2 AND r.kind = $3
      AND r.episode_id IS NOT DISTINCT FROM $4::text
    ORDER BY current DESC, r.created_at DESC, r.id LIMIT 50`,
  [workspace, project, kind, episode ?? null]);
  return rows;
}

export async function auditWriting(db: Queries, actor: Identity, project: string, action: string, request: string) {
  await db.query(`INSERT INTO story_audit_events (id, workspace_id, actor_id, project_id, action, request_id)
    VALUES ($1, $2, $3, $4, $5, $6)`, [randomUUID(), actor.workspace_id, actor.id, project, action, request]);
}

async function requireScriptEpisode(db: Queries, workspace: string, project: string, kind: DocumentKind, episode: string) {
  if (kind !== 'script') throw new WritingError(400, '分集稿件须为剧本');
  const { rowCount } = await db.query('SELECT id FROM story_episodes WHERE workspace_id = $1 AND project_id = $2 AND id = $3', [workspace, project, episode]);
  if (!rowCount) throw new WritingError(404, '剧集不存在');
}

export async function saveDraft(db: Queries, actor: Identity, project: string, kind: DocumentKind, body: string, request: string, episode?: string) {
  if (episode) await requireScriptEpisode(db, actor.workspace_id, project, kind, episode);
  const id = randomUUID();
  await db.query(`INSERT INTO story_documents (workspace_id, project_id, kind) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [actor.workspace_id, project, kind]);
  await db.query(`INSERT INTO story_revisions (id, workspace_id, project_id, kind, body, state, episode_id)
    VALUES ($1, $2, $3, $4, $5, 'draft', $6)`, [id, actor.workspace_id, project, kind, body, episode ?? null]);
  await auditWriting(db, actor, project, `${kind}.draft_created`, request);
  await db.query(`INSERT INTO story_notifications (workspace_id, project_id, event, subject_id) VALUES ($1,$2,$3,$4)
    ON CONFLICT DO NOTHING`, [actor.workspace_id, project, `${kind}.draft_created`, id]);
  return id;
}

export async function importScript(db: Database, actor: Identity, name: string, body: string, request: string, settings?: Creation) {
  const id = randomUUID();
  await db.transaction(async (client) => {
    await client.query(`INSERT INTO story_projects (id, workspace_id, name, source_kind, created_by, updated_by, visual_style, aspect_ratio, planned_episodes)
      VALUES ($1, $2, $3, 'script_import', $4, $4, $5, $6, $7)`, [id, actor.workspace_id, name, actor.id,
      settings?.style ?? 'cinematic', settings?.ratio ?? '9:16', settings?.episodes ?? 1]);
    if (settings) await seedEpisodes(client, actor.workspace_id, id, settings.episodes);
    await saveDraft(client, actor, id, 'script', body, request);
    if (settings && settings.episodes > 1) {
      const headings = Array.from(body.matchAll(/^\s*(?:第\s*(\d{1,3})\s*集|EPISODE\s+(\d{1,3}))(?=\s|[：:.-]|$)/gim));
      const { rows: episodes } = await client.query<{ id: string; number: number }>(`SELECT id, number FROM story_episodes
        WHERE workspace_id = $1 AND project_id = $2 ORDER BY number`, [actor.workspace_id, id]);
      const seen = new Set<number>();
      for (const [index, heading] of headings.entries()) {
        const number = Number(heading[1] ?? heading[2]);
        const episode = episodes.find((item) => item.number === number);
        if (!episode || seen.has(number)) continue;
        seen.add(number);
        await saveDraft(client, actor, id, 'script', body.slice(heading.index, headings[index + 1]?.index).trim(), request, episode.id);
      }
    }
    await auditWriting(client, actor, id, 'project.script_imported', request);
  });
  return id;
}

export async function decideDraft(db: Database, actor: Identity, project: string, kind: DocumentKind, id: string,
  expected: string, accept: boolean, request: string, episode?: string) {
  await db.transaction(async (client) => {
    const keys = [actor.workspace_id, project, kind];
    const { rows: [document] } = await client.query<{ current_revision: string | null }>(
      `SELECT current_revision FROM story_documents WHERE workspace_id = $1 AND project_id = $2 AND kind = $3 FOR UPDATE`, keys);
    if (!document) throw new WritingError(404, '稿件不存在');
    let current = document.current_revision;
    if (episode) {
      await requireScriptEpisode(client, actor.workspace_id, project, kind, episode);
      const { rows: [record] } = await client.query<{ current_script: string | null }>(`SELECT current_script FROM story_episodes
        WHERE workspace_id = $1 AND project_id = $2 AND id = $3 FOR UPDATE`, [actor.workspace_id, project, episode]);
      current = record.current_script;
    }
    if (accept && (current ?? '') !== expected) throw new WritingError(409, '当前稿件已变化，请刷新后重试');
    const result = await client.query(`UPDATE story_revisions SET state = $5
      WHERE workspace_id = $1 AND project_id = $2 AND kind = $3 AND id = $4 AND state = 'draft' AND episode_id IS NOT DISTINCT FROM $6::text`,
    [...keys, id, accept ? 'accepted' : 'rejected', episode ?? null]);
    if (!result.rowCount) throw new WritingError(409, '草稿已处理或不存在');
    if (accept && episode) await client.query(`UPDATE story_episodes SET current_script = $4
      WHERE workspace_id = $1 AND project_id = $2 AND id = $3`, [actor.workspace_id, project, episode, id]);
    if (accept && !episode) await client.query(`UPDATE story_documents SET current_revision = $4
      WHERE workspace_id = $1 AND project_id = $2 AND kind = $3`, [...keys, id]);
    await auditWriting(client, actor, project, `${kind}.${accept ? 'accepted' : 'rejected'}`, request);
  });
}
