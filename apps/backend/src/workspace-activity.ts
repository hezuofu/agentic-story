import type { Identity } from './accounts.js';
import type { Database } from './db.js';

export async function workspaceActivity(db: Database, identity: Identity, limit = 12) {
  const { rows } = await db.query<{ id: string | number; event: string; project_id: string; name: string; unread: boolean }>(`
    SELECT n.id, n.event, n.project_id, p.name, r.notification_id IS NULL AS unread
    FROM story_notifications n JOIN story_projects p ON p.workspace_id = n.workspace_id AND p.id = n.project_id
    LEFT JOIN story_notification_reads r ON r.notification_id = n.id AND r.user_id = $2
    WHERE n.workspace_id = $1 ORDER BY n.id DESC LIMIT $3`, [identity.workspace_id, identity.id, limit]);
  return rows;
}
