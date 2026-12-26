import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { provisionAccount, sessionIdentity, startSession, type Identity } from '../backend/src/accounts.js';
import { createApp } from '../backend/src/app.js';
import { embeddedDatabase, migrate, type Database } from '../backend/src/db.js';
import { createProject } from '../backend/src/projects.js';
import { adoptBoard, createBoard, createEntity, createEpisode } from '../backend/src/production.js';
import { decideDraft, saveDraft } from '../backend/src/writing.js';
import { adoptCanvasNode, bindToCanvas, createCanvas, deleteCanvas, getCanvas, listCanvases, renameCanvas, saveCanvas } from '../backend/src/canvas.js';

const script = '第一场 旧楼道\n林歌推开家门，看见桌上那封信。\n\n镜头跟随她穿过走廊。\n\n第二场 天台\n两人在夜色里对视，谁也没有开口。\n\n远处传来钟声。';

const origin = new URL('http://127.0.0.1:4100/');
const req = 'canvas-persistence-test';
let db: Database;
let actor: Identity;
let server: Server;
let base = '';
let cookie = '';
let project = '';

const nodes = [
  { id: 'n1', x: 44, y: 62, w: 236, kind: 'text', label: 'Script / Text', title: '主题剧本', dot: 'green', body: '城市清晨与一封信。' },
  { id: 'n2', x: 330, y: 30, w: 212, kind: 'image', label: 'Character Four Views', title: '林歌 · 四视图', dot: 'purple', img: 'asset-07' },
  { id: 'n3', x: 592, y: 44, w: 236, kind: 'video', label: 'Reference to generate video', title: '开场跟拍', dot: 'blue', img: 'show-05', dur: '0:08' },
];
const edges: Array<[string, string]> = [['n1', 'n2'], ['n2', 'n3']];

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
  await migrate(db); // 迁移幂等
  await provisionAccount(db, 'canvas@example.test', 'test-fixture-password');
  const token = await startSession(db, 'canvas@example.test', 'test-fixture-password');
  actor = (await sessionIdentity(db, token!))!;
  cookie = `story_session=${token}`;
  server = createApp(db, origin).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  project = (await createProject(db, actor, `画布持久化 ${randomUUID().slice(0, 8)}`, req)).id;
}, 120_000);

afterAll(async () => {
  if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await db?.end();
});

describe('画布 DAG 服务端持久化', () => {
  it('首次保存创建主画布，revision 递增且读回一致', async () => {
    expect(await getCanvas(db, actor, project)).toBeNull();
    const created = await saveCanvas(db, actor, project, { expectedRevision: 0, nodes, edges }, req);
    expect(created.id).toBe('main');
    expect(created.revision).toBe(1);
    expect(created.nodes).toHaveLength(3);
    expect(created.edges).toEqual(edges);
    const updated = await saveCanvas(db, actor, project, { expectedRevision: 1, nodes, edges: [...edges, ['n1', 'n3']] }, req);
    expect(updated.revision).toBe(2);
    expect(updated.edges).toHaveLength(3);
    expect((await getCanvas(db, actor, project))?.revision).toBe(2);
  });

  it('过期 revision 返回 409 且不产生部分写入', async () => {
    await expect(saveCanvas(db, actor, project, {
      expectedRevision: 1, nodes: [nodes[0]], edges: [],
    }, req)).rejects.toMatchObject({ status: 409, revision: 2 });
    expect((await getCanvas(db, actor, project))?.nodes).toHaveLength(3);
  });

  it('拒绝环路、自环与悬空连线，维持有向无环图', async () => {
    const cycle: Array<[string, string]> = [['n1', 'n2'], ['n2', 'n3'], ['n3', 'n1']];
    await expect(saveCanvas(db, actor, project, { expectedRevision: 2, nodes, edges: cycle }, req))
      .rejects.toMatchObject({ status: 400 });
    await expect(saveCanvas(db, actor, project, { expectedRevision: 2, nodes, edges: [['n1', 'n1']] }, req))
      .rejects.toMatchObject({ status: 400 });
    await expect(saveCanvas(db, actor, project, { expectedRevision: 2, nodes, edges: [['n1', 'ghost']] }, req))
      .rejects.toMatchObject({ status: 400 });
    expect((await getCanvas(db, actor, project))?.revision).toBe(2);
  });

  it('支持多画布新建、重命名、切换与删除，且至少保留一个', async () => {
    const second = await createCanvas(db, actor, project, '分镜探索', req);
    expect(second.revision).toBe(0);
    expect(second.nodes).toEqual([]);
    expect((await listCanvases(db, actor, project)).map((c) => c.id)).toEqual(expect.arrayContaining(['main', second.id]));
    await saveCanvas(db, actor, project, { id: second.id, expectedRevision: 0, nodes: [nodes[1]], edges: [] }, req);
    expect((await getCanvas(db, actor, project, second.id))?.nodes).toHaveLength(1);
    expect((await renameCanvas(db, actor, project, second.id, '角色探索', req)).name).toBe('角色探索');
    /* 公开状态独立更新：只传 isPublic 不改名称 */
    const toggled = await renameCanvas(db, actor, project, second.id, '', req, true);
    expect(toggled.is_public).toBe(true);
    expect(toggled.name).toBe('角色探索');
    expect((await listCanvases(db, actor, project)).find((c) => c.id === second.id)?.is_public).toBe(true);
    await expect(deleteCanvas(db, actor, project, 'main', req)).resolves.toEqual({ deleted: 'main' });
    await expect(getCanvas(db, actor, project, 'main')).resolves.toBeNull();
    const { rows: [archive] } = await db.query(`SELECT count(*)::int AS revisions FROM story_canvas_revisions
      WHERE workspace_id = $1 AND project_id = $2 AND canvas_id = 'main'`, [actor.workspace_id, project]);
    expect(archive.revisions).toBeGreaterThan(0);
    await expect(deleteCanvas(db, actor, project, second.id, req)).rejects.toMatchObject({ status: 400 });
  });
});

describe('画布 HTTP 端点', () => {
  const root = () => `/api/projects/${project}/workflow`;
  const activeCanvas = async (): Promise<string> => {
    const response = await send(`${root()}/canvases`);
    const body = await response.json();
    expect(response.status).toBe(200);
    return String(body.items[0].id);
  };

  it('未登录访问画布返回 401，登录后读取与写入按 revision 判定', async () => {
    expect((await send(`${root()}/canvases`, 'GET', undefined, false)).status).toBe(401);
    const id = await activeCanvas();
    expect((await send(`${root()}/canvas/${id}`)).status).toBe(200);
    const current = await (await send(`${root()}/canvas/${id}`)).json();
    const stale = await send(`${root()}/canvas/${id}`, 'PUT', { expectedRevision: current.revision - 1, nodes, edges: [] });
    expect(stale.status).toBe(409);
    expect((await stale.json()).revision).toBe(current.revision);
    const saved = await send(`${root()}/canvas/${id}`, 'PUT', { expectedRevision: current.revision, nodes, edges });
    expect(saved.status).toBe(200);
    expect((await saved.json()).revision).toBe(current.revision + 1);
  });

  it('接受超过 8KB 的画布节点负载并完成持久化', async () => {
    const id = await activeCanvas();
    const current = await (await send(`${root()}/canvas/${id}`)).json();
    const largeNodes = nodes.map((n, i) => ({ ...n, body: `场景说明 ${i}：` + '长镜头描述与资产引用。'.repeat(400) }));
    expect(JSON.stringify(largeNodes).length).toBeGreaterThan(8 * 1024);
    const saved = await send(`${root()}/canvas/${id}`, 'PUT', { expectedRevision: current.revision, nodes: largeNodes, edges });
    expect(saved.status).toBe(200);
    expect((await saved.json()).nodes[0].body.length).toBeLessThanOrEqual(4000);
  });

  it('多画布 CRUD 端点与至少保留一个画布的约束', async () => {
    const before = await activeCanvas();
    const created = await send(`${root()}/canvases`, 'POST', { name: 'HTTP 画布' });
    expect(created.status).toBe(201);
    const id = (await created.json()).id as string;
    expect((await send(`${root()}/canvas/${id}`, 'PATCH', { name: 'HTTP 重命名' })).status).toBe(200);
    const visibility = await send(`${root()}/canvas/${id}`, 'PATCH', { isPublic: true });
    expect(visibility.status).toBe(200);
    expect((await visibility.json()).is_public).toBe(true);
    expect((await send(`${root()}/canvas/${id}`, 'PATCH', {})).status).toBe(400);
    expect((await send(`${root()}/canvases`)).status).toBe(200);
    expect((await send(`${root()}/canvas/${before}`, 'DELETE')).status).toBe(200);
    expect((await send(`${root()}/canvas/${id}`, 'DELETE')).status).toBe(400);
  });

  it('跨工作区访问项目画布返回 404', async () => {
    await provisionAccount(db, 'canvas-other@example.test', 'test-fixture-password');
    const token = await startSession(db, 'canvas-other@example.test', 'test-fixture-password');
    const id = await activeCanvas();
    const response = await send(`${root()}/canvas/${id}`, 'GET', undefined, false);
    expect(response.status).toBe(401);
    const withOther = await fetch(`${base}${root()}/canvas/${id}`, { headers: { Cookie: `story_session=${token}` } });
    expect(withOther.status).toBe(404);
  });
});

describe('F13-09 双轨双向回流（服务层）', () => {
  const reqRef = 'canvas-bind-adopt-test';
  let project = '';
  let entityRef = '';
  let shotRef = '';

  beforeAll(async () => {
    project = (await createProject(db, actor, `双向回流 ${randomUUID().slice(0, 8)}`, reqRef)).id;
    await saveDraft(db, actor, project, 'script', script, reqRef);
    const { rows: [draft] } = await db.query<{ id: string }>(
      `SELECT id FROM story_revisions WHERE workspace_id = $1 AND project_id = $2 AND kind = 'script' AND state = 'draft'
        ORDER BY created_at DESC, id LIMIT 1`, [actor.workspace_id, project]);
    await decideDraft(db, actor, project, 'script', draft.id, '', true, reqRef);
    const episode = await createEpisode(db, actor, project, '第一集', reqRef);
    const board = await createBoard(db, actor, project, episode, { seconds: 5 }, reqRef);
    await adoptBoard(db, actor, project, episode, board, '', reqRef);
    const entity = await createEntity(db, actor, project, 'character', '林歌', '主线女主，喜欢旧楼道与信件。', reqRef);
    entityRef = `entity:${entity}`;
    shotRef = `shot:${board}:0`;
  });

  it('引用校验：格式错误、实体不存在、镜头越界均返回 400', async () => {
    await expect(bindToCanvas(db, actor, project, { expectedRevision: 0, source: 'entity:not-a-ref' }, reqRef))
      .rejects.toMatchObject({ status: 400 });
    await expect(bindToCanvas(db, actor, project, { expectedRevision: 0, source: 'entity:missing-entity' }, reqRef))
      .rejects.toMatchObject({ status: 400 });
    await expect(bindToCanvas(db, actor, project, { expectedRevision: 0, source: 'shot:missing-board:0' }, reqRef))
      .rejects.toMatchObject({ status: 400 });
    await expect(adoptCanvasNode(db, actor, project, { expectedRevision: 1, node: 'n1', target: 'episode:1' }, reqRef))
      .rejects.toMatchObject({ status: 400 });
  });

  it('实体发送到画布建立绑定节点，过期 revision 返回 409 且无部分写入', async () => {
    const first = await bindToCanvas(db, actor, project, { expectedRevision: 0, source: entityRef }, reqRef);
    expect(first.revision).toBe(1);
    const bound = first.nodes[first.nodes.length - 1];
    expect(bound.bind).toBe(entityRef);
    expect(bound.title).toBe('林歌');
    expect(bound.status).toBe('已绑定');
    const stale = await expect(bindToCanvas(db, actor, project, { expectedRevision: 0, source: entityRef }, reqRef))
      .rejects.toMatchObject({ status: 409 });
    expect((await getCanvas(db, actor, project))?.nodes).toHaveLength(1);
  });

  it('镜头发送到画布携带分镜描述，saveCanvas 保存时保留 bind/adopt 引用', async () => {
    const second = await createCanvas(db, actor, project, '镜头探索', reqRef);
    const bound = await bindToCanvas(db, actor, project, { canvasId: second.id, expectedRevision: 0, source: shotRef }, reqRef);
    const node = bound.nodes[bound.nodes.length - 1];
    expect(node.bind).toBe(shotRef);
    expect(node.title).toBe('第 1 镜');
    expect(node.body).toContain('林歌推开家门');
    const roundTrip = await saveCanvas(db, actor, project, { id: second.id, expectedRevision: bound.revision, nodes: bound.nodes, edges: bound.edges }, reqRef);
    expect(roundTrip.nodes[0].bind).toBe(shotRef);
  });

  it('画布结果采纳回项目必须绑定实体或镜头，重复采纳与未知节点拒绝', async () => {
    const canvas = await getCanvas(db, actor, project);
    expect(canvas).toBeTruthy();
    const bindNode = canvas!.nodes.find((n) => n.bind === entityRef)!;
    const adopted = await adoptCanvasNode(db, actor, project, {
      canvasId: canvas!.id, expectedRevision: canvas!.revision, node: bindNode.id, target: shotRef,
    }, reqRef);
    const node = adopted.nodes.find((n) => n.id === bindNode.id)!;
    expect(node.adopt).toBe(shotRef);
    expect(node.status).toBe('已采纳');
    await expect(adoptCanvasNode(db, actor, project, {
      canvasId: canvas!.id, expectedRevision: adopted.revision, node: bindNode.id, target: entityRef,
    }, reqRef)).rejects.toMatchObject({ status: 400, message: '该节点已采纳回项目，不能重复采纳' });
    await expect(adoptCanvasNode(db, actor, project, {
      canvasId: canvas!.id, expectedRevision: adopted.revision, node: 'ghost-node', target: entityRef,
    }, reqRef)).rejects.toMatchObject({ status: 400, message: '画布节点不存在' });
    await expect(adoptCanvasNode(db, actor, project, {
      canvasId: canvas!.id, expectedRevision: adopted.revision - 1, node: bindNode.id, target: entityRef,
    }, reqRef)).rejects.toMatchObject({ status: 409 });
    expect((await getCanvas(db, actor, project, canvas!.id))?.nodes.find((n) => n.id === bindNode.id)?.adopt).toBe(shotRef);
  });
});

describe('F13-09 双向回流 HTTP 端点', () => {
  const reqRef2 = 'canvas-bind-adopt-http';
  let project = '';
  let entity = '';

  beforeAll(async () => {
    project = (await createProject(db, actor, `回流 HTTP ${randomUUID().slice(0, 8)}`, reqRef2)).id;
    entity = await createEntity(db, actor, project, 'prop', '黄铜台灯', '老式黄铜台灯。', reqRef2);
  });

  it('bind 与 adopt 端点按引用校验并返回最新画布', async () => {
    const root2 = `/api/projects/${project}/workflow`;
    const bad = await send(`${root2}/canvas/main/bind`, 'POST', { expectedRevision: 0, source: 'entity:ghost' });
    expect(bad.status).toBe(400);
    const bound = await send(`${root2}/canvas/main/bind`, 'POST', { expectedRevision: 0, source: `entity:${entity}` });
    expect(bound.status).toBe(200);
    const canvas = await (await bound.json()) as { revision: number; nodes: Array<{ id: string; bind?: string; adopt?: string }> };
    expect(canvas.revision).toBe(1);
    const node = canvas.nodes[canvas.nodes.length - 1];
    expect(node.bind).toBe(`entity:${entity}`);
    const doubleAdopt = await send(`${root2}/canvas/main/adopt`, 'POST', { expectedRevision: canvas.revision, node: node.id, target: `entity:${entity}` });
    expect(doubleAdopt.status).toBe(200);
    const revAfterAdopt = ((await doubleAdopt.json()) as { revision: number }).revision;
    const repeatAdopt = await send(`${root2}/canvas/main/adopt`, 'POST', { expectedRevision: revAfterAdopt, node: node.id, target: `entity:${entity}` });
    expect(repeatAdopt.status).toBe(400);
    const conflict = await send(`${root2}/canvas/main/bind`, 'POST', { expectedRevision: 0, source: `entity:${entity}` });
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).revision).toBe(revAfterAdopt);
  });
});
