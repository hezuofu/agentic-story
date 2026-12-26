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
import { createBoard, createEpisode, adoptBoard } from '../backend/src/production.js';
import { decideDraft, saveDraft } from '../backend/src/writing.js';
import { createQuote, confirmQuote } from '../backend/src/quotes.js';

const script = '第一场 旧楼道\n林歌推开家门，看见桌上那封信。\n\n镜头跟随她穿过走廊。\n\n第二场 天台\n两人在夜色里对视，谁也没有开口。\n\n远处传来钟声。';
const origin = new URL('http://127.0.0.1:4100/');
const req = 'business-catalog-test';
let db: Database;
let actor: Identity;
let server: Server;
let base = '';
let cookie = '';
let project = '';

const send = (path: string, method = 'GET', body?: unknown, withAuth = true) =>
  fetch(`${base}${path}`, {
    method, redirect: 'manual',
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(withAuth ? { Cookie: cookie } : {}),
      Origin: origin.origin,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeAll(async () => {
  db = await embeddedDatabase('memory://');
  await migrate(db);
  await createModelProfile(db, { key: 'test-image', displayName: '测试图像模型', modality: 'image', providerModelId: 'test-image-1', isDefault: true }).catch(() => undefined); /* 注册表登记测试图像模型 */
  await migrate(db); // 015 迁移幂等
  await provisionAccount(db, 'catalog@example.test', 'test-fixture-password');
  const token = await startSession(db, 'catalog@example.test', 'test-fixture-password');
  actor = (await sessionIdentity(db, token!))!;
  cookie = `story_session=${token}`;
  server = createApp(db, origin).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  project = (await createProject(db, actor, `目录测试 ${randomUUID().slice(0, 8)}`, req)).id;
}, 120_000);

afterAll(async () => {
  if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await db?.end();
});

describe('业务示例数据落库', () => {
  it('未登录访问目录返回 401，首次读取按工作区幂等播种真实记录', async () => {
    expect((await send('/api/catalog', 'GET', undefined, false)).status).toBe(401);
    const first = await send(`/api/catalog?project=${project}`);
    expect(first.status).toBe(200);
    const data = await first.json();
    expect(data.skillCategories).toHaveLength(7);
    expect(data.skills).toHaveLength(10);
    expect(data.showWorks).toHaveLength(18);
    expect(data.packages.length).toBeGreaterThanOrEqual(19);
    expect(data.orders).toHaveLength(0);
    expect(data.ledger).toHaveLength(1);
    expect(data.ledger[0]).toMatchObject({ delta: 2480, balance: 2480 });
    const second = await send(`/api/catalog?project=${project}`);
    expect((await second.json()).skills).toHaveLength(10);
    const { rows } = await db.query('SELECT count(*)::int AS total FROM story_skills WHERE workspace_id = $1', [actor.workspace_id]);
    expect(rows[0].total).toBe(10);
  });

  it('技能收藏写库并可切换', async () => {
    expect((await send('/api/catalog/skills/s-hook/favorite', 'POST', {}, false)).status).toBe(401);
    const on = await send('/api/catalog/skills/s-hook/favorite', 'POST', {});
    expect(on.status).toBe(200);
    expect((await on.json()).favorite).toBe(true);
    expect((await (await send('/api/catalog')).json()).skills.find((s: any) => s.id === 's-hook').favorite).toBe(true);
    const off = await send('/api/catalog/skills/s-hook/favorite', 'POST', {});
    expect((await off.json()).favorite).toBe(false);
    expect((await send('/api/catalog/skills/missing/favorite', 'POST', {})).status).toBe(404);
  });

  it('作品投稿写入投稿表，发布时在展示作品表创建真实记录', async () => {
    const bad = await send('/api/catalog/submissions', 'POST', { workTitle: '  ' });
    expect(bad.status).toBe(400);
    const created = await send('/api/catalog/submissions', 'POST', {
      workTitle: '修仙界投诉客服中心 · 预告', episode: '第 1 集',
      synopsis: '天庭客服中心接到一桩投诉。', scriptDescription: '三段式流水线', publish: true, projectId: project,
    });
    expect(created.status).toBe(201);
    const body = await created.json();
    expect(body.submission.status).toBe('approved');
    expect(body.work.tab).toBe('Short Drama');
    expect(body.work).toMatchObject({ submission_id: body.submission.id, source_project_id: project });
    expect((await send('/api/catalog/submissions', 'POST', { workTitle: 'Unknown project', projectId: 'unknown-project' })).status).toBe(404);
    expect((await send('/api/catalog/submissions', 'POST', { workTitle: 'Unknown master', projectId: project, episodeId: 'episode-1', exportId: 'missing' })).status).toBe(404);
    const catalog = await (await send('/api/catalog')).json();
    expect(catalog.submissions).toHaveLength(1);
    expect(catalog.showWorks).toHaveLength(19);
    expect(catalog.showWorks.some((w: any) => w.title === '修仙界投诉客服中心 · 预告')).toBe(true);
  });

  it('项目模板播种到数据库，Remix 递增真实使用计数', async () => {
    const first = await send(`/api/projects/${project}/workflow/templates`);
    expect(first.status).toBe(200);
    const items = (await first.json()).items;
    expect(items).toHaveLength(4);
    const remixed = await send(`/api/projects/${project}/workflow/templates/${items[0].id}/remix`, 'POST', {});
    expect(remixed.status).toBe(200);
    const after = (await (await send(`/api/projects/${project}/workflow/templates`)).json()).items;
    expect(after.find((t: any) => t.id === items[0].id).remix_count).toBe(items[0].remix_count + 1);
  });

  it('报价确认扣费时同步写入真实积分流水，幂等重放不重复记账', async () => {
    await saveDraft(db, actor, project, 'script', script, req);
    const { rows: [draft] } = await db.query<{ id: string }>(
      `SELECT id FROM story_revisions WHERE workspace_id = $1 AND project_id = $2 AND kind = 'script' AND state = 'draft'
        ORDER BY created_at DESC, id LIMIT 1`, [actor.workspace_id, project]);
    await decideDraft(db, actor, project, 'script', draft.id, '', true, req);
    const episode = await createEpisode(db, actor, project, '第一集', req);
    const board = await createBoard(db, actor, project, episode, { seconds: 5 }, req);
    await adoptBoard(db, actor, project, episode, board, '', req);
    const quote = await createQuote(db, actor, project,
      { episode, board, shots: [0], kinds: ['image'], unitCredits: 16 }, req);
    const confirmed = await confirmQuote(db, actor, project, quote.id, 'catalog-idem-1', req);
    expect(confirmed.created).toBe(true);
    expect(confirmed.credits).toBe(2464);
    const catalog = await (await send('/api/catalog')).json();
    expect(catalog.ledger).toHaveLength(2);
    expect(catalog.ledger[0]).toMatchObject({ delta: -16, balance: 2464 });
    const replay = await confirmQuote(db, actor, project, quote.id, 'catalog-idem-1', req);
    expect(replay.created).toBe(false);
    expect((await (await send('/api/catalog')).json()).ledger).toHaveLength(2);
  });

  it('积分包购买写入真实订单与流水并对齐余额，订阅方案走订阅接口', async () => {
    const bad = await send('/api/catalog/credits/purchase', 'POST', { packageId: 'general-daily' }, false);
    expect(bad.status).toBe(401);
    const missing = await send('/api/catalog/credits/purchase', 'POST', { packageId: 'no-such-pack' });
    expect(missing.status).toBe(404);
    const wrongKind = await send('/api/catalog/credits/purchase', 'POST', { packageId: 'sub-pro' });
    expect(wrongKind.status).toBe(400);
    const before = (await (await send('/api/catalog')).json()).ledger.length;
    const bought = await send('/api/catalog/credits/purchase', 'POST', { packageId: 'general-daily' });
    expect(bought.status).toBe(201);
    const body = await bought.json();
    expect(body.granted).toBe(1500);
    expect(body.balance).toBe(2464 + 1500);
    const catalog = await (await send('/api/catalog')).json();
    expect(catalog.ledger.length).toBe(before + 1);
    expect(catalog.ledger[0]).toMatchObject({ delta: 1500, balance: 3964 });
    expect(catalog.orders.find((o: any) => o.title.includes('Daily Creation'))).toMatchObject({ price_minor: 5000, payment_mode: 'simulation' });
    expect((await send('/api/catalog/credits/purchase', 'POST', { packageId: 'flash-light' })).status).toBe(400);
    const sub = await send('/api/catalog/subscriptions', 'POST', { packageId: 'sub-pro' });
    expect(sub.status).toBe(201);
    const subBody = await sub.json();
    expect(subBody.granted).toBe(8000);
    expect(subBody.balance).toBe(3964 + 8000);
    const packAsSub = await send('/api/catalog/subscriptions', 'POST', { packageId: 'general-daily' });
    expect(packAsSub.status).toBe(400);
  });

  it('用户提交技能进入待审核态，重名返回 409', async () => {
    const bad = await send('/api/catalog/skills', 'POST', { name: '  ' });
    expect(bad.status).toBe(400);
    const created = await send('/api/catalog/skills', 'POST', {
      name: '分镜节奏大师', category: 'Filmmaking', description: '按叙事节拍控制镜头时长。', tag: '自定义',
    });
    expect(created.status).toBe(201);
    const skill = (await created.json()).skill;
    expect(skill.status).toBe('pending');
    const dup = await send('/api/catalog/skills', 'POST', { name: '分镜节奏大师', category: 'Filmmaking' });
    expect(dup.status).toBe(409);
    const badCat = await send('/api/catalog/skills', 'POST', { name: '另一技能', category: '不存在的分类' });
    expect(badCat.status).toBe(400);
    const catalog = await (await send('/api/catalog')).json();
    expect(catalog.skills.find((s: any) => s.id === skill.id).status).toBe('pending');
    const reviews = await (await send('/api/catalog/skill-reviews')).json();
    const review = reviews.items.find((row: any) => row.skill_id === skill.id);
    expect(review).toMatchObject({ skill_version: 1, state: 'pending' });
    expect((await send(`/api/catalog/skill-reviews/${review.id}/decision`, 'POST', { decision: 'approved' })).status).toBe(200);
    const updated = await (await send('/api/catalog')).json();
    expect(updated.skills.find((s: any) => s.id === skill.id).status).toBe('approved');
  });

  it('修改邮箱校验当前密码与唯一性', async () => {
    await provisionAccount(db, 'catalog-third@example.test', 'test-fixture-password');
    const wrong = await send('/api/account/email', 'POST', { currentPassword: 'wrong-password-123', email: 'new@example.test' });
    expect(wrong.status).toBe(400);
    const ok = await send('/api/account/email', 'POST', { currentPassword: 'test-fixture-password', email: 'catalog-new@example.test' });
    expect(ok.status).toBe(200);
    expect((await ok.json()).email).toBe('catalog-new@example.test');
    const dup = await send('/api/account/email', 'POST', {
      currentPassword: 'test-fixture-password', email: 'catalog-third@example.test',
    });
    expect(dup.status).toBe(400);
    const missing = await send('/api/account/email', 'POST', { currentPassword: 'test-fixture-password' });
    expect(missing.status).toBe(400);
  });

  it('跨工作区目录相互隔离，收藏与投稿互不影响', async () => {
    await provisionAccount(db, 'catalog-other@example.test', 'test-fixture-password');
    const otherToken = await startSession(db, 'catalog-other@example.test', 'test-fixture-password');
    const other = await fetch(`${base}/api/catalog`, { headers: { Cookie: `story_session=${otherToken}` } });
    expect(other.status).toBe(200);
    const data = await other.json();
    expect(data.skills).toHaveLength(10);
    expect(data.skills.find((s: any) => s.id === 's-hook').favorite).toBe(false);
    expect(data.submissions).toHaveLength(0);
    expect(data.showWorks).toHaveLength(18);
  });
});
