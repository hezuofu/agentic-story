import { randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import { transaction, type Database, type Queries } from './db.js';
import { saveDraft } from './writing.js';
import { seedEpisodes, type Creation } from './creation.js';

export type Project = {
  id: string;
  name: string;
  status: string;
  source_kind: string;
  updated_at: Date;
  visual_style: string;
  aspect_ratio: Creation['ratio'];
  planned_episodes: number;
  featured: boolean;
};

const fields = 'id, name, status, source_kind, updated_at, visual_style, aspect_ratio, planned_episodes, featured';
export const pageSize = 24;

export async function listProjects(pool: Database, workspace: string, page: number) {
  const result = await pool.query<Project>(`SELECT ${fields} FROM story_projects
    WHERE workspace_id = $1 ORDER BY updated_at DESC, id LIMIT $2 OFFSET $3`,
  [workspace, pageSize + 1, (page - 1) * pageSize]);
  return { items: result.rows.slice(0, pageSize), hasNext: result.rows.length > pageSize };
}

export async function getProject(pool: Database | Queries, workspace: string, id: string) {
  const result = await pool.query<Project>(`SELECT ${fields} FROM story_projects WHERE workspace_id = $1 AND id = $2`, [workspace, id]);
  return result.rows[0];
}

export async function featuredProjects(db: Database, workspace: string) {
  const { rows } = await db.query<Project>(`SELECT ${fields} FROM story_projects
    WHERE workspace_id = $1 AND featured ORDER BY updated_at DESC, id LIMIT 12`, [workspace]);
  return rows;
}

export async function createProject(pool: Database, actor: Identity, name: string, requestId: string, idea?: string, settings?: Creation) {
  return transaction(pool, async (client) => {
    const { rows: [project] } = await client.query<Project>(`INSERT INTO story_projects
      (id, workspace_id, name, source_kind, created_by, updated_by, visual_style, aspect_ratio, planned_episodes)
      VALUES ($1, $2, $3, 'original', $4, $4, $5, $6, $7) RETURNING ${fields}`,
    [randomUUID(), actor.workspace_id, name, actor.id, settings?.style ?? 'cinematic', settings?.ratio ?? '9:16', settings?.episodes ?? 1]);
    if (settings) await seedEpisodes(client, actor.workspace_id, project.id, settings.episodes);
    await client.query(`INSERT INTO story_audit_events (id, workspace_id, actor_id, project_id, action, request_id)
      VALUES ($1, $2, $3, $4, 'project.created', $5)`, [randomUUID(), actor.workspace_id, actor.id, project.id, requestId]);
    if (idea) await saveDraft(client, actor, project.id, 'bible', idea, requestId);
    return project;
  });
}
