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

/* 项目设置 PATCH 端点：视觉风格 / 画幅 / 分集数量（供 #/studio/prompt 风格表单保存） */

const origin = new URL('http://127.0.0.1:4100/');
const req = 'project-settings-test';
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
  /* 通过管理函数登记测试模型（表即真值，无部署参数） */
  await createModelProfile(db, { key: 'test-image', displayName: '测试图像模型', modality: 'image', providerModelId: 'test-image-1', isDefault: true });
  await createModelProfile(db, { key: 'test-video', displayName: '测试视频模型', modality: 'video', providerModelId: 'test-video-1', isDefault: true });
  await provisionAccount(db, 'settings@example.test', 'test-fixture-password');
  const token = await startSession(db, 'settings@example.test', 'test-fixture-password');
  actor = (await sessionIdentity(db, token!))!;
  cookie = `story_session=${token}`;
  server = createApp(db, origin, undefined, undefined, undefined, actor.id).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  project = (await createProject(db, actor, `设置项目 ${randomUUID().slice(0, 8)}`, req)).id;
}, 120_000);

afterAll(async () => {
  if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await db?.end();
});

describe('PATCH /api/projects/:id 项目设置', () => {
  it('persists style, aspect ratio and episode count without model bindings', async () => {
    const patched = await send(`/api/projects/${project}`, 'PATCH', {
      visualStyle: '国风水墨动态漫', aspectRatio: '16:9', plannedEpisodes: 3,
    });
    expect(patched.status).toBe(200);
    const body = await patched.json();
    expect(body.visual_style).toBe('国风水墨动态漫');
    expect(body.aspect_ratio).toBe('16:9');
    expect(body.planned_episodes).toBe(3);
    expect(body).not.toHaveProperty('image_profile_id');
    expect(body).not.toHaveProperty('video_profile_id');
    const read = await (await send(`/api/projects/${project}`)).json();
    expect(read.visual_style).toBe('国风水墨动态漫');
    expect(read.aspect_ratio).toBe('16:9');
    expect(read).not.toHaveProperty('image_profile_id');
  });

  it('does not accept a model-only update to project settings', async () => {
    expect((await send(`/api/projects/${project}`, 'PATCH', { imageModel: 'mdl-none' })).status).toBe(400);
  });

  it('拒绝非法画幅、非法分集数量与空请求', async () => {
    expect((await send(`/api/projects/${project}`, 'PATCH', { aspectRatio: '4:3' })).status).toBe(400);
    expect((await send(`/api/projects/${project}`, 'PATCH', { plannedEpisodes: 0 })).status).toBe(400);
    expect((await send(`/api/projects/${project}`, 'PATCH', { visualStyle: '   ' })).status).toBe(400);
    expect((await send(`/api/projects/${project}`, 'PATCH', {})).status).toBe(400);
  });

  it('未知项目返回 404，未登录返回 401', async () => {
    expect((await send('/api/projects/p-unknown', 'PATCH', { visualStyle: 'x' })).status).toBe(404);
    expect((await send(`/api/projects/${project}`, 'PATCH', { visualStyle: 'x' }, false)).status).toBe(401);
  });
});

describe('模型注册表管理 API', () => {
  it('shares the registry with other workspace owners without granting write access', async () => {
    await provisionAccount(db, 'other-settings@example.test', 'test-fixture-password');
    const token = await startSession(db, 'other-settings@example.test', 'test-fixture-password');
    const headers = { Cookie: `story_session=${token}`, Origin: origin.origin, 'Content-Type': 'application/json' };
    const registry = await (await fetch(`${base}/api/media/models`, { headers })).json();
    expect(registry).toMatchObject({ canManage: false, defaults: { image: 'test-image-1' } });
    expect((await fetch(`${base}/api/media/models`, { method: 'POST', headers, body: '{}' })).status).toBe(403);
  });
  it('registers a global model and adds a version when provider model ID changes', async () => {
    const created = await send('/api/media/models', 'POST', {
      key: 'Video Test Pro', displayName: '测试视频 Pro', modality: 'video', providerModelId: 'video-pro-v1',
    });
    expect(created.status).toBe(201);
    const profile = await created.json();
    /* 更换供应商模型 ID：追加版本 2，旧版本保留 */
    const updated = await send(`/api/media/models/${profile.id}`, 'PATCH', { providerModelId: 'video-pro-v2' });
    expect(updated.status).toBe(200);
    const body = await updated.json();
    expect(body.provider_model_id).toBe('video-pro-v2');
    expect(body.current_version).toBe(2);
    /* 停用后项目不可再选择 */
    expect((await send(`/api/media/models/${profile.id}`, 'PATCH', { status: 'disabled' })).status).toBe(200);
    await send(`/api/media/models/${profile.id}`, 'PATCH', { status: 'enabled', isDefault: true });
    const registry = await (await send('/api/media/models')).json();
    expect(registry.defaults.video).toBe('video-pro-v2');
  });
    /* 清除项目覆盖后回注册表默认 */

  it('重复标识返回 409，未知模型返回 404，非法模态返回 400', async () => {
    expect((await send('/api/media/models', 'POST', { key: 'test-image', displayName: 'x', modality: 'image', providerModelId: 'm' })).status).toBe(409);
    expect((await send('/api/media/models/mdl-none', 'PATCH', { status: 'disabled' })).status).toBe(404);
    expect((await send('/api/media/models', 'POST', { key: 'bad', displayName: 'x', modality: 'text', providerModelId: 'm' })).status).toBe(400);
    expect((await send('/api/media/models', 'POST', { key: 'empty', displayName: 'x', modality: 'image', providerModelId: '' })).status).toBe(400);
  });
});

describe('POST /api/projects 建项目设置', () => {
  it('接受 style/ratio/episodes 并按设置落库与播种分集', async () => {
    const created = await send('/api/projects', 'POST', { name: `设置建项 ${randomUUID().slice(0, 8)}`, style: 'comic', ratio: '1:1', episodes: 4 });
    expect(created.status).toBe(201);
    const body = await created.json();
    expect(body.aspect_ratio).toBe('1:1');
    expect(body.planned_episodes).toBe(4);
    expect(body.visual_style).toBe('comic');
    expect(body).not.toHaveProperty('image_profile_id');
    expect(body).not.toHaveProperty('video_profile_id');
    const { rows } = await db.query<{ total: number }>(
      'SELECT count(*)::int AS total FROM story_episodes WHERE workspace_id = $1 AND project_id = $2', [actor.workspace_id, body.id]);
    expect(rows[0].total).toBe(4);
  });

  it('拒绝非法风格、画幅与集数', async () => {
    expect((await send('/api/projects', 'POST', { name: 'x', style: 'nope' })).status).toBe(400);
    expect((await send('/api/projects', 'POST', { name: 'x', ratio: '4:3' })).status).toBe(400);
    expect((await send('/api/projects', 'POST', { name: 'x', episodes: 0 })).status).toBe(400);
  });
});
