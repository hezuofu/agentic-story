import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Model } from '@agentic-box/core';
import express, { type ErrorRequestHandler, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { endSession, selectWorkspace, SESSION_MS, sessionIdentity, startSession, type Identity } from './accounts.js';
import { bookRoutes } from './book-routes.js';
import { adaptationSource, BookError } from './books.js';
import { mediaRoutes } from './media-routes.js';
import { projectFileRoutes } from './project-file-routes.js';
import type { MediaProvider } from './media-provider.js';
import { LocalMediaStore, MediaStoreUnavailable } from './media-store.js';
import type { Database } from './db.js';
import { createProject, getProject, listProjects } from './projects.js';
import { productionRoutes } from './production-routes.js';
import { timelineRoutes } from './timeline-routes.js';
import { mayWrite, teamRoutes } from './team.js';
import { loginView, problemView } from './system-pages.js';
import { writingRoutes } from './writing-routes.js';
import { recentTasks } from './project-tasks.js';
import { workspaceActivity } from './workspace-activity.js';
import { creationSettings } from './creation.js';
import { WritingError } from './writing.js';
import { workflowRoutes } from './workflow-routes.js';
import { appShellRoutes } from './app-shell.js';
import { rememberUiLocale, uiLocale } from './ui-locale.js';

const i18nextScript = join(dirname(createRequire(import.meta.url).resolve('i18next/package.json')), 'i18next.min.js');

function sessionToken(request: Request) {
  return request.get('cookie')?.match(/(?:^|;\s*)story_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
}

function problem(request: Request, response: Response, status: number, message: string) {
  return /^\/api\//i.test(request.path)
    ? response.status(status).json({ error: message, requestId: response.locals.requestId })
    : response.type('html').status(status).send(problemView(status, message, uiLocale(request)));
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
  const publicDir = fileURLToPath(new URL('public/', frontend));
  const publicStatic = express.static(publicDir, { dotfiles: 'deny', index: false, redirect: false });
  app.use((request, response, next) => {
    if (request.path !== '/app.css' && request.path !== '/assets/studio-login.webp') return next();
    return publicStatic(request, response, next);
  });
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
  const canvasWrite = /^\/api\/projects\/[^/]+\/workflow\/canvas(?:es)?(?:\/|$)/i;
  const canvasJson = express.json({ limit: '256kb' });
  app.use((request, response, next) => {
    if (!canvasWrite.test(request.path) || !['PUT', 'POST', 'PATCH'].includes(request.method)) return next();
    return canvasJson(request, response, next);
  });
  app.use((request, response, next) => {
    if (canvasWrite.test(request.path) || largeBody.test(request.path) || /^\/api\/projects\/[^/]+\/files\/?$/i.test(request.path)) return next();
    return smallForm(request, response, (error) => error ? next(error) : smallJson(request, response, next));
  });
  app.get('/login', (request, response) => {
    const locale = request.query.lang;
    if (locale === 'en' || locale === 'zh-CN') {
      rememberUiLocale(response, locale, cookie.secure);
      return response.redirect(303, '/login');
    }
    return response.send(loginView(uiLocale(request)));
  });
  app.post('/login', rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    handler: (request, response) => response.status(429).send(loginView(uiLocale(request), 'rateLimit')),
  }), async (request, response) => {
    const { email, password } = request.body ?? {};
    if (typeof email !== 'string' || email.length > 254 || typeof password !== 'string' || password.length > 256 || !password) {
      return response.status(400).send(loginView(uiLocale(request), 'invalidInput'));
    }
    const token = await startSession(db, email, password);
    if (!token) return response.status(401).send(loginView(uiLocale(request), 'invalidCredentials'));
    await endSession(db, sessionToken(request));
    response.cookie('story_session', token, { ...cookie, maxAge: SESSION_MS }).redirect(303, '/');
  });
  app.use(async (request, response, next) => {
    const token = sessionToken(request);
    const identity = await sessionIdentity(db, token);
    if (!identity) {
      return /^\/api\//i.test(request.path)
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
    if (canvasWrite.test(request.path) || !largeBody.test(request.path)) return next();
    return bookForm(request, response, (error) => error ? next(error) : bookJson(request, response, next));
  });
  app.get('/api/projects/:projectId/studio/tasks', async (request, response) => {
    const { projectId } = request.params;
    const { workspace_id: workspace }: Identity = response.locals.identity;
    if (!await getProject(db, workspace, projectId)) return problem(request, response, 404, '项目不存在');
    return response.json({ tasks: await recentTasks(db, workspace, projectId) });
  });
  app.use(publicStatic);
  app.get('/vendor/i18next.js', (_request, response) => response.sendFile(i18nextScript));
  app.use('/static', express.static(fileURLToPath(new URL('dist/', frontend)), { dotfiles: 'deny', index: false }));
  app.use(appShellRoutes());
  app.use(bookRoutes(db));
  app.use(writingRoutes(db, textModel));
  app.use(projectFileRoutes(db, mediaStore));
  app.use(productionRoutes(db, mediaStore, mediaProvider));
  app.use(timelineRoutes(db, mediaStore));
  app.use(mediaRoutes(db, mediaStore, mediaProvider));
  app.use(teamRoutes(db, (response, workspace) => selectWorkspace(db, response.locals.sessionToken, workspace)));
  app.use(workflowRoutes(db, mediaProvider?.id));
  app.get('/api/workspace/activity', async (_request, response) => response.json({ items: await workspaceActivity(db, response.locals.identity) }));
  app.get('/api/projects', async (request, response) => {
    const actor: Identity = response.locals.identity;
    const page = pageNumber(request.query.page);
    const { items, hasNext } = await listProjects(db, actor.workspace_id, page);
    return response.json({ items, page, hasNext });
  });
  app.get('/api/projects/:id', async (request, response) => {
    const actor: Identity = response.locals.identity;
    const id = request.params.id;
    const project = typeof id === 'string' ? await getProject(db, actor.workspace_id, id) : undefined;
    if (!project) return problem(request, response, 404, '项目不存在');
    const source = project.source_kind === 'book_adaptation' ? await adaptationSource(db, actor.workspace_id, project.id) : null;
    return response.json({ ...project, source });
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
    const api = /^\/api\/projects\/?$/i.test(request.path);
    const compose = /^\/projects\/compose\/?$/i.test(request.path);
    const input = request.body?.idea;
    if (compose && (typeof input !== 'string' || input.length > 8000)) return problem(request, response, 400, '故事构想最多 8000 个字符');
    const idea = compose && typeof input === 'string' ? input.trim() : undefined;
    const name = typeof request.body?.name === 'string' ? request.body.name.trim() : '';
    if (!name || name.length > 120 || /[\u0000-\u001f\u007f]/.test(name)) {
      const message = '项目名称须为 1 至 120 个字符且不包含控制字符';
      return problem(request, response, 400, message);
    }
    const project = await createProject(db, actor, name, response.locals.requestId, idea, compose ? creationSettings(request.body) : undefined);
    const id = encodeURIComponent(project.id);
    return api ? response.location(`/api/projects/${id}`).status(201).json(project) : response.redirect(303, `/projects/${id}${idea ? '/writing?kind=bible' : ''}`);
  });
  app.use((request, response) => problem(request, response, 404, '页面不存在'));
  const handleError: ErrorRequestHandler = (error, request, response, next) => {
    if (response.headersSent) return next(error);
    if (error instanceof WritingError || error instanceof BookError) return problem(request, response, error.status, error.message);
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
