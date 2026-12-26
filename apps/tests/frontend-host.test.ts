import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { provisionAccount, sessionIdentity, startSession, type Identity } from '../backend/src/accounts.js';
import { createApp } from '../backend/src/app.js';
import { embeddedDatabase, migrate, type Database } from '../backend/src/db.js';
import { createModelProfile } from '../backend/src/model-registry.js';
import { createProject } from '../backend/src/projects.js';
import { adoptBoard, createBoard, createEpisode } from '../backend/src/production.js';
import { decideDraft, saveDraft } from '../backend/src/writing.js';

const origin = new URL('http://127.0.0.1:4100/');
const req = 'frontend-host-test';
const script = '第一场 旧楼道\n林歌推开家门，看见桌上那封信。\n\n镜头跟随她穿过走廊。\n\n第二场 天台\n两人在夜色里对视，谁也没有开口。\n\n远处传来钟声。';
let db: Database;
let actor: Identity;
let server: Server;
let base = '';
let cookie = '';
let project = '';
let episode = '';
let board = '';

const get = (path: string, headers: Record<string, string> = {}) =>
  fetch(`${base}${path}`, { headers: { ...headers }, redirect: 'manual' });
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}${path}`, {
    method: 'POST', redirect: 'manual',
    headers: { 'Content-Type': 'application/json', Origin: origin.origin, ...headers },
    body: JSON.stringify(body),
  });
const root = () => `/api/projects/${project}/workflow`;

beforeAll(async () => {
  db = await embeddedDatabase('memory://');
  await migrate(db);
  await createModelProfile(db, { key: 'test-image', displayName: '测试图像模型', modality: 'image', providerModelId: 'test-image-1', isDefault: true }).catch(() => undefined); /* 注册表登记测试图像模型 */
  await provisionAccount(db, 'prototype@example.test', 'test-fixture-password');
  const token = await startSession(db, 'prototype@example.test', 'test-fixture-password');
  actor = (await sessionIdentity(db, token!))!;
  cookie = `story_session=${token}`;
  server = createApp(db, origin).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  project = (await createProject(db, actor, `前端宿主验收 ${randomUUID().slice(0, 8)}`, req)).id;
  await saveDraft(db, actor, project, 'script', script, req);
  const { rows: [draft] } = await db.query<{ id: string }>(
    `SELECT id FROM story_revisions WHERE workspace_id = $1 AND project_id = $2 AND kind = 'script' AND state = 'draft'
      ORDER BY created_at DESC, id LIMIT 1`, [actor.workspace_id, project]);
  await decideDraft(db, actor, project, 'script', draft.id, '', true, req);
  episode = await createEpisode(db, actor, project, '第一集', req);
  board = await createBoard(db, actor, project, episode, { seconds: 5 }, req);
  await adoptBoard(db, actor, project, episode, board, '', req);
}, 120_000);
afterAll(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  await db?.end();
});

describe('正式 TS 前端宿主与真实 API 接入', () => {
  it('未登录访问 / 被重定向到登录，不成为绕过登录的入口', async () => {
    const response = await get('/');
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/login');
  });

  it('登录后 / 返回 SPA 骨架，引用 /app.css 与 /static/main.js，CSP 仅本路径放行内联样式', async () => {
    const page = await get('/', { Cookie: cookie });
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('id="app"');
    expect(html).toContain('<link rel="stylesheet" href="/app.css">');
    expect(html).toContain('<script type="module" src="/static/main.js"></script>');
    expect(html).toContain('action="/logout"');
    const csp = page.headers.get('content-security-policy') || '';
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    // 其它业务文档（登录页）不放宽 inline style
    const login = await get('/login');
    expect(login.headers.get('content-security-policy') || '').not.toContain('unsafe-inline');
    const loginHtml = await login.text();
    expect(loginHtml).toContain('href="/app.css"');
    expect(loginHtml).toContain('src="/assets/studio-login.webp"');
    expect((await get('/app.css')).status).toBe(200);
    expect((await get('/assets/studio-login.webp')).status).toBe(200);
    expect((await get('/static/main.js')).status).toBe(303);
    expect((await get('/assets/asset-01.webp')).status).toBe(303);
  });

  it('tsc -p frontend 产物、样式与真实素材均可同源访问', async () => {
    const css = await get('/app.css', { Cookie: cookie });
    expect(css.status).toBe(200);
    expect(css.headers.get('content-type')).toContain('text/css');
    const asset = await get('/assets/asset-01.webp', { Cookie: cookie });
    expect(asset.status).toBe(200);
    expect(asset.headers.get('content-type')).toBe('image/webp');
    const entry = await get('/static/main.js', { Cookie: cookie });
    expect(entry.status).toBe(200);
    expect(entry.headers.get('content-type')).toContain('javascript');
    const code = await entry.text();
    expect(code).toContain("from './api.js'");
    expect(code).not.toContain('window.API');
    const view = await get('/static/views-workflow.js', { Cookie: cookie });
    expect(view.status).toBe(200);
  });

  it('旧 SSR 页面地址 302 到等价 SPA 路由并保留项目上下文', async () => {
    const cases: Array<[string, string]> = [
      ['/templates', '/#/templates'],
      ['/Templates/', '/#/templates'],
      ['/assets', '/#/assets'],
      ['/books', '/#/books'],
      ['/team', '/#/team'],
      ['/projects/new', '/#/creator/new'],
      [`/projects/${project}`, `/?project=${project}#/studio/outline`],
      [`/projects/${project}/release`, `/?project=${project}#/studio/release`],
      [`/projects/${project}/writing?kind=script`, `/?project=${project}#/studio/outline`],
      [`/projects/${project}/production`, `/?project=${project}#/studio/assets`],
      [`/projects/${project}/production/episodes`, `/?project=${project}#/studio/episodes`],
      [`/projects/${project}/production/episodes/${episode}`, `/?project=${project}#/studio/board/${episode}`],
      [`/projects/${project}/production/episodes/${episode}/timeline`, `/?project=${project}#/studio/timeline/${episode}`],
      [`/projects/${project}/media`, `/?project=${project}#/studio/media`],
      [`/projects/${project}/files`, `/?project=${project}#/studio/files`],
    ];
    for (const [from, to] of cases) {
      const res = await get(from, { Cookie: cookie });
      expect([302, 303], from).toContain(res.status);
      expect(res.headers.get('location'), from).toBe(to);
    }
  });

  it('不再托管原型、旧样式和旧编译产物', async () => {
    for (const path of ['/prototype/index.html', '/workbench', '/story.css', '/app-ui.js', '/static/app-ui.js', '/static/chat.js', '/static/app/main.js']) {
      expect((await get(path, { Cookie: cookie })).status, path).toBe(404);
    }
  });

  it('POST 仍校验 Origin，错误来源返回 403', async () => {
    const wrong = await post(`${root()}/baselines`, {}, { Cookie: cookie, Origin: 'http://evil.example' });
    expect(wrong.status).toBe(403);
  });

  it('/workflow/context 返回前端接入所需的只读项目上下文', async () => {
    const response = await get(`${root()}/context`, { Cookie: cookie });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.episode).toBe(episode);
    expect(body.board).toBe(board);
    expect(body).toHaveProperty('timeline');
    expect(body).toHaveProperty('scriptRevision');
  });

  it('前端 live 模式所需的全部只读端点均可访问', async () => {
    const paths = [
      'readiness', 'continue', 'impacts', 'quotes/batches', 'exports', 'bible', 'prompts',
      'voices', 'templates', 'reviews', 'locks', 'agent', 'mcp', 'history',
      `delivery?episode=${encodeURIComponent(episode)}`,
      `conflict?episode=${encodeURIComponent(episode)}&board=${encodeURIComponent(board)}`,
    ];
    const results = await Promise.all(paths.map((p) => get(`${root()}/${p}`, { Cookie: cookie })));
    expect(results.map((r) => r.status)).toEqual(paths.map(() => 200));
    const readiness = await (await get(`${root()}/readiness`, { Cookie: cookie })).json();
    expect(readiness.checks.length).toBe(6);
    expect(typeof readiness.credits).toBe('number');
    expect(typeof readiness.tasks).toBe('number');
  });

  it('报价确认走真实扣费与幂等批次，重复确认不重复扣费', async () => {
    const body = { episode, board, shots: [0], kinds: ['image'], unitCredits: 16 };
    const preview = await post(`${root()}/quotes/preview`, body, { Cookie: cookie });
    expect(preview.status).toBe(200);
    expect((await preview.json()).totalCredits).toBe(16);
    const quote = await post(`${root()}/quotes`, body, { Cookie: cookie });
    expect(quote.status).toBe(201);
    const quoteId = (await quote.json()).id;
    const key = `frontend|${board}|0|image`;
    const first = await post(`${root()}/quotes/${quoteId}/confirm`, { idempotencyKey: key }, { Cookie: cookie });
    expect(first.status).toBe(201);
    expect((await first.json()).created).toBe(true);
    const again = await post(`${root()}/quotes/${quoteId}/confirm`, { idempotencyKey: key }, { Cookie: cookie });
    const repeat = await again.json();
    expect(repeat.created).toBe(false);
    expect(repeat.jobsCreated).toBe(0);
  });
});
