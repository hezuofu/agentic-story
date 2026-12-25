import type { Database } from './db.js';
type Task = { id: string; episode_id: string; number: number; label: string; status: string; source: string };
export async function recentTasks(db: Database, workspace: string, project: string) {
  const { rows } = await db.query<Task>(`SELECT t.id, t.episode_id, ep.number, t.label, t.status, t.source FROM (
      SELECT id, episode_id, kind AS label, status, created_at, 'media' AS source FROM story_generation_jobs WHERE workspace_id = $1 AND project_id = $2
      UNION ALL
      SELECT id, episode_id, mode AS label, status, created_at, 'timeline' AS source FROM story_exports WHERE workspace_id = $1 AND project_id = $2
    ) t JOIN story_episodes ep ON ep.workspace_id = $1 AND ep.project_id = $2 AND ep.id = t.episode_id
    ORDER BY CASE WHEN t.status IN ('queued', 'submitting', 'running', 'needs_review') THEN 0 ELSE 1 END, t.created_at DESC, t.id LIMIT 8`, [workspace, project]);
  return rows;
}
