import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { provisionAccount, sessionIdentity, startSession, type Identity } from '../backend/src/accounts.js';
import { createApp } from '../backend/src/app.js';
import { embeddedDatabase, migrate, type Database } from '../backend/src/db.js';
import { createProject } from '../backend/src/projects.js';
import { getCanvas, saveCanvas } from '../backend/src/canvas.js';
import { listCanvasRuns, runCanvasNodes, selectCanvasTake, topologicalOrder, upstreamOrder } from '../backend/src/canvas-runs.js';
import { createCanvasProposal, decideCanvasProposal, listCanvasProposals, validateProposalSteps } from '../backend/src/canvas-agent.js';

const origin = new URL('http://127.0.0.1:4100/');
const req = 'canvas-runs-test';
let db: Database;
let actor: Identity;
let server: Server;
let base = '';
let cookie = '';
let project = '';

const nodes = [
  { id: 'n1', x: 44, y: 62, w: 236, kind: 'text', label: 'Script / Text', title: '主题剧本', dot: 'green', body: '城市清晨与一封信。' },
  { id: 'n2', x: 330, y: 30, w: 212, kind: 'image', label: 'Character Four Views', title: '林歌 · 四视图', dot: 'purple' },
  { id: 'n3', x: 592, y: 44, w: 236, kind: 'video', label: 'Video Generation', title: '开场跟拍', dot: 'blue' },
  { id: 'n4', x: 98, y: 322, w: 230, kind: 'audio', label: 'Voice clone', title: '旁白', dot: 'orange' },
];
const edges: Array<[string, string]> = [['n1', 'n2'], ['n2', 'n3'], ['n1', 'n4']];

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
  await migrate(db); // 014 迁移幂等
  await provisionAccount(db, 'canvas-runs@example.test', 'test-fixture-password');
  const token = await startSession(db, 'canvas-runs@example.test', 'test-fixture-password');
  actor = (await sessionIdentity(db, token!))!;
  cookie = `story_session=${token}`;
  server = createApp(db, origin).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  project = (await createProject(db, actor, `画布运行 ${randomUUID().slice(0, 8)}`, req)).id;
  await saveCanvas(db, actor, project, { expectedRevision: 0, nodes, edges }, req);
}, 120_000);

afterAll(async () => {
  if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await db?.end();
});

describe('F07-05/06 节点级运行与 Take 历史', () => {
  it('拓扑排序与上游闭包正确解析 DAG 依赖', () => {
    expect(upstreamOrder('n3', nodes as any, edges)).toEqual(['n1', 'n2', 'n3']);
    expect(topologicalOrder(nodes as any, edges).indexOf('n2')).toBeGreaterThan(topologicalOrder(nodes as any, edges).indexOf('n1'));
  });

  it('节点级运行只执行目标及上游，输入快照不可变且 0 积分', async () => {
    const res = await runCanvasNodes(db, actor, project, { expectedRevision: 1, node: 'n2' }, req);
    expect(res.revision).toBe(1); // 运行不改动结构修订
    expect(res.executed).toBe(2);
    expect(res.runs.map((r) => r.node_id)).toEqual(['n1', 'n2']);
    expect(res.runs.every((r) => r.credits === 0 && r.status === 'completed')).toBe(true);
    expect(res.runs[1].input_snapshot.hash).toMatch(/^[a-f0-9]{16}$/);
    expect(res.runs[1].output.upstream).toContain('主题剧本');
    expect(res.runs[1].take_no).toBe(1);
    const history = await listCanvasRuns(db, actor, project, 'main', 'n2');
    expect(history).toHaveLength(1);
    expect(history[0].id).toBe(res.runs[1].id);
  });

  it('整图运行按拓扑序产生 Take，历史号递增', async () => {
    const res = await runCanvasNodes(db, actor, project, { expectedRevision: 1, mode: 'workflow' }, req);
    expect(res.executed).toBe(4);
    const order = res.runs.map((r) => r.node_id);
    expect(order.indexOf('n1')).toBeLessThan(order.indexOf('n2'));
    expect(order.indexOf('n2')).toBeLessThan(order.indexOf('n3'));
    expect(order.indexOf('n1')).toBeLessThan(order.indexOf('n4'));
    expect(res.runs.map((r) => r.take_no)).toEqual([2, 2, 1, 1]);
    expect(res.runs[0].input_snapshot).not.toEqual(res.runs[1].input_snapshot);
  });

  it('采用 Take 写回节点正文，过期 revision 409 无部分写入', async () => {
    const history = await listCanvasRuns(db, actor, project, 'main', 'n2');
    const chosen = history[0];
    const result = await selectCanvasTake(db, actor, project, {
      expectedRevision: 1, node: 'n2', runId: chosen.id,
    }, req);
    expect(result.canvas.revision).toBe(2);
    const node = result.canvas.nodes.find((n) => n.id === 'n2')!;
    expect(node.body).toBe(chosen.output.body);
    expect(node.status).toContain('已采用 Take');
    await expect(selectCanvasTake(db, actor, project, {
      expectedRevision: 1, node: 'n2', runId: chosen.id,
    }, req)).rejects.toMatchObject({ status: 409, revision: 2 });
    expect((await getCanvas(db, actor, project))?.revision).toBe(2);
  });

  it('引用失效产生 failed Take，且失败记录不可采用', async () => {
    const broken = [...nodes, { id: 'nb', x: 40, y: 500, w: 220, kind: 'image', label: 'Broken Ref',
      title: '失效引用', dot: 'pink', bind: 'entity:missing-entity' }];
    await saveCanvas(db, actor, project, { expectedRevision: 2, nodes: broken, edges }, req);
    const res = await runCanvasNodes(db, actor, project, { expectedRevision: 3, node: 'nb' }, req);
    const failed = res.runs.find((r) => r.node_id === 'nb')!;
    expect(failed.status).toBe('failed');
    expect(res.failed).toBe(1);
    await expect(selectCanvasTake(db, actor, project, {
      expectedRevision: 3, node: 'nb', runId: failed.id,
    }, req)).rejects.toMatchObject({ status: 400 });
  });
});

describe('F07-13/16 画布 Agent 提案与人工拍板', () => {
  it('白名单拒绝未知工具、非法参数，过期 revision 409 且无提案落库', async () => {
    expect(() => validateProposalSteps([{ tool: 'delete_project', args: {} }])).toThrow(/不支持的画布工具/);
    expect(() => validateProposalSteps([{ tool: 'create_node', args: {} }])).toThrow(/需要标题/);
    const before = (await listCanvasProposals(db, actor, project, 'main')).length;
    await expect(createCanvasProposal(db, actor, project, {
      expectedRevision: 1, goal: '过期基线提案', steps: [{ tool: 'create_node', args: { title: 'A' } }],
    }, req)).rejects.toMatchObject({ status: 409, revision: 3 });
    await expect(createCanvasProposal(db, actor, project, {
      expectedRevision: 3, goal: '环路提案',
      steps: [{ tool: 'connect', args: { from: 'n3', to: 'n1' } }],
    }, req)).rejects.toMatchObject({ status: 400 });
    expect((await listCanvasProposals(db, actor, project, 'main')).length).toBe(before);
    expect((await getCanvas(db, actor, project))?.revision).toBe(3);
  });

  it('批准提案后事务重放步骤并回传工具结果，重复拍板 409', async () => {
    const proposal = await createCanvasProposal(db, actor, project, {
      expectedRevision: 3, goal: '新增分镜节点并连接运行',
      steps: [
        { tool: 'create_node', args: { id: 'a-story-1', title: '新分镜草稿', kind: 'storyboard', x: 820, y: 60 } },
        { tool: 'connect', args: { from: 'n3', to: 'a-story-1' } },
        { tool: 'run_node', args: { node: 'a-story-1' } },
      ],
    }, req);
    expect(proposal.state).toBe('proposed');
    expect(proposal.estimated_credits).toBe(0);
    expect(proposal.preview.breakdown).toHaveLength(3);
    expect((await getCanvas(db, actor, project))?.revision).toBe(3); // 批准前不改动画布

    const executed = await decideCanvasProposal(db, actor, project, {
      canvasId: 'main', proposalId: proposal.id, decision: 'approved',
    }, req);
    expect(executed.proposal.state).toBe('executed');
    expect(executed.canvas?.revision).toBe(4);
    expect(executed.canvas?.nodes).toHaveLength(6);
    expect(executed.canvas?.edges).toContainEqual(['n3', 'a-story-1']);
    expect(executed.results.map((r) => r.tool)).toContain('run_node');
    expect(executed.runs.map((r) => r.node_id)).toContain('a-story-1');
    expect(executed.proposal.results.length).toBeGreaterThanOrEqual(3);
    await expect(decideCanvasProposal(db, actor, project, {
      canvasId: 'main', proposalId: proposal.id, decision: 'rejected',
    }, req)).rejects.toMatchObject({ status: 409 });
  });

  it('拒绝提案不改动画布，且过期基线在批准时 409 无部分写入', async () => {
    const proposal = await createCanvasProposal(db, actor, project, {
      expectedRevision: 4, goal: '拒绝示例', steps: [{ tool: 'move_node', args: { node: 'n1', x: 10, y: 10 } }],
    }, req);
    const rejected = await decideCanvasProposal(db, actor, project, {
      canvasId: 'main', proposalId: proposal.id, decision: 'rejected',
    }, req);
    expect(rejected.proposal.state).toBe('rejected');
    expect(rejected.canvas).toBeNull();
    expect((await getCanvas(db, actor, project))?.revision).toBe(4);

    const stale = await createCanvasProposal(db, actor, project, {
      expectedRevision: 4, goal: '过期后再批准',
      steps: [{ tool: 'create_node', args: { title: '不应写入' } }],
    }, req);
    await saveCanvas(db, actor, project, {
      expectedRevision: 4, nodes: (await getCanvas(db, actor, project))!.nodes, edges,
    }, req);
    await expect(decideCanvasProposal(db, actor, project, {
      canvasId: 'main', proposalId: stale.id, decision: 'approved',
    }, req)).rejects.toMatchObject({ status: 409, revision: 5 });
    expect((await getCanvas(db, actor, project))?.revision).toBe(5);
    expect((await listCanvasProposals(db, actor, project, 'main')).find((p) => p.id === stale.id)?.state).toBe('proposed');
  });
});

describe('运行与提案 HTTP 端点', () => {
  const root = () => `/api/projects/${project}/workflow/canvas/main`;

  it('未登录 401；登录后运行、历史、采用与提案闭环', async () => {
    expect((await send(`${root()}/runs`, 'POST', { expectedRevision: 5, node: 'n1' }, false)).status).toBe(401);
    const ran = await send(`${root()}/runs`, 'POST', { expectedRevision: 5, node: 'n1' });
    expect(ran.status).toBe(201);
    const runBody = await ran.json();
    expect(runBody.executed).toBe(1);
    expect((await send(`${root()}/runs?node=n1`)).status).toBe(200);
    const takeId = runBody.runs[0].id;
    const stale = await send(`${root()}/takes/select`, 'POST', { expectedRevision: 4, node: 'n1', runId: takeId });
    expect(stale.status).toBe(409);
    const selected = await send(`${root()}/takes/select`, 'POST', { expectedRevision: 5, node: 'n1', runId: takeId });
    expect(selected.status).toBe(200);
    expect((await selected.json()).canvas.revision).toBe(6);

    const proposed = await send(`${root()}/proposals`, 'POST', {
      expectedRevision: 6, goal: 'HTTP 提案',
      steps: [{ tool: 'create_node', args: { title: 'HTTP 新节点' } }],
    });
    expect(proposed.status).toBe(201);
    const proposalId = (await proposed.json()).id;
    expect((await send(`${root()}/proposals`)).status).toBe(200);
    const approved = await send(`${root()}/proposals/${proposalId}/decision`, 'POST', { decision: 'approved' });
    expect(approved.status).toBe(200);
    const approvedBody = await approved.json();
    expect(approvedBody.proposal.state).toBe('executed');
    expect(approvedBody.canvas.revision).toBe(7);
  });

  it('跨工作区访问画布运行与提案返回 404', async () => {
    await provisionAccount(db, 'canvas-runs-other@example.test', 'test-fixture-password');
    const token = await startSession(db, 'canvas-runs-other@example.test', 'test-fixture-password');
    const other = await fetch(`${base}${root()}/runs`, { headers: { Cookie: `story_session=${token}` } });
    expect(other.status).toBe(404);
  });
});
