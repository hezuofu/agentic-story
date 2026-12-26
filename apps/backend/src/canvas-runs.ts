import { createHash, randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import type { Database, Queries } from './db.js';
import { auditWriting, WritingError } from './writing.js';
import { CanvasConflict, resolveProjectRef,
  type CanvasEdge, type CanvasNode, type CanvasRecord } from './canvas.js';

const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;
const cleanText = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '';

export type CanvasRun = {
  id: string;
  canvas_id: string;
  node_id: string;
  take_no: number;
  status: 'completed' | 'failed';
  input_snapshot: Record<string, unknown>;
  output: { title: string; body: string; kind: string; source: string; upstream: string[] };
  summary: string;
  credits: number;
  created_at: string;
};

type CanvasRow = {
  id: string;
  name: string;
  revision: number;
  is_public?: boolean;
  nodes_json: CanvasNode[] | string;
  edges_json: CanvasEdge[] | string;
  created_at: string;
  updated_at: string;
};

const parseJson = <T>(value: T[] | string): T[] =>
  typeof value === 'string' ? JSON.parse(value) as T[] : (Array.isArray(value) ? value : []);

export const toCanvasRecord = (row: CanvasRow): CanvasRecord => ({
  id: row.id, name: row.name, revision: row.revision, is_public: Boolean(row.is_public),
  nodes: parseJson<CanvasNode>(row.nodes_json), edges: parseJson<CanvasEdge>(row.edges_json),
  created_at: row.created_at, updated_at: row.updated_at,
});

/** Kahn 拓扑排序：保证上游节点先于下游执行；有环时拒绝。 */
export function topologicalOrder(nodes: CanvasNode[], edges: CanvasEdge[]): string[] {
  const ids = new Set(nodes.map((n) => n.id));
  const adjacency = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  for (const id of ids) { adjacency.set(id, []); indegree.set(id, 0); }
  const seen = new Set<string>();
  for (const [from, to] of edges) {
    if (!ids.has(from) || !ids.has(to) || from === to) throw new WritingError(400, '画布连线无效');
    const key = `${from}->${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    adjacency.get(from)!.push(to);
    indegree.set(to, (indegree.get(to) ?? 0) + 1);
  }
  const queue = [...ids].filter((id) => indegree.get(id) === 0);
  const order: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const next of adjacency.get(id) ?? []) {
      const degree = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, degree);
      if (degree === 0) queue.push(next);
    }
  }
  if (order.length !== ids.size) throw new WritingError(400, '画布连线必须是有向无环图');
  return order;
}

/** 目标节点及其所有上游祖先（含自身），按拓扑顺序返回。 */
export function upstreamOrder(nodeId: string, nodes: CanvasNode[], edges: CanvasEdge[]): string[] {
  const order = topologicalOrder(nodes, edges);
  if (!nodes.some((n) => n.id === nodeId)) throw new WritingError(400, '画布节点不存在');
  const included = new Set<string>([nodeId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const [from, to] of edges) {
      if (included.has(to) && !included.has(from)) { included.add(from); changed = true; }
    }
  }
  return order.filter((id) => included.has(id));
}

const KIND_LABEL: Record<string, string> = {
  text: '文本', script: '剧本', image: '图像', video: '视频', audio: '音频',
  director: '导演', editor: '剪辑', storyboard: '分镜', style: '风格', skill: '技能',
  panorama: '全景', world: '世界观', previz: '预演', interactive: '互动', web: '页面', export: '导出',
};

const draftForKind = (kind: string, title: string): string => {
  switch (kind) {
    case 'script':
    case 'storyboard':
      return `叙事草稿：围绕「${title}」拆分为「建立 / 冲突 / 收束」三段镜头，标注人物、场景与转场动机。`;
    case 'image':
    case 'style':
    case 'panorama':
    case 'world':
      return `视觉草稿：为「${title}」固定构图、色板、光源与角色特征，供下游镜头保持风格一致。`;
    case 'video':
    case 'previz':
      return `镜头草稿：为「${title}」设定机位、景别、运动轨迹与时长节奏，输出可审片的镜头说明。`;
    case 'audio':
      return `声音草稿：为「${title}」规划对白、环境氛围与情绪配乐的层次和入出点。`;
    case 'director':
      return `导演草稿：明确「${title}」的叙事重点、表演调度与镜头优先级。`;
    case 'editor':
      return `剪辑草稿：整理「${title}」的候选镜头、节奏切点与声画对齐检查项。`;
    default:
      return `执行草稿：汇总「${title}」的输入与约束，生成待人工确认的创作大纲。`;
  }
};

/**
 * 确定性本地执行器：不调用外部供应商、不扣费、不复制项目主数据。
 * 输入包含节点自身、上游最新 Take 摘要与结构化引用快照，输出为可采纳的草稿。
 */
export function executeNodeDraft(node: CanvasNode, upstream: Array<{ node_id: string; title: string; body: string }>,
  ref: { title: string; body: string; kind: 'entity' | 'shot' } | null, takeNo: number) {
  const source = ref ? `${ref.kind === 'entity' ? '实体' : '镜头'}「${ref.title}」` : '';
  const lines = [`[Take #${takeNo}] ${node.title} · ${KIND_LABEL[node.kind] || node.kind}`];
  if (source) lines.push(`来源 ${source}：${ref!.body}`);
  if (upstream.length) {
    lines.push('上游依赖：' + upstream.map((u) => `${u.title}（${u.body.slice(0, 80)}）`).join('；'));
  }
  lines.push(draftForKind(node.kind, node.title));
  const body = lines.join('\n').slice(0, 1200);
  const input_snapshot: Record<string, unknown> = {
    node: { id: node.id, kind: node.kind, title: node.title, label: node.label,
      body: (node.body || '').slice(0, 400), bind: node.bind || null, adopt: node.adopt || null },
    ref,
    upstream: upstream.map((u) => ({ node_id: u.node_id, title: u.title, body: u.body.slice(0, 200) })),
    executor: 'local-deterministic-v1',
  };
  input_snapshot.hash = createHash('sha256').update(JSON.stringify(input_snapshot)).digest('hex').slice(0, 16);
  return {
    status: 'completed' as const,
    input_snapshot,
    output: { title: node.title, body, kind: node.kind, source, upstream: upstream.map((u) => u.title) },
    summary: `本地确定性执行 · 上游 ${upstream.length} 项 · 0 积分（无外部供应商扣费）`,
    credits: 0,
  };
}

async function loadCanvasForUpdate(client: Queries, keys: string[]): Promise<CanvasRow> {
  const { rows: [row] } = await client.query<CanvasRow>(
    `SELECT id, name, revision, nodes_json, edges_json, created_at, updated_at
      FROM story_canvases WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND archived_at IS NULL FOR UPDATE`, keys);
  return row;
}

const scope = (actor: Identity, project: string, canvasId: string): string[] =>
  [actor.workspace_id, project, canvasId];

export const checkCanvasId = (value: string): string => {
  if (!ID_PATTERN.test(value)) throw new WritingError(400, '画布 ID 无效');
  return value;
};

/** 事务内执行指定节点（或整图）并写入只读 Take；供运行端点与 Agent 提案复用。 */
export async function runCanvasInTransaction(client: Queries, actor: Identity, keys: string[],
  nodes: CanvasNode[], edges: CanvasEdge[], revision: number, targetNode?: string): Promise<CanvasRun[]> {
  const order = targetNode ? upstreamOrder(targetNode, nodes, edges) : topologicalOrder(nodes, edges);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const { rows: counts } = await client.query<{ node_id: string; total: number }>(
    `SELECT node_id, count(*)::int AS total FROM story_canvas_runs
      WHERE workspace_id = $1 AND project_id = $2 AND canvas_id = $3 GROUP BY node_id`, keys);
  const takeCounter = new Map(counts.map((c) => [c.node_id, c.total]));
  const batch = randomUUID();
  await client.query(`INSERT INTO story_canvas_run_batches (workspace_id,project_id,canvas_id,id,revision,target_node,requested_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`, [...keys, batch, revision, targetNode ?? null, actor.id]);
  const latest = new Map<string, { node_id: string; title: string; body: string }>();
  const runs: CanvasRun[] = [];
  for (const nodeId of order) {
    const node = byId.get(nodeId)!;
    const upstreamEdges = edges.filter(([, to]) => to === nodeId).map(([from]) => from);
    const upstream = upstreamEdges.map((id) => latest.get(id)).filter(Boolean) as Array<{ node_id: string; title: string; body: string }>;
    const takeNo = (takeCounter.get(nodeId) ?? 0) + 1;
    takeCounter.set(nodeId, takeNo);
    let ref: { title: string; body: string; kind: 'entity' | 'shot' } | null = null;
    let draft: Pick<CanvasRun, 'status' | 'input_snapshot' | 'output' | 'summary' | 'credits'> =
      executeNodeDraft(node, upstream, null, takeNo);
    if (upstream.length !== upstreamEdges.length) {
      draft = { ...draft, status: 'failed', output: { ...draft.output, body: '' }, summary: '上游执行失败，未执行该节点' };
    } else if (node.bind) {
      try {
        ref = await resolveProjectRef(client, actor, keys[1], node.bind);
        draft = executeNodeDraft(node, upstream, ref, takeNo);
      } catch (error) {
        const reason = error instanceof Error ? error.message : '结构化引用校验失败';
        draft = {
          status: 'failed',
          input_snapshot: { node: { id: node.id, bind: node.bind }, executor: 'local-deterministic-v1' },
          output: { title: node.title, body: '', kind: node.kind, source: node.bind, upstream: upstream.map((u) => u.title) },
          summary: `执行失败：${reason} · 0 积分`,
          credits: 0,
        };
      }
    }
    const { rows: [row] } = await client.query<CanvasRun>(
      `INSERT INTO story_canvas_runs
        (workspace_id, project_id, canvas_id, id, node_id, take_no, status, input_snapshot, output, summary, credits, run_batch_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11,$12)
        RETURNING id, canvas_id, node_id, take_no, status, input_snapshot, output, summary, credits, created_at`,
      [...keys, 'r-' + randomUUID().slice(0, 12), nodeId, takeNo, draft.status,
        JSON.stringify(draft.input_snapshot), JSON.stringify(draft.output), draft.summary, draft.credits, batch]);
    if (draft.status === 'completed') latest.set(nodeId, { node_id: nodeId, title: draft.output.title, body: draft.output.body.slice(0, 200) });
    runs.push(row);
  }
  return runs;
}

/** F07-05：节点级运行（含上游依赖）或整图运行；不改动画布 revision，409 时无部分写入。 */
export async function runCanvasNodes(db: Database, actor: Identity, project: string,
  input: { canvasId?: string; expectedRevision: number; node?: string; mode?: 'node' | 'workflow' },
  request: string): Promise<{ canvasId: string; revision: number; executed: number; failed: number; runs: CanvasRun[] }> {
  const canvasId = checkCanvasId(input.canvasId || 'main');
  const expected = input.expectedRevision;
  if (!Number.isInteger(expected) || expected < 0) throw new WritingError(400, '画布修订号无效');
  const keys = scope(actor, project, canvasId);
  const result = await db.transaction(async (client) => {
    const row = await loadCanvasForUpdate(client, keys);
    if (!row) throw new WritingError(404, '画布不存在');
    if (row.revision !== expected) throw new CanvasConflict(row.revision);
    const nodes = parseJson<CanvasNode>(row.nodes_json);
    const edges = parseJson<CanvasEdge>(row.edges_json);
    if (!nodes.length) throw new WritingError(400, '画布暂无可运行的节点');
    const target = input.mode === 'workflow' ? undefined : (cleanText(input.node, 80) || undefined);
    const runs = await runCanvasInTransaction(client, actor, keys, nodes, edges, row.revision, target);
    return { canvasId, revision: row.revision, executed: runs.filter((r) => r.status === 'completed').length,
      failed: runs.filter((r) => r.status === 'failed').length, runs };
  });
  await auditWriting(db, actor, project, 'canvas.ran', request);
  return result;
}

/** F07-06：读取节点生成历史（Take 列表），按工作区 / 项目 / 画布隔离。 */
export async function listCanvasRuns(db: Queries, actor: Identity, project: string,
  canvasId: string, nodeId?: string): Promise<CanvasRun[]> {
  const keys = scope(actor, project, checkCanvasId(canvasId));
  const node = cleanText(nodeId, 80);
  const { rows } = await db.query<CanvasRun>(
    `SELECT id, canvas_id, node_id, take_no, status, input_snapshot, output, summary, credits, created_at
      FROM story_canvas_runs
      WHERE workspace_id = $1 AND project_id = $2 AND canvas_id = $3
        AND ($4 = '' OR node_id = $4)
      ORDER BY node_id, take_no DESC LIMIT 100`, [...keys, node]);
  return rows;
}

/** F07-06：采用某条 Take，将其输出写回节点正文；revision 乐观锁 409 无部分写入。 */
export async function selectCanvasTake(db: Database, actor: Identity, project: string,
  input: { canvasId?: string; expectedRevision: number; node: string; runId: string },
  request: string): Promise<{ canvas: CanvasRecord; take: CanvasRun }> {
  const canvasId = checkCanvasId(input.canvasId || 'main');
  const nodeId = cleanText(input.node, 80);
  const runId = cleanText(input.runId, 80);
  if (!ID_PATTERN.test(nodeId) || !ID_PATTERN.test(runId)) throw new WritingError(400, '节点或 Take ID 无效');
  const expected = input.expectedRevision;
  if (!Number.isInteger(expected) || expected < 1) throw new WritingError(400, '画布修订号无效');
  const keys = scope(actor, project, canvasId);
  const result = await db.transaction(async (client) => {
    const row = await loadCanvasForUpdate(client, keys);
    if (!row) throw new WritingError(404, '画布不存在');
    if (row.revision !== expected) throw new CanvasConflict(row.revision);
    const { rows: [take] } = await client.query<CanvasRun>(
      `SELECT id, canvas_id, node_id, take_no, status, input_snapshot, output, summary, credits, created_at
        FROM story_canvas_runs
        WHERE workspace_id = $1 AND project_id = $2 AND canvas_id = $3 AND id = $4 AND node_id = $5`,
      [...keys, runId, nodeId]);
    if (!take) throw new WritingError(404, 'Take 不存在');
    if (take.status !== 'completed') throw new WritingError(400, '失败的运行记录不能采用');
    const nodes = parseJson<CanvasNode>(row.nodes_json);
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) throw new WritingError(400, '画布节点不存在');
    node.body = take.output.body;
    node.status = `已采用 Take #${take.take_no}`;
    const { rows: [updated] } = await client.query<CanvasRow>(
      `UPDATE story_canvases SET nodes_json = $4::jsonb, revision = revision + 1, updated_at = now()
        WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND revision = $5
        RETURNING id, name, revision, nodes_json, edges_json, created_at, updated_at`,
      [...keys, JSON.stringify(nodes), expected]);
    if (!updated) {
      const { rows: [rival] } = await client.query<{ revision: number }>(
        'SELECT revision FROM story_canvases WHERE workspace_id = $1 AND project_id = $2 AND id = $3', keys);
      throw new CanvasConflict(rival?.revision ?? expected + 1);
    }
    return { canvas: toCanvasRecord(updated), take };
  });
  await auditWriting(db, actor, project, 'canvas.take_selected', request);
  return result;
}
