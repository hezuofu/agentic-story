import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { Model } from '@agentic-box/core';
import express, { type ErrorRequestHandler, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { endSession, selectWorkspace, SESSION_MS, sessionIdentity, startSession, type Identity } from './accounts.js';
import { bookRoutes, sourcePanel } from './book-pages.js';
import { adaptationSource } from './books.js';
import { mediaRoutes } from './media-pages.js';
import { projectFileRoutes } from './project-file-pages.js';
import type { MediaProvider } from './media-provider.js';
import { LocalMediaStore, MediaStoreUnavailable } from './media-store.js';
import type { Database } from './db.js';
import { createProject, featuredProjects, getProject, listProjects } from './projects.js';
import { productionRoutes } from './production-pages.js';
import { timelineRoutes } from './timeline-pages.js';
import { mayWrite, teamRoutes } from './team.js';
import { loginView, newProjectView, problemView, projectsView, projectView } from './views.js';
import { writingRoutes } from './writing-pages.js';
import { preparation, recentTasks, releaseView, studioContext, studioFrame, studioTasks } from './studio.js';
import { activityView, assetsView, templatesView } from './gallery.js';
import { creationSettings } from './creation.js';
import { WritingError } from './writing.js';

function sessionToken(request: Request) {
  return request.get('cookie')?.match(/(?:^|;\s*)story_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
}

function problem(request: Request, response: Response, status: number, message: string) {
  return request.path.startsWith('/api/')
    ? response.status(status).json({ error: message, requestId: response.locals.requestId })
    : response.type('html').status(status).send(problemView(message, response.locals.identity));
}

function pageNumber(value: unknown) {
  return typeof value === 'string' && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : 1;
}

export function createApp(db: Database, origin: URL, textModel?: Model, mediaStore = new LocalMediaStore(), mediaProvider?: MediaProvider) {
  const app = express();
  const cookie = { httpOnly: true, sameSite: 'lax' as const, secure: origin.protocol === 'https:', path: '/' };
  app.disable('x-powered-by');
  app.use((request, response, next) => {
    response.locals.requestId = randomUUID();
    response.set({
      'X-Request-ID': response.locals.requestId,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self'; media-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    });
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && request.get('origin') !== origin.origin) {
      return problem(request, response, 403, '请求来源无效');
    }
    next();
  });
  const frontend = new URL('../../frontend/', import.meta.url);
  app.get('/story.css', (_request, response) => response.sendFile(fileURLToPath(new URL('public/story.css', frontend))));
  app.get('/studio-login.webp', (_request, response) => response.sendFile(fileURLToPath(new URL('public/studio-login.webp', frontend))));
  app.get('/composer.js', (_request, response) => response.sendFile(fileURLToPath(new URL('dist/composer.js', frontend))));
  app.get('/chat.js', (_request, response) => response.sendFile(fileURLToPath(new URL('dist/chat.js', frontend))));
  app.get('/upload.js', (_request, response) => response.sendFile(fileURLToPath(new URL('dist/upload.js', frontend))));
  app.get('/timeline.js', (_request, response) => response.sendFile(fileURLToPath(new URL('dist/timeline-client.js', frontend))));
  app.get('/studio.js', (_request, response) => response.sendFile(fileURLToPath(new URL('dist/studio.js', frontend))));
  app.get('/theme.js', (_request, response) => response.sendFile(fileURLToPath(new URL('dist/theme.js', frontend))));
  app.get('/app-ui.js', (_request, response) => response.sendFile(fileURLToPath(new URL('dist/app-ui.js', frontend))));
  app.get('/shot-preview.js', (_request, response) => response.sendFile(fileURLToPath(new URL('dist/shot-preview.js', frontend))));
  app.get('/health', async (_request, response) => {
    try {
      await db.query('SELECT 1 FROM story_projects LIMIT 1');
      response.json({ status: 'ok' });
    } catch {
      response.status(503).json({ status: 'unavailable' });
    }
  });
  const smallForm = express.urlencoded({ limit: '8kb', extended: false, parameterLimit: 12 });
  const smallJson = express.json({ limit: '8kb' });
  const bookForm = express.urlencoded({ limit: '2500kb', extended: false, parameterLimit: 270 });
  const bookJson = express.json({ limit: '1600kb' });
  const largeBody = /^\/(?:api\/)?(?:books(?:\/|$)|projects\/(?:compose|import-script|[^/]+\/(?:writing|production))\/?(?:\/|$))/i;
  app.use((request, response, next) => {
    if (largeBody.test(request.path)) return next();
    return smallForm(request, response, (error) => error ? next(error) : smallJson(request, response, next));
  });
  app.get('/login', (_request, response) => response.send(loginView()));
  app.post('/login', rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    handler: (_request, response) => response.status(429).send(loginView('尝试过于频繁，请稍后再试')),
  }), async (request, response) => {
    const { email, password } = request.body ?? {};
    if (typeof email !== 'string' || email.length > 254 || typeof password !== 'string' || password.length > 256 || !password) {
      return response.status(400).send(loginView('请输入有效的邮箱和密码'));
    }
    const token = await startSession(db, email, password);
    if (!token) return response.status(401).send(loginView('邮箱或密码不正确'));
    await endSession(db, sessionToken(request));
    response.cookie('story_session', token, { ...cookie, maxAge: SESSION_MS }).redirect(303, '/');
  });
  app.use(async (request, response, next) => {
    const token = sessionToken(request);
    const identity = await sessionIdentity(db, token);
    if (!identity) {
      return request.path.startsWith('/api/')
        ? problem(request, response, 401, '请登录')
        : response.redirect(303, '/login');
    }
    response.locals.identity = identity;
    response.locals.sessionToken = token;
    if (!mayWrite(identity.role, request.method, request.path)) return problem(request, response, 403, '当前角色无权执行此操作');
    next();
  });
  app.post('/logout', async (request, response) => {
    await endSession(db, sessionToken(request));
    response.clearCookie('story_session', cookie).redirect(303, '/login');
  });
  app.use((request, response, next) => {
    if (!largeBody.test(request.path)) return next();
    return bookForm(request, response, (error) => error ? next(error) : bookJson(request, response, next));
  });
  app.get('/api/projects/:projectId/studio/tasks', async (request, response) => {
    const { projectId } = request.params;
    const { workspace_id: workspace }: Identity = response.locals.identity;
    if (!await getProject(db, workspace, projectId)) return problem(request, response, 404, '项目不存在');
    return response.send(studioTasks(`/projects/${encodeURIComponent(projectId)}`, await recentTasks(db, workspace, projectId)));
  });
  app.use(async (request, response, next) => {
    const page = /^\/projects\/([^/]+)(?:\/(?:writing|media|release|production(?:\/episodes(?:\/[^/]+(?:\/timeline)?)?)?))?\/?$/i.exec(request.path);
    if (!page || !['GET', 'HEAD'].includes(request.method) || /^(new|import-script)$/i.test(page[1])) return next();
    const identity: Identity = response.locals.identity;
    const project = await getProject(db, identity.workspace_id, decodeURIComponent(page[1]));
    if (!project) return next();
    response.locals.studio = await studioContext(db, identity, project);
    response.locals.studioModel = Boolean(textModel);
    next();
  });
  app.use(bookRoutes(db));
  app.use(writingRoutes(db, textModel));
  app.use(projectFileRoutes(db, mediaStore));
  app.use(productionRoutes(db, mediaStore, mediaProvider));
  app.use(timelineRoutes(db, mediaStore));
  app.use(mediaRoutes(db, mediaStore, mediaProvider));
  app.use(teamRoutes(db, (response, workspace) => selectWorkspace(db, response.locals.sessionToken, workspace)));
  app.get('/templates', (_request, response) => response.send(templatesView(response.locals.identity)));
  app.get('/assets', async (_request, response) => response.send(await assetsView(db, response.locals.identity)));
  app.get('/api/workspace/activity', async (_request, response) => response.type('html').send(await activityView(db, response.locals.identity)));
  app.get(['/', '/api/projects'], async (request, response) => {
    const actor: Identity = response.locals.identity;
    const page = pageNumber(request.query.page);
    const { items, hasNext } = await listProjects(db, actor.workspace_id, page);
    if (request.path !== '/') return response.json({ items, page, hasNext });
    const featured = await featuredProjects(db, actor.workspace_id);
    const view = request.query.view === 'featured' ? 'featured' : undefined;
    const mode = request.query.mode === 'ai' ? 'ai' : 'import';
    return response.send(projectsView(actor, items, page, hasNext, featured, view, mode));
  });
  app.get('/projects/new', (_request, response) => response.send(newProjectView(response.locals.identity)));
  app.get('/projects/:id/release', async (request, response) => {
    if (!response.locals.studio) return problem(request, response, 404, '项目不存在');
    return response.send(await releaseView(db, response));
  });
  app.get(['/projects/:id', '/api/projects/:id'], async (request, response) => {
    const actor: Identity = response.locals.identity;
    const id = request.params.id;
    const project = typeof id === 'string' ? await getProject(db, actor.workspace_id, id) : undefined;
    if (!project) return problem(request, response, 404, '项目不存在');
    const source = project.source_kind === 'book_adaptation' ? await adaptationSource(db, actor.workspace_id, project.id) : null;
    const panel = project.source_kind === 'book_adaptation' && !source
      ? '<section><h2>改编来源</h2><p>历史项目未记录章节快照。</p></section>' : sourcePanel(source);
    return request.path.startsWith('/api/') ? response.json({ ...project, source })
      : response.send(studioFrame(response, project.name, projectView(project, preparation(response) + panel, actor.role === 'owner'), 'overview'));
  });
  app.post('/projects/:id/featured', async (request, response) => {
    const actor: Identity = response.locals.identity;
    if (actor.role !== 'owner') throw new WritingError(403, '需要管理员权限');
    if (!['on', 'off'].includes(request.body?.featured)) throw new WritingError(400, '精选设置无效');
    const changed = await db.query('UPDATE story_projects SET featured = $3 WHERE workspace_id = $1 AND id = $2', [actor.workspace_id, request.params.id, request.body.featured === 'on']);
    if (!changed.rowCount) throw new WritingError(404, '项目不存在');
    return response.redirect(303, `/projects/${encodeURIComponent(request.params.id)}`);
  });
  app.post(['/projects', '/api/projects', '/projects/compose'], async (request, response) => {
    const actor: Identity = response.locals.identity;
    const api = request.path === '/api/projects';
    const compose = /^\/projects\/compose\/?$/i.test(request.path);
    const input = request.body?.idea;
    if (compose && (typeof input !== 'string' || input.length > 8000)) return problem(request, response, 400, '故事构想最多 8000 个字符');
    const idea = compose && typeof input === 'string' ? input.trim() : undefined;
    const name = typeof request.body?.name === 'string' ? request.body.name.trim() : '';
    if (!name || name.length > 120 || /[\u0000-\u001f\u007f]/.test(name)) {
      const message = '项目名称须为 1 至 120 个字符且不包含控制字符';
      return api ? problem(request, response, 400, message) : response.status(400).send(newProjectView(actor, message));
    }
    const project = await createProject(db, actor, name, response.locals.requestId, idea, compose ? creationSettings(request.body) : undefined);
    const id = encodeURIComponent(project.id);
    return api ? response.location(`/api/projects/${id}`).status(201).json(project) : response.redirect(303, `/projects/${id}${idea ? '/writing?kind=bible' : ''}`);
  });
  app.use((request, response) => problem(request, response, 404, '页面不存在'));
  const handleError: ErrorRequestHandler = (error, request, response, next) => {
    if (response.headersSent) return next(error);
    if (error instanceof WritingError) return problem(request, response, error.status, error.message);
    if (error instanceof MediaStoreUnavailable) return problem(request, response, 503, '媒体存储暂不可用，请稍后重试');
    if (error?.code === 'ENOENT' && error?.status === 404) return problem(request, response, 404, '媒体文件不存在');
    const status = error?.status;
    if (status === 400 || status === 413 || status === 415) return problem(request, response, status, '请求内容无效');
    console.error('Story request failed', { requestId: response.locals.requestId, code: error?.code });
    return problem(request, response, 500, '请求失败，请稍后重试');
  };
  app.use(handleError);
  return app;
}
