import { randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import type { Database, Queries } from './db.js';
import { LocalMediaStore, mediaLimit } from './media-store.js';
import { getProject } from './projects.js';
import { WritingError, writingText } from './writing.js';

export type ProjectFile = { id: string; name: string; mime_type: string; bytes: number; storage_key: string; created_at: Date };

export async function projectFiles(db: Queries, actor: Identity, project: string) {
  const { rows } = await db.query<Omit<ProjectFile, 'storage_key'>>(`SELECT id, name, mime_type, bytes, created_at
    FROM story_project_files WHERE workspace_id = $1 AND project_id = $2 ORDER BY created_at DESC, id`, [actor.workspace_id, project]);
  return rows;
}

export async function findProjectFile(db: Queries, actor: Identity, project: string, id: string) {
  const { rows: [file] } = await db.query<ProjectFile>(`SELECT id, name, mime_type, bytes, storage_key, created_at
    FROM story_project_files WHERE workspace_id = $1 AND project_id = $2 AND id = $3`, [actor.workspace_id, project, id]);
  if (!file) throw new WritingError(404, '文件不存在');
  return file;
}

export async function uploadProjectFile(db: Database, store: LocalMediaStore, actor: Identity, project: string,
  name: string, mimeType: string, bytes: Uint8Array, request: string) {
  if (!bytes.length || bytes.length > mediaLimit) throw new WritingError(400, '文件须在 40 MiB 以内且不能为空');
  const cleanName = writingText(name, 255).trim();
  if (!cleanName) throw new WritingError(400, '文件名不能为空');
  const cleanMime = (mimeType.split(';', 1)[0] || 'application/octet-stream').toLowerCase().trim();
  if (!await getProject(db, actor.workspace_id, project)) throw new WritingError(404, '项目不存在');
  const storageKey = await store.put(bytes);
  const id = randomUUID();
  await db.transaction(async (client) => {
    const { rowCount } = await client.query('SELECT id FROM story_projects WHERE workspace_id = $1 AND id = $2 FOR UPDATE', [actor.workspace_id, project]);
    if (!rowCount) throw new WritingError(404, '项目不存在');
    await client.query(`INSERT INTO story_project_files (workspace_id, project_id, id, name, mime_type, bytes, storage_key)
      VALUES ($1, $2, $3, $4, $5, $6, $7)`, [actor.workspace_id, project, id, cleanName, cleanMime, bytes.length, storageKey]);
    await client.query(`INSERT INTO story_audit_events (id, workspace_id, actor_id, project_id, action, request_id)
      VALUES ($1, $2, $3, $4, 'project.file_uploaded', $5)`, [randomUUID(), actor.workspace_id, actor.id, project, request]);
  });
  return { id, name: cleanName, mime_type: cleanMime, bytes: bytes.length };
}

export async function deleteProjectFile(db: Database, actor: Identity, project: string, id: string, request: string) {
  await findProjectFile(db, actor, project, id);
  await db.transaction(async (client) => {
    await client.query(`DELETE FROM story_project_files WHERE workspace_id = $1 AND project_id = $2 AND id = $3`, [actor.workspace_id, project, id]);
    await client.query(`INSERT INTO story_audit_events (id, workspace_id, actor_id, project_id, action, request_id)
      VALUES ($1, $2, $3, $4, 'project.file_deleted', $5)`, [randomUUID(), actor.workspace_id, actor.id, project, request]);
  });
}
