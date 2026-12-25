import type { Identity, WorkspaceRole } from './accounts.js';
import type { Database } from './db.js';
import { escapeHtml, frame, problemView } from './views.js';
import { badge, galleryHead, noticeBar, panelTitle } from './ui.js';
import { Router, type ErrorRequestHandler, type Response } from 'express';
import { WritingError, writingText } from './writing.js';

type Member = { email: string; role: WorkspaceRole; active: boolean };
const roles: Record<WorkspaceRole, string> = { owner: '管理员', editor: '编辑', reviewer: '审核员', viewer: '查看者' };
const events: Record<string, string> = { 'generation.succeeded': '生成成功', 'generation.failed': '生成失败', 'generation.needs_review': '生成待对账',
  'export.succeeded': '导出成功', 'export.failed': '导出失败', 'script.draft_created': '剧本待审核',
  'bible.draft_created': '故事圣经待审核', 'outline.draft_created': '大纲待审核' };

export function mayWrite(role: WorkspaceRole, method: string, path: string) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(method) || /^\/(logout|team\/(select|read))\/?$/i.test(path)) return true;
  if (/^\/team(?:\/|$)/i.test(path)) return role === 'owner';
  if (/^\/(?:api\/)?projects\/[^/]+\/files(?:\/|$)/i.test(path)) return role !== 'viewer';
  if (/^\/(?:api\/)?projects\/[^/]+\/production\/entities\/[^/]+\/media\/?$/i.test(path)) return role !== 'viewer';
  const decision = /^\/(?:api\/)?projects\/[^/]+\/(writing\/decision|production\/episodes\/[^/]+\/(adoption|shot-media))\/?$/i.test(path);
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
  router.get('/team', async (_request, response) => {
    const identity = actor(response);
    const { rows: spaces } = await db.query<{ id: string; name: string; owner: string }>(`SELECT w.id, w.name, u.email AS owner
      FROM story_workspace_members m JOIN story_workspaces w ON w.id = m.workspace_id JOIN story_users u ON u.id = w.owner_id
      WHERE m.user_id = $1 AND m.active ORDER BY w.name, w.id`, [identity.id]);
    const spaceOptions = spaces.map((space) => `<option value="${escapeHtml(space.id)}"${space.id === identity.workspace_id ? ' selected' : ''}>${escapeHtml(space.name)} · ${escapeHtml(space.owner)}</option>`).join('');
    const { rows: [quota] } = await db.query<{ media_daily_limit: number | null; used: number }>(`SELECT w.media_daily_limit,
      (SELECT count(*)::int FROM story_generation_attempts a WHERE a.workspace_id = w.id AND started_at >= now() - interval '24 hours') AS used
      FROM story_workspaces w WHERE w.id = $1`, [identity.workspace_id]);
    const { rows: notices } = await db.query<{ id: string | number; event: string; project_id: string; name: string; unread: boolean }>(`
      SELECT n.id, n.event, n.project_id, p.name, r.notification_id IS NULL AS unread
      FROM story_notifications n JOIN story_projects p ON p.workspace_id = n.workspace_id AND p.id = n.project_id
      LEFT JOIN story_notification_reads r ON r.notification_id = n.id AND r.user_id = $2
      WHERE n.workspace_id = $1 ORDER BY n.id DESC LIMIT 100`, [identity.workspace_id, identity.id]);
    const notificationList = notices.map((notice) => `<div class="update-item"><div class="update-info"><div class="t"><a href="/projects/${encodeURIComponent(notice.project_id)}">${escapeHtml(notice.name)}</a></div>
      <div class="d">${escapeHtml(events[notice.event] ?? notice.event)}</div></div>${notice.unread ? badge('未读', 'accent') : badge('已读')}
      ${notice.unread ? `<form action="/team/read" method="post"><input type="hidden" name="id" value="${notice.id}"><button class="btn btn-ghost btn-sm">标为已读</button></form>` : ''}</div>`).join('');
    let configuration = '';
    if (identity.role === 'owner') {
      const { rows: members } = await db.query<Member>(`SELECT u.email, m.role, m.active FROM story_workspace_members m
        JOIN story_users u ON u.id = m.user_id WHERE m.workspace_id = $1 ORDER BY u.email`, [identity.workspace_id]);
      const roleOptions = Object.entries(roles).filter(([role]) => role !== 'owner').map(([role, name]) => `<option value="${role}">${name}</option>`).join('');
      const memberList = members.map((member) => `<div class="check-row"><span class="state ${member.active ? 'ok' : 'miss'}"></span><span>${escapeHtml(member.email)}</span>
        <span class="desc">${roles[member.role]}${member.active ? '' : ' · 已停用'}</span></div>`).join('');
      configuration = `<section>${panelTitle('成员', `${members.length} 位成员`, '')}
        <div class="check-list">${memberList}</div><form class="fields composer composer-inline" action="/team/members" method="post">
        <label>已有账号<input name="email" type="email" maxlength="254" required></label><label>角色<select name="role">${roleOptions}</select></label>
        <label>状态<select name="active"><option value="true">启用</option><option value="false">停用</option></select></label><button class="secondary">保存成员</button></form></section>
        <section>${panelTitle('生成配额', `过去 24 小时已尝试 ${quota.used} 次`)}<form class="fields composer composer-inline" action="/team/quota" method="post">
        <label>24 小时上限<input type="number" min="1" max="1000" name="limit" value="${quota.media_daily_limit ?? ''}"></label><button class="secondary">保存配额</button></form></section>`;
    }
    return response.send(frame('工作区', `<div class="page form-page">${galleryHead('工作区', '成员、配额与项目通知统一管理')}
      <section class="field-grid"><div class="field"><form class="fields" action="/team/select" method="post"><label>当前工作区<select name="workspace">${spaceOptions}</select></label>
      <button class="secondary">切换工作区</button></form></div><div class="field"><label>当前角色</label><div class="field-value">${roles[identity.role]}</div></div></section>
      ${configuration}
      <section>${panelTitle('通知', `${notices.length} 条最近动态`)}${notificationList ? `<div class="update-list">${notificationList}</div>` : noticeBar('暂无通知')}</section></div>`, identity));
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
  const handler: ErrorRequestHandler = (error, _request, response, next) => {
    if (!(error instanceof WritingError)) return next(error);
    return response.status(error.status).send(problemView(error.message, actor(response)));
  };
  router.use(handler);
  return router;
}
