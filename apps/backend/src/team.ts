import type { Identity, WorkspaceRole } from './accounts.js';
import type { Database } from './db.js';
import { Router, type Response } from 'express';
import { WritingError, writingText } from './writing.js';
import { workspaceActivity } from './workspace-activity.js';

type Member = { email: string; role: WorkspaceRole; active: boolean };

export function mayWrite(role: WorkspaceRole, method: string, path: string) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(method) || /^\/(logout|team\/(select|read))\/?$/i.test(path)) return true;
  if (/^\/team(?:\/|$)/i.test(path)) return role === 'owner';
  if (/^\/(?:api\/)?projects\/[^/]+\/files(?:\/|$)/i.test(path)) return role !== 'viewer';
  if (/^\/(?:api\/)?projects\/[^/]+\/production\/entities\/[^/]+\/media\/?$/i.test(path)) return role !== 'viewer';
  const decision = /^\/(?:api\/)?projects\/[^/]+\/(writing\/decision|production\/episodes\/[^/]+\/(adoption|shot-media)|workflow\/(adoption|takes|quotes\/[^/]+\/confirm|reviews\/[^/]+\/decision|delivery\/export))\/?$/i.test(path);
  if (/^\/api\/catalog\/(?:skills\/[^/]+\/favorite|submissions)\/?$/i.test(path)) return role !== 'viewer';
  if (/^\/api\/catalog\/skill-reviews\/[^/]+\/decision\/?$/i.test(path)) return role === 'owner' || role === 'reviewer';
  return role === 'owner' || (decision ? role === 'reviewer' : role === 'editor');
}

export async function setMember(db: Database, actor: Identity, email: string, role: string, active: boolean) {
  if (actor.role !== 'owner') throw new WritingError(403, '需要管理员权限');
  if (!['editor', 'reviewer', 'viewer'].includes(role)) throw new WritingError(400, '成员角色无效');
  await db.transaction(async (client) => {
    const { rows: [user] } = await client.query<{ id: string }>('SELECT id FROM story_users WHERE email = $1', [email.trim().toLowerCase()]);
    if (!user) throw new WritingError(404, '账号不存在');
    if (user.id === actor.id) throw new WritingError(400, '不可变更工作区管理员');
    await client.query(`INSERT INTO story_workspace_members (workspace_id, user_id, role, active) VALUES ($1,$2,$3,$4)
      ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role, active = EXCLUDED.active`, [actor.workspace_id, user.id, role, active]);
  });
}

export function teamRoutes(db: Database, switchWorkspace: (response: Response, workspace: string) => Promise<boolean>) {
  const router = Router();
  const actor = (response: Response): Identity => response.locals.identity;
  router.get('/api/team', async (_request, response) => {
    const identity = actor(response);
    const { rows: spaces } = await db.query<{ id: string; name: string; owner: string }>(`SELECT w.id, w.name, u.email AS owner
      FROM story_workspace_members m JOIN story_workspaces w ON w.id = m.workspace_id JOIN story_users u ON u.id = w.owner_id
      WHERE m.user_id = $1 AND m.active ORDER BY w.name, w.id`, [identity.id]);
    const { rows: [quota] } = await db.query<{ media_daily_limit: number | null; used: number }>(`SELECT w.media_daily_limit,
      (SELECT count(*)::int FROM story_generation_attempts a WHERE a.workspace_id = w.id AND started_at >= now() - interval '24 hours') AS used
      FROM story_workspaces w WHERE w.id = $1`, [identity.workspace_id]);
    const notices = await workspaceActivity(db, identity, 100);
    const { rows: members } = identity.role !== 'owner' ? { rows: [] } : await db.query<Member>(`SELECT u.email, m.role, m.active FROM story_workspace_members m
      JOIN story_users u ON u.id = m.user_id WHERE m.workspace_id = $1 ORDER BY u.email`, [identity.workspace_id]);
    return response.json({ spaces, workspace: identity.workspace_id, role: identity.role, quota, notices, members, me: identity.email });
  });
  router.post('/team/select', async (request, response) => {
    if (!await switchWorkspace(response, writingText(request.body?.workspace, 256))) throw new WritingError(404, '工作区不可访问');
    return response.redirect(303, '/team');
  });
  router.post('/team/members', async (request, response) => {
    if (request.body?.active !== 'true' && request.body?.active !== 'false') throw new WritingError(400, '成员状态无效');
    await setMember(db, actor(response), writingText(request.body.email, 254), writingText(request.body.role, 20), request.body.active === 'true');
    return response.redirect(303, '/team');
  });
  router.post('/team/quota', async (request, response) => {
    const identity = actor(response);
    if (identity.role !== 'owner') throw new WritingError(403, '需要管理员权限');
    const limit = request.body?.limit === '' ? null : Number(request.body?.limit);
    if (limit !== null && (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000)) throw new WritingError(400, '配额无效');
    await db.query('UPDATE story_workspaces SET media_daily_limit = $2 WHERE id = $1 AND owner_id = $3', [identity.workspace_id, limit, identity.id]);
    return response.redirect(303, '/team');
  });
  router.post('/team/read', async (request, response) => {
    const identity = actor(response);
    const id = writingText(request.body?.id, 18);
    if (!/^\d+$/.test(id)) throw new WritingError(400, '通知编号无效');
    await db.query(`INSERT INTO story_notification_reads (notification_id, user_id) SELECT id, $1 FROM story_notifications
      WHERE id = $2 AND workspace_id = $3 ON CONFLICT DO NOTHING`, [identity.id, id, identity.workspace_id]);
    return response.redirect(303, '/team');
  });
  return router;
}
