import { randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import type { Database, Queries } from './db.js';
import { auditWriting, WritingError } from './writing.js';
import { CanvasConflict, type CanvasEdge, type CanvasNode, type CanvasRecord } from './canvas.js';
import { checkCanvasId, runCanvasInTransaction, toCanvasRecord, topologicalOrder, type CanvasRun } from './canvas-runs.js';

export type ProposalStep = { tool: string; args: Record<string, unknown> };
export type ProposalRecord = {
  id: string;
  canvas_id: string;
  goal: string;
  steps: ProposalStep[];
  expected_revision: number;
  estimated_credits: number;
  state: 'proposed' | 'rejected' | 'executed' | 'failed';
  results: Array<Record<string, unknown>>;
  decided_by: string | null;
  created_at: string;
  decided_at: string | null;
};

type ProposalRow = {
  id: string;
  canvas_id: string;
  goal: string;
  steps_json: ProposalStep[] | string;
  expected_revision: number;
  estimated_credits: number;
  state: ProposalRecord['state'];
  result_json: Array<Record<string, unknown>> | string;
  decided_by: string | null;
  created_at: string;
  decided_at: string | null;
};

type CanvasRow = {
  id: string;
  name: string;
  revision: number;
  nodes_json: CanvasNode[] | string;
  edges_json: CanvasEdge[] | string;
  created_at: string;
  updated_at: string;
};

const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;
const NODE_KINDS = new Set([
  'text', 'script', 'image', 'video', 'audio', 'director', 'editor',
  'storyboard', 'style', 'skill', 'panorama', 'world', 'previz',
  'interactive', 'web', 'export',
]);
export const PROPOSAL_TOOLS = ['create_node', 'update_node', 'move_node', 'delete_node', 'connect', 'run_node'] as const;
const TOOL_LABEL: Record<string, string> = {
  create_node: '创建节点', update_node: '更新节点', move_node: '移动节点',
  delete_node: '删除节点', connect: '连接节点', run_node: '运行节点',
};

const cleanText = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '';
const parseJson = <T>(value: T[] | string): T[] =>
  typeof value === 'string' ? JSON.parse(value) as T[] : (Array.isArray(value) ? value : []);
const clampCoord = (value: unknown, fallback: number): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(3900, Math.round(n))) : fallback;
};
const scope = (actor: Identity, project: string, canvasId: string): string[] =>
  [actor.workspace_id, project, canvasId];

const toProposal = (row: ProposalRow): ProposalRecord => ({
  id: row.id, canvas_id: row.canvas_id, goal: row.goal,
  steps: parseJson<ProposalStep>(row.steps_json),
  expected_revision: row.expected_revision, estimated_credits: row.estimated_credits,
  state: row.state, results: parseJson<Record<string, unknown>>(row.result_json),
  decided_by: row.decided_by, created_at: row.created_at, decided_at: row.decided_at,
});

/** 白名单校验：Agent 只能规划受限画布工具，不允许扣费、发布或删除项目主数据。 */
export function validateProposalSteps(value: unknown): ProposalStep[] {
  if (!Array.isArray(value) || !value.length || value.length > 20) {
    throw new WritingError(400, '提案步骤数量须为 1–20 步');
  }
  return value.map((item) => {
    const raw = (item ?? {}) as Record<string, unknown>;
    const tool = String(raw.tool ?? '');
    if (!PROPOSAL_TOOLS.includes(tool as typeof PROPOSAL_TOOLS[number])) {
      throw new WritingError(400, `不支持的画布工具：${tool || '(空)'}`);
    }
    const args = (raw.args && typeof raw.args === 'object' ? raw.args : {}) as Record<string, unknown>;
    if (tool === 'create_node') {
      if (!cleanText(args.title, 160)) throw new WritingError(400, '创建节点需要标题');
      if (args.kind !== undefined && !NODE_KINDS.has(String(args.kind))) throw new WritingError(400, '节点类型不受支持');
      if (args.id !== undefined && !ID_PATTERN.test(String(args.id))) throw new WritingError(400, '节点 ID 无效');
    } else if (tool === 'connect') {
      if (!ID_PATTERN.test(String(args.from ?? '')) || !ID_PATTERN.test(String(args.to ?? ''))) {
        throw new WritingError(400, '连线端点无效');
      }
    } else if (tool === 'run_node') {
      if (args.node !== undefined && !ID_PATTERN.test(String(args.node ?? ''))) {
        throw new WritingError(400, '运行节点 ID 无效');
      }
    } else {
      if (!ID_PATTERN.test(String(args.node ?? ''))) throw new WritingError(400, '目标节点 ID 无效');
    }
    return { tool, args };
  });
}

/** 在内存副本上预演 / 事务内重放受限工具步骤；任何一步不合法则整批拒绝。 */
export function applyProposalSteps(nodes: CanvasNode[], edges: CanvasEdge[], steps: ProposalStep[]) {
  const nextNodes = nodes.map((n) => ({ ...n }));
  const nextEdges = edges.map((e) => [...e] as CanvasEdge);
  const results: Array<Record<string, unknown>> = [];
  for (const step of steps) {
    const args = step.args;
    if (step.tool === 'create_node') {
      if (nextNodes.length >= 250) throw new WritingError(400, '单画布最多 250 个节点');
      const existing = new Set(nextNodes.map((n) => n.id));
      let id = cleanText(args.id, 80) || 'a-' + randomUUID().slice(0, 8);
      while (existing.has(id)) id = 'a-' + randomUUID().slice(0, 8);
      const n: CanvasNode = {
        id, x: clampCoord(args.x, 60 + (nextNodes.length % 4) * 190),
        y: clampCoord(args.y, 60 + Math.floor(nextNodes.length / 4) * 130),
        w: 220, kind: NODE_KINDS.has(String(args.kind)) ? String(args.kind) : 'text',
        dot: 'green', label: cleanText(args.label, 120) || 'Agent Node',
        title: cleanText(args.title, 160) || '新节点',
      };
      const body = cleanText(args.body, 4000);
      if (body) n.body = body;
      nextNodes.push(n);
      results.push({ tool: step.tool, status: 'ok', node: id, label: '创建节点' });
    } else if (step.tool === 'update_node') {
      const node = nextNodes.find((n) => n.id === args.node);
      if (!node) throw new WritingError(400, '目标节点不存在');
      const title = cleanText(args.title, 160);
      const body = cleanText(args.body, 4000);
      if (title) node.title = title;
      if (body) node.body = body;
      results.push({ tool: step.tool, status: 'ok', node: node.id, label: '更新节点' });
    } else if (step.tool === 'move_node') {
      const node = nextNodes.find((n) => n.id === args.node);
      if (!node) throw new WritingError(400, '目标节点不存在');
      node.x = clampCoord(args.x, node.x);
      node.y = clampCoord(args.y, node.y);
      results.push({ tool: step.tool, status: 'ok', node: node.id, label: '移动节点' });
    } else if (step.tool === 'delete_node') {
      const index = nextNodes.findIndex((n) => n.id === args.node);
      if (index < 0) throw new WritingError(400, '目标节点不存在');
      nextNodes.splice(index, 1);
      for (let i = nextEdges.length - 1; i >= 0; i -= 1) {
        if (nextEdges[i][0] === args.node || nextEdges[i][1] === args.node) nextEdges.splice(i, 1);
      }
      results.push({ tool: step.tool, status: 'ok', node: args.node, label: '删除节点' });
    } else if (step.tool === 'connect') {
      const from = String(args.from), to = String(args.to);
      if (!nextNodes.some((n) => n.id === from) || !nextNodes.some((n) => n.id === to)) {
        throw new WritingError(400, '连线引用了不存在的节点');
      }
      if (from === to || nextEdges.some(([a, b]) => a === from && b === to)) {
        throw new WritingError(400, '连线重复或指向自身');
      }
      if (nextEdges.length >= 500) throw new WritingError(400, '单画布最多 500 条连线');
      nextEdges.push([from, to]);
      results.push({ tool: step.tool, status: 'ok', from, to, label: '连接节点' });
    }
  }
  topologicalOrder(nextNodes, nextEdges);
  return { nodes: nextNodes, edges: nextEdges, results };
}

async function loadCanvasForUpdate(client: Queries, keys: string[]): Promise<CanvasRow> {
  const { rows: [row] } = await client.query<CanvasRow>(
    `SELECT id, name, revision, nodes_json, edges_json, created_at, updated_at
      FROM story_canvases WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND archived_at IS NULL FOR UPDATE`, keys);
  return row;
}

/** F07-16：创建画布 Agent 提案卡，先展示步骤与显式费用，批准前不改动画布。 */
export async function createCanvasProposal(db: Database, actor: Identity, project: string,
  input: { canvasId?: string; expectedRevision: number; goal: string; steps: unknown },
  request: string): Promise<ProposalRecord & { preview: { nodes: number; edges: number; breakdown: Array<{ tool: string; label: string; credits: number }> } }> {
  const canvasId = checkCanvasId(input.canvasId || 'main');
  const expected = input.expectedRevision;
  if (!Number.isInteger(expected) || expected < 0) throw new WritingError(400, '画布修订号无效');
  const goal = cleanText(input.goal, 800);
  if (!goal) throw new WritingError(400, '请输入 Agent 目标');
  const steps = validateProposalSteps(input.steps);
  const keys = scope(actor, project, canvasId);
  const created = await db.transaction(async (client) => {
    const canvas = await loadCanvasForUpdate(client, keys);
    if (!canvas) throw new WritingError(404, '画布不存在');
    if (canvas.revision !== expected) throw new CanvasConflict(canvas.revision);
    const preview = applyProposalSteps(parseJson<CanvasNode>(canvas.nodes_json), parseJson<CanvasEdge>(canvas.edges_json), steps);
    const breakdown = steps.map((s) => ({ tool: s.tool, label: TOOL_LABEL[s.tool], credits: 0 }));
    const id = 'p-' + randomUUID().slice(0, 12);
    const { rows: [row] } = await client.query<ProposalRow>(
      `INSERT INTO story_canvas_proposals
        (workspace_id, project_id, canvas_id, id, goal, steps_json, expected_revision, estimated_credits, state)
        VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, 0, 'proposed')
        RETURNING id, canvas_id, goal, steps_json, expected_revision, estimated_credits, state,
          result_json, decided_by, created_at, decided_at`,
      [...keys, id, goal, JSON.stringify(steps), expected]);
    return { ...toProposal(row), preview: { nodes: preview.nodes.length, edges: preview.edges.length, breakdown } };
  });
  await auditWriting(db, actor, project, 'canvas.proposal_created', request);
  return created;
}

/** 读取画布提案列表（含人工拍板状态与工具结果回传）。 */
export async function listCanvasProposals(db: Queries, actor: Identity, project: string,
  canvasId: string): Promise<ProposalRecord[]> {
  const { rows } = await db.query<ProposalRow>(
    `SELECT id, canvas_id, goal, steps_json, expected_revision, estimated_credits, state,
      result_json, decided_by, created_at, decided_at
      FROM story_canvas_proposals
      WHERE workspace_id = $1 AND project_id = $2 AND canvas_id = $3
      ORDER BY created_at DESC, id DESC LIMIT 20`, scope(actor, project, checkCanvasId(canvasId)));
  return rows.map(toProposal);
}

/** F07-13 / F15-05 / F15-11：人工批准后事务重放工具步骤，结果回传提案；过期 revision 409 无部分写入。 */
export async function decideCanvasProposal(db: Database, actor: Identity, project: string,
  input: { canvasId?: string; proposalId: string; decision: 'approved' | 'rejected' },
  request: string): Promise<{ proposal: ProposalRecord; canvas: CanvasRecord | null; results: Array<Record<string, unknown>>; runs: CanvasRun[] }> {
  const canvasId = checkCanvasId(input.canvasId || 'main');
  const proposalId = cleanText(input.proposalId, 80);
  if (!ID_PATTERN.test(proposalId)) throw new WritingError(400, '提案 ID 无效');
  if (input.decision !== 'approved' && input.decision !== 'rejected') {
    throw new WritingError(400, '请显式批准或拒绝提案');
  }
  const keys = scope(actor, project, canvasId);
  const outcome = await db.transaction(async (client) => {
    const { rows: [proposal] } = await client.query<ProposalRow>(
      `SELECT id, canvas_id, goal, steps_json, expected_revision, estimated_credits, state,
        result_json, decided_by, created_at, decided_at
        FROM story_canvas_proposals
        WHERE workspace_id = $1 AND project_id = $2 AND canvas_id = $3 AND id = $4 FOR UPDATE`,
      [...keys, proposalId]);
    if (!proposal) throw new WritingError(404, '提案不存在');
    if (proposal.state !== 'proposed') throw new WritingError(409, '提案已拍板，不能重复决定');
    if (input.decision === 'rejected') {
      const { rows: [updated] } = await client.query<ProposalRow>(
        `UPDATE story_canvas_proposals SET state = 'rejected', decided_by = $4, decided_at = now()
          WHERE workspace_id = $1 AND project_id = $2 AND canvas_id = $3 AND id = $5
          RETURNING id, canvas_id, goal, steps_json, expected_revision, estimated_credits, state,
            result_json, decided_by, created_at, decided_at`,
        [...keys, actor.id, proposalId]);
      return { proposal: toProposal(updated), canvas: null, results: [], runs: [] as CanvasRun[] };
    }
    const canvas = await loadCanvasForUpdate(client, keys);
    if (!canvas) throw new WritingError(404, '画布不存在');
    if (canvas.revision !== proposal.expected_revision) throw new CanvasConflict(canvas.revision);
    const nodes = parseJson<CanvasNode>(canvas.nodes_json);
    const edges = parseJson<CanvasEdge>(canvas.edges_json);
    const steps = parseJson<ProposalStep>(proposal.steps_json);
    const replay = applyProposalSteps(nodes, edges, steps);
    const results = [...replay.results];
    const runs: CanvasRun[] = [];
    const structureChanged = JSON.stringify(replay.nodes) !== JSON.stringify(nodes)
      || JSON.stringify(replay.edges) !== JSON.stringify(edges);
    let record = toCanvasRecord(canvas);
    if (structureChanged) {
      const { rows: [updated] } = await client.query<CanvasRow>(
        `UPDATE story_canvases SET nodes_json = $4::jsonb, edges_json = $5::jsonb,
          revision = revision + 1, updated_at = now()
          WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND revision = $6
          RETURNING id, name, revision, nodes_json, edges_json, created_at, updated_at`,
        [...keys, JSON.stringify(replay.nodes), JSON.stringify(replay.edges), canvas.revision]);
      if (!updated) {
        const { rows: [rival] } = await client.query<{ revision: number }>(
          'SELECT revision FROM story_canvases WHERE workspace_id = $1 AND project_id = $2 AND id = $3', keys);
        throw new CanvasConflict(rival?.revision ?? canvas.revision + 1);
      }
      record = toCanvasRecord(updated);
    }
    for (const step of steps) {
      if (step.tool !== 'run_node') continue;
      const produced = await runCanvasInTransaction(client, actor, keys, replay.nodes, replay.edges, record.revision,
        typeof step.args.node === 'string' ? step.args.node : undefined);
      runs.push(...produced);
      results.push({ tool: step.tool, status: 'ok', label: '运行节点',
        executed: produced.length, failed: produced.filter((r) => r.status === 'failed').length,
        takes: produced.map((r) => ({ node: r.node_id, take: r.take_no, status: r.status })) });
    }
    const { rows: [updatedProposal] } = await client.query<ProposalRow>(
      `UPDATE story_canvas_proposals SET state = 'executed', result_json = $4::jsonb,
        decided_by = $5, decided_at = now()
        WHERE workspace_id = $1 AND project_id = $2 AND canvas_id = $3 AND id = $6
        RETURNING id, canvas_id, goal, steps_json, expected_revision, estimated_credits, state,
          result_json, decided_by, created_at, decided_at`,
      [...keys, JSON.stringify(results), actor.id, proposalId]);
    return { proposal: toProposal(updatedProposal), canvas: record, results, runs };
  });
  await auditWriting(db, actor, project, `canvas.proposal_${input.decision}`, request);
  return outcome;
}
