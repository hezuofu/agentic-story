import { randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import type { Database, Queries } from './db.js';
import { auditWriting, WritingError } from './writing.js';

export const DEFAULT_CANVAS_ID = 'main';
export const MAX_CANVASES = 20;
export const MAX_CANVAS_NODES = 250;
export const MAX_CANVAS_EDGES = 500;

export type CanvasNode = {
  id: string;
  x: number;
  y: number;
  w: number;
  kind: string;
  label: string;
  title: string;
  dot: string;
  img?: string;
  body?: string;
  dur?: string;
  status?: string;
  model?: string;
  /** F13-09 双轨回流：结构化来源绑定（entity:<id> | shot:<board>:<index>） */
  bind?: string;
  /** F13-09 双轨回流：画布结果采纳回项目的目标引用 */
  adopt?: string;
};

export type CanvasEdge = [string, string];

export type CanvasRecord = {
  id: string;
  name: string;
  revision: number;
  is_public: boolean;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  created_at: string;
  updated_at: string;
};

export type CanvasSummary = {
  id: string;
  name: string;
  revision: number;
  is_public: boolean;
  nodes: number;
  edges: number;
  updated_at: string;
};

/** 画布并发覆盖冲突：返回服务端当前修订，供前端提示刷新合并。 */
export class CanvasConflict extends WritingError {
  constructor(readonly revision: number) {
    super(409, '画布已被其他会话更新，请刷新合并后再保存');
  }
}

const cleanText = (value: unknown, max: number): string => {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
};

const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;
/** F13-09 双轨回流引用：项目实体或已采用分镜中的镜头（画布只保存引用，不做第二数据源） */
export const PROJECT_REF_PATTERN = /^(entity:[A-Za-z0-9_-]{1,80}|shot:[A-Za-z0-9_-]{1,80}:\d{1,4})$/;
const NODE_KINDS = new Set([
  'text', 'script', 'image', 'video', 'audio', 'director', 'editor',
  'storyboard', 'style', 'skill', 'panorama', 'world', 'previz',
  'interactive', 'web', 'export',
]);
const DOTS = new Set(['green', 'purple', 'blue', 'cyan', 'orange', 'pink']);

function validateNodes(value: unknown): CanvasNode[] {
  if (!Array.isArray(value)) throw new WritingError(400, '画布节点格式无效');
  if (value.length > MAX_CANVAS_NODES) throw new WritingError(400, `单画布最多 ${MAX_CANVAS_NODES} 个节点`);
  const seen = new Set<string>();
  return value.map((item) => {
    const raw = (item ?? {}) as Record<string, unknown>;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!ID_PATTERN.test(id) || seen.has(id)) throw new WritingError(400, '画布节点 ID 重复或无效');
    seen.add(id);
    const x = Number(raw.x), y = Number(raw.y), w = Number(raw.w);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > 4000 || y > 4000) {
      throw new WritingError(400, '画布节点坐标无效');
    }
    if (!Number.isFinite(w) || w < 80 || w > 800) throw new WritingError(400, '画布节点宽度无效');
    const kind = cleanText(raw.kind, 40) || 'image';
    if (!NODE_KINDS.has(kind)) throw new WritingError(400, '画布节点类型不受支持');
    const dot = cleanText(raw.dot, 20) || 'green';
    if (!DOTS.has(dot)) throw new WritingError(400, '画布节点标记色无效');
    const node: CanvasNode = {
      id, x: Math.round(x), y: Math.round(y), w: Math.round(w), kind, dot,
      label: cleanText(raw.label, 120) || kind,
      title: cleanText(raw.title, 160) || '未命名节点',
    };
    for (const key of ['img', 'body', 'dur', 'status', 'model'] as const) {
      const text = cleanText(raw[key], key === 'body' ? 4000 : 160);
      if (text) node[key] = text;
    }
    for (const key of ['bind', 'adopt'] as const) {
      const value = cleanText(raw[key], 200);
      if (!value) continue;
      if (!PROJECT_REF_PATTERN.test(value)) throw new WritingError(400, `画布${key === 'bind' ? '来源' : '采纳'}引用格式无效`);
      node[key] = value;
    }
    return node;
  });
}

/** 校验连线端点与有向无环约束，避免画布成为循环依赖图。 */
function validateEdges(value: unknown, nodes: CanvasNode[]): CanvasEdge[] {
  if (!Array.isArray(value)) throw new WritingError(400, '画布连线格式无效');
  if (value.length > MAX_CANVAS_EDGES) throw new WritingError(400, `单画布最多 ${MAX_CANVAS_EDGES} 条连线`);
  const ids = new Set(nodes.map((n) => n.id));
  const edges = value.map((pair): CanvasEdge => {
    if (!Array.isArray(pair) || pair.length !== 2) throw new WritingError(400, '画布连线格式无效');
    const from = String(pair[0] ?? ''), to = String(pair[1] ?? '');
    if (!ids.has(from) || !ids.has(to)) throw new WritingError(400, '连线引用了不存在的节点');
    if (from === to) throw new WritingError(400, '节点不能连接到自身');
    return [from, to];
  });
  const seen = new Set<string>();
  const adjacency = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  for (const id of ids) { adjacency.set(id, []); indegree.set(id, 0); }
  for (const [from, to] of edges) {
    const key = `${from}->${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    adjacency.get(from)!.push(to);
    indegree.set(to, (indegree.get(to) ?? 0) + 1);
  }
  const queue = [...ids].filter((id) => indegree.get(id) === 0);
  let visited = 0;
  while (queue.length) {
    const id = queue.shift()!;
    visited += 1;
    for (const next of adjacency.get(id) ?? []) {
      const degree = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, degree);
      if (degree === 0) queue.push(next);
    }
  }
  if (visited !== ids.size) throw new WritingError(400, '画布连线必须是有向无环图');
  return [...seen].map((key) => {
    const [from, to] = key.split('->');
    return [from, to] as CanvasEdge;
  });
}

type CanvasRow = {
  id: string;
  name: string;
  revision: number;
  is_public: boolean;
  nodes_json: CanvasNode[] | string;
  edges_json: CanvasEdge[] | string;
  created_at: string;
  updated_at: string;
};

function parseJson<T>(value: T[] | string): T[] {
  return typeof value === 'string' ? JSON.parse(value) as T[] : (Array.isArray(value) ? value : []);
}

function toRecord(row: CanvasRow): CanvasRecord {
  return {
    id: row.id, name: row.name, revision: row.revision, is_public: Boolean(row.is_public),
    nodes: parseJson(row.nodes_json), edges: parseJson(row.edges_json),
    created_at: row.created_at, updated_at: row.updated_at,
  };
}

export async function listCanvases(db: Queries, actor: Identity, project: string): Promise<CanvasSummary[]> {
  const { rows } = await db.query<CanvasRow & { nodes_json: unknown; edges_json: unknown }>(
    `SELECT id, name, revision, is_public, nodes_json, edges_json, created_at, updated_at
      FROM story_canvases WHERE workspace_id = $1 AND project_id = $2 AND archived_at IS NULL
      ORDER BY (id = $3) DESC NULLS LAST, updated_at DESC, id`,
    [actor.workspace_id, project, DEFAULT_CANVAS_ID]);
  return rows.map((row) => ({
    id: row.id, name: row.name, revision: row.revision, is_public: Boolean(row.is_public),
    nodes: parseJson<CanvasNode>(row.nodes_json as unknown as CanvasNode[]).length,
    edges: parseJson<CanvasEdge>(row.edges_json as unknown as CanvasEdge[]).length,
    updated_at: row.updated_at,
  }));
}

export async function getCanvas(db: Queries, actor: Identity, project: string, canvasId = DEFAULT_CANVAS_ID): Promise<CanvasRecord | null> {
  const { rows: [row] } = await db.query<CanvasRow>(
    `SELECT id, name, revision, is_public, nodes_json, edges_json, created_at, updated_at
      FROM story_canvases WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND archived_at IS NULL`,
    [actor.workspace_id, project, cleanText(canvasId, 80) || DEFAULT_CANVAS_ID]);
  return row ? toRecord(row) : null;
}

export async function saveCanvas(db: Database, actor: Identity, project: string,
  input: { id?: string; expectedRevision: number; nodes: unknown; edges: unknown }, request: string): Promise<CanvasRecord> {
  const id = cleanText(input.id, 80) || DEFAULT_CANVAS_ID;
  if (!ID_PATTERN.test(id)) throw new WritingError(400, '画布 ID 无效');
  const expected = input.expectedRevision;
  if (!Number.isInteger(expected) || expected < 0) throw new WritingError(400, '画布修订号无效');
  const nodes = validateNodes(input.nodes);
  const edges = validateEdges(input.edges, nodes);
  const keys = [actor.workspace_id, project, id];
  const saved = await db.transaction(async (client) => {
    const { rows: [existing] } = await client.query<CanvasRow>(
      `SELECT id, name, revision, is_public, nodes_json, edges_json, created_at, updated_at
        FROM story_canvases WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND archived_at IS NULL FOR UPDATE`, keys);
    if (expected === 0 && !existing) {
      const { rows: [inserted] } = await client.query<CanvasRow>(
        `INSERT INTO story_canvases (workspace_id, project_id, id, name, revision, nodes_json, edges_json)
          VALUES ($1, $2, $3, $4, 1, $5::jsonb, $6::jsonb) ON CONFLICT DO NOTHING
          RETURNING id, name, revision, is_public, nodes_json, edges_json, created_at, updated_at`,
        [...keys, '主画布', JSON.stringify(nodes), JSON.stringify(edges)]);
      if (inserted) return toRecord(inserted);
      const { rows: [rival] } = await client.query<{ revision: number; archived_at: Date | null }>(
        `SELECT revision, archived_at FROM story_canvases WHERE workspace_id = $1 AND project_id = $2 AND id = $3`, keys);
      if (rival?.archived_at) throw new WritingError(404, '画布已归档');
      throw new CanvasConflict(rival?.revision ?? 1);
    }
    if (!existing) throw new WritingError(404, '画布不存在');
    if (existing.revision !== expected) throw new CanvasConflict(existing.revision);
    const { rows: [updated] } = await client.query<CanvasRow>(
      `UPDATE story_canvases SET nodes_json = $4::jsonb, edges_json = $5::jsonb,
        revision = revision + 1, updated_at = now()
        WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND revision = $6
        RETURNING id, name, revision, is_public, nodes_json, edges_json, created_at, updated_at`,
      [...keys, JSON.stringify(nodes), JSON.stringify(edges), expected]);
    if (!updated) {
      const { rows: [rival] } = await client.query<CanvasRow>(
        `SELECT revision FROM story_canvases WHERE workspace_id = $1 AND project_id = $2 AND id = $3`, keys);
      throw new CanvasConflict(rival?.revision ?? expected + 1);
    }
    return toRecord(updated);
  });
  await auditWriting(db, actor, project, `canvas.${expected === 0 ? 'created' : 'saved'}`, request);
  return saved;
}

export async function createCanvas(db: Database, actor: Identity, project: string,
  name: string, request: string): Promise<CanvasRecord> {
  const cleanName = cleanText(name, 120);
  if (!cleanName) throw new WritingError(400, '画布名称不能为空');
  const { rows: [count] } = await db.query<{ total: number }>(
    'SELECT count(*)::int AS total FROM story_canvases WHERE workspace_id = $1 AND project_id = $2 AND archived_at IS NULL',
    [actor.workspace_id, project]);
  if ((count?.total ?? 0) >= MAX_CANVASES) throw new WritingError(400, `单项目最多 ${MAX_CANVASES} 个画布`);
  const id = 'c-' + randomUUID().slice(0, 8);
  const record = await db.transaction(async (client) => {
    const { rows: [row] } = await client.query<CanvasRow>(
      `INSERT INTO story_canvases (workspace_id, project_id, id, name, revision, nodes_json, edges_json)
        VALUES ($1, $2, $3, $4, 0, '[]'::jsonb, '[]'::jsonb)
        RETURNING id, name, revision, is_public, nodes_json, edges_json, created_at, updated_at`,
      [actor.workspace_id, project, id, cleanName]);
    return toRecord(row);
  });
  await auditWriting(db, actor, project, 'canvas.created', request);
  return record;
}

export async function renameCanvas(db: Database, actor: Identity, project: string,
  canvasId: string, name: string, request: string, isPublic?: boolean): Promise<CanvasRecord> {
  /* 名称与公开状态可独立更新：PATCH 只应用提供的字段 */
  const cleanName = cleanText(name, 120);
  const wantsName = cleanName.length > 0;
  const wantsPublic = typeof isPublic === 'boolean';
  if (!wantsName && !wantsPublic) throw new WritingError(400, '缺少需要更新的画布字段');
  const keys = [actor.workspace_id, project, cleanText(canvasId, 80)];
  const { rows: [row] } = await db.query<CanvasRow>(
    `UPDATE story_canvases SET ${[
      wantsName ? 'name = $4' : '',
      wantsPublic ? `is_public = $${wantsName ? 5 : 4}` : '',
    ].filter(Boolean).join(', ')}, updated_at = now()
      WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND archived_at IS NULL
      RETURNING id, name, revision, is_public, nodes_json, edges_json, created_at, updated_at`,
    wantsName ? [...keys, cleanName, wantsPublic ? isPublic : undefined].filter((x) => x !== undefined)
      : [...keys, isPublic]);
  if (!row) throw new WritingError(404, '画布不存在');
  await auditWriting(db, actor, project, wantsName ? 'canvas.renamed' : 'canvas.visibility', request);
  return toRecord(row);
}

export async function deleteCanvas(db: Database, actor: Identity, project: string,
  canvasId: string, request: string): Promise<{ deleted: string }> {
  const keys = [actor.workspace_id, project];
  const result = await db.transaction(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      'SELECT id FROM story_canvases WHERE workspace_id = $1 AND project_id = $2 AND archived_at IS NULL ORDER BY id FOR UPDATE', keys);
    if (rows.length <= 1) throw new WritingError(400, '项目至少保留一个画布');
    const id = cleanText(canvasId, 80);
    const { rowCount } = await client.query(
      `UPDATE story_canvases SET archived_at = now(), is_public = false, updated_at = now()
       WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND archived_at IS NULL`, [...keys, id]);
    if (!rowCount) throw new WritingError(404, '画布不存在');
    return { deleted: id };
  });
  await auditWriting(db, actor, project, 'canvas.archived', request);
  return result;
}

/** 校验画布引用指向的结构化数据真实存在，返回节点标题与正文（画布只存引用，主数据仍在项目表）。 */
export async function resolveProjectRef(db: Queries, actor: Identity, project: string,
  ref: string): Promise<{ title: string; body: string; kind: 'entity' | 'shot' }> {
  if (ref.startsWith('entity:')) {
    const { rows: [row] } = await db.query<{ name: string; description: string }>(
      'SELECT name, description FROM story_production_entities WHERE workspace_id = $1 AND project_id = $2 AND id = $3',
      [actor.workspace_id, project, ref.slice('entity:'.length)]);
    if (!row) throw new WritingError(400, '引用的项目实体不存在');
    return { title: row.name, body: cleanText(row.description, 200), kind: 'entity' };
  }
  const [, boardId, indexText] = ref.split(':');
  const index = Number(indexText);
  const { rows: [revision] } = await db.query<{ scenes: unknown }>(
    'SELECT scenes FROM story_board_revisions WHERE workspace_id = $1 AND project_id = $2 AND id = $3',
    [actor.workspace_id, project, boardId]);
  if (!revision) throw new WritingError(400, '引用的分镜版本不存在');
  const scenes = typeof revision.scenes === 'string' ? JSON.parse(revision.scenes) as unknown : revision.scenes;
  const shots = Array.isArray(scenes)
    ? (scenes as Array<{ shots?: unknown }>).flatMap((scene) => Array.isArray(scene.shots) ? scene.shots : [])
    : [];
  const shot = Number.isInteger(index) && index >= 0 ? shots[index] as { description?: string } | undefined : undefined;
  if (!shot) throw new WritingError(400, '引用的镜头序号不存在');
  return { title: `第 ${index + 1} 镜`, body: cleanText(shot.description, 200), kind: 'shot' };
}

const clampCoord = (value: unknown, fallback: number): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(3900, Math.round(n))) : fallback;
};

/** F13-09 结构化 → 画布：把项目实体或镜头「发送到画布」，建立带引用的绑定节点（乐观锁 409）。 */
export async function bindToCanvas(db: Database, actor: Identity, project: string,
  input: { canvasId?: string; expectedRevision: number; source: string; title?: string; x?: unknown; y?: unknown },
  request: string): Promise<CanvasRecord> {
  const id = cleanText(input.canvasId, 80) || DEFAULT_CANVAS_ID;
  if (!ID_PATTERN.test(id)) throw new WritingError(400, '画布 ID 无效');
  if (!PROJECT_REF_PATTERN.test(input.source)) throw new WritingError(400, '画布绑定引用格式无效');
  const expected = input.expectedRevision;
  if (!Number.isInteger(expected) || expected < 0) throw new WritingError(400, '画布修订号无效');
  const ref = await resolveProjectRef(db, actor, project, input.source);
  const node: CanvasNode = ref.kind === 'entity'
    ? { id: 'b-' + randomUUID().slice(0, 8), x: clampCoord(input.x, 60), y: clampCoord(input.y, 60), w: 220,
        kind: 'image', label: 'From Project', title: cleanText(input.title, 160) || ref.title, dot: 'purple',
        body: ref.body || undefined, bind: input.source, status: '已绑定' }
    : { id: 'b-' + randomUUID().slice(0, 8), x: clampCoord(input.x, 60), y: clampCoord(input.y, 60), w: 220,
        kind: 'storyboard', label: 'From Storyboard', title: cleanText(input.title, 160) || ref.title, dot: 'blue',
        body: ref.body || undefined, bind: input.source, status: '已绑定' };
  const keys = [actor.workspace_id, project, id];
  const saved = await db.transaction(async (client) => {
    const { rows: [existing] } = await client.query<CanvasRow>(
      `SELECT id, name, revision, is_public, nodes_json, edges_json, created_at, updated_at
        FROM story_canvases WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND archived_at IS NULL FOR UPDATE`, keys);
    if (existing && existing.revision !== expected) throw new CanvasConflict(existing.revision);
    const nodes = existing ? parseJson<CanvasNode>(existing.nodes_json) : [];
    if (nodes.length >= MAX_CANVAS_NODES) throw new WritingError(400, `单画布最多 ${MAX_CANVAS_NODES} 个节点`);
    const next = [...nodes, node];
    if (!existing) {
      if (expected !== 0) throw new WritingError(404, '画布不存在');
      const { rows: [inserted] } = await client.query<CanvasRow>(
        `INSERT INTO story_canvases (workspace_id, project_id, id, name, revision, nodes_json, edges_json)
          VALUES ($1, $2, $3, $4, 1, $5::jsonb, '[]'::jsonb) ON CONFLICT DO NOTHING
          RETURNING id, name, revision, is_public, nodes_json, edges_json, created_at, updated_at`,
        [...keys, '主画布', JSON.stringify(next)]);
      if (inserted) return toRecord(inserted);
      const { rows: [rival] } = await client.query<CanvasRow>(
        'SELECT revision FROM story_canvases WHERE workspace_id = $1 AND project_id = $2 AND id = $3', keys);
      throw new CanvasConflict(rival?.revision ?? 1);
    }
    const { rows: [updated] } = await client.query<CanvasRow>(
      `UPDATE story_canvases SET nodes_json = $4::jsonb, revision = revision + 1, updated_at = now()
        WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND revision = $5
        RETURNING id, name, revision, is_public, nodes_json, edges_json, created_at, updated_at`,
      [...keys, JSON.stringify(next), expected]);
    if (!updated) {
      const { rows: [rival] } = await client.query<CanvasRow>(
        'SELECT revision FROM story_canvases WHERE workspace_id = $1 AND project_id = $2 AND id = $3', keys);
      throw new CanvasConflict(rival?.revision ?? expected + 1);
    }
    return toRecord(updated);
  });
  await auditWriting(db, actor, project, 'canvas.bound', request);
  return saved;
}

/** F13-09 画布 → 结构化：把画布结果「采纳回项目」，必须绑定到具体实体或镜头；重复采纳拒绝，未采纳保持探索中。 */
export async function adoptCanvasNode(db: Database, actor: Identity, project: string,
  input: { canvasId?: string; expectedRevision: number; node: string; target: string }, request: string): Promise<CanvasRecord> {
  const id = cleanText(input.canvasId, 80) || DEFAULT_CANVAS_ID;
  if (!ID_PATTERN.test(id)) throw new WritingError(400, '画布 ID 无效');
  if (!PROJECT_REF_PATTERN.test(input.target)) throw new WritingError(400, '采纳目标必须是项目实体或镜头引用');
  if (!input.node || !ID_PATTERN.test(input.node)) throw new WritingError(400, '画布节点 ID 无效');
  const expected = input.expectedRevision;
  if (!Number.isInteger(expected) || expected < 1) throw new WritingError(400, '画布修订号无效');
  await resolveProjectRef(db, actor, project, input.target);
  const keys = [actor.workspace_id, project, id];
  const saved = await db.transaction(async (client) => {
    const { rows: [existing] } = await client.query<CanvasRow>(
      `SELECT id, name, revision, is_public, nodes_json, edges_json, created_at, updated_at
        FROM story_canvases WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND archived_at IS NULL FOR UPDATE`, keys);
    if (!existing) throw new WritingError(404, '画布不存在');
    if (existing.revision !== expected) throw new CanvasConflict(existing.revision);
    const nodes = parseJson<CanvasNode>(existing.nodes_json);
    const target = nodes.find((item) => item.id === input.node);
    if (!target) throw new WritingError(400, '画布节点不存在');
    if (target.adopt) throw new WritingError(400, '该节点已采纳回项目，不能重复采纳');
    target.adopt = input.target;
    target.status = '已采纳';
    const { rows: [updated] } = await client.query<CanvasRow>(
      `UPDATE story_canvases SET nodes_json = $4::jsonb, revision = revision + 1, updated_at = now()
        WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND revision = $5
        RETURNING id, name, revision, is_public, nodes_json, edges_json, created_at, updated_at`,
      [...keys, JSON.stringify(nodes), expected]);
    if (!updated) {
      const { rows: [rival] } = await client.query<CanvasRow>(
        'SELECT revision FROM story_canvases WHERE workspace_id = $1 AND project_id = $2 AND id = $3', keys);
      throw new CanvasConflict(rival?.revision ?? expected + 1);
    }
    return toRecord(updated);
  });
  await auditWriting(db, actor, project, 'canvas.adopted', request);
  return saved;
}
