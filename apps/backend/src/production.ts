import { randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import type { Database, Queries } from './db.js';
import { auditWriting, WritingError, writingText } from './writing.js';
import { ensureConfigBaseline } from './workflow.js';

export type Shot = { description: string; seconds: number; framing: string; angle: string; movement: string; dialogue: string;
  sound: string; prompt: string; negativePrompt: string; entities: string[] };
export type Scene = { title: string; source: string; shots: Shot[] };
export type ShotStructureEdit = { action: 'add'; scene: number; description: unknown; seconds: number }
  | { action: 'up' | 'down' | 'remove'; shot: number };
export type Board = { id: string; script_revision: string; parent_id: string | null; scenes: Scene[]; created_at: Date };
export type Episode = { id: string; number: number; title: string; adopted_board: string | null; current_script: string | null };
export const entityKinds = { character: '人物', location: '地点', prop: '道具', look: '造型' } as const;

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new WritingError(400, '分镜结构无效');
  return value as Record<string, unknown>;
}

function optionalText(value: unknown, limit: number) {
  return value == null || value === '' ? '' : writingText(value, limit);
}

export function parseScenes(value: unknown): Scene[] {
  if (!Array.isArray(value) || !value.length || value.length > 100) throw new WritingError(400, '场次须在 1 到 100 之间');
  let totalShots = 0;
  return value.map((item: unknown) => {
    const data = object(item);
    if (!Array.isArray(data.shots) || !data.shots.length) throw new WritingError(400, '每个场次至少包含一个镜头');
    totalShots += data.shots.length;
    if (totalShots > 250) throw new WritingError(400, '一个版本最多包含 250 个镜头');
    return { title: writingText(data.title, 160), source: optionalText(data.source, 100_000), shots: data.shots.map((input: unknown) => {
      const shot = object(input);
      if (typeof shot.seconds !== 'number' || !Number.isFinite(shot.seconds) || shot.seconds < 1 || shot.seconds > 60) {
        throw new WritingError(400, '单镜时长须在 1 到 60 秒之间');
      }
      const ids = shot.entities ?? [];
      if (!Array.isArray(ids) || ids.length > 20) throw new WritingError(400, '每镜最多绑定 20 个实体');
      return { description: writingText(shot.description, 4000), seconds: shot.seconds, framing: optionalText(shot.framing, 80),
        angle: optionalText(shot.angle, 80), movement: optionalText(shot.movement, 120), dialogue: optionalText(shot.dialogue, 4000),
        sound: optionalText(shot.sound, 1000), prompt: optionalText(shot.prompt, 4000), negativePrompt: optionalText(shot.negativePrompt, 1000),
        entities: [...new Set(ids.map((id: unknown) => writingText(id, 80)))] };
    }) };
  });
}

export function editShotStructure(original: Scene[], edit: ShotStructureEdit) {
  const scenes = original.map((scene) => ({ ...scene, shots: [...scene.shots] }));
  let index: number;
  if (edit.action === 'add') {
    const scene = scenes[edit.scene];
    if (!scene) throw new WritingError(404, '场次不存在');
    index = scenes.slice(0, edit.scene).reduce((sum, item) => sum + item.shots.length, scene.shots.length);
    scene.shots.push({ description: writingText(edit.description, 4000), seconds: edit.seconds, framing: '', angle: '',
      movement: '', dialogue: '', sound: '', prompt: '', negativePrompt: '', entities: [] });
  } else {
    let start = 0;
    const scene = scenes.find((item) => {
      if (edit.shot >= start && edit.shot < start + item.shots.length) return true;
      start += item.shots.length;
      return false;
    });
    if (!scene) throw new WritingError(404, '镜头不存在');
    const local = edit.shot - start;
    if (edit.action === 'remove') {
      if (scene.shots.length === 1) throw new WritingError(409, '每个场次至少保留一个镜头');
      scene.shots.splice(local, 1);
      index = start + Math.min(local, scene.shots.length - 1);
    } else {
      const target = local + (edit.action === 'up' ? -1 : 1);
      if (target < 0 || target >= scene.shots.length) throw new WritingError(409, '镜头只能在当前场次内移动');
      [scene.shots[local], scene.shots[target]] = [scene.shots[target], scene.shots[local]];
      index = start + target;
    }
  }
  return { scenes: parseScenes(scenes), index };
}

const sceneHeading = /^(?:INT\.|EXT\.|INT\/EXT\.|I\/E\.|第[一二三四五六七八九十百0-9]+[场幕]|场景\s*[0-9]+|#{1,3}\s)/i;

export function scriptSections(text: string) {
  const grouped: Array<{ title: string; lines: string[] }> = [];
  let current = { title: '第一场', lines: [] as string[] };
  for (const line of text.split(/\r?\n/)) {
    if (sceneHeading.test(line.trim())) {
      if (current.lines.some((item) => item.trim())) grouped.push(current);
      current = { title: line.trim().slice(0, 160), lines: [line] };
    } else current.lines.push(line);
  }
  if (current.lines.some((item) => item.trim())) grouped.push(current);
  return grouped.map(({ title, lines }) => ({ title, text: lines.join('\n').trim() }));
}

export function splitScript(text: string, seconds: number) {
  return parseScenes(scriptSections(text).map(({ title, text: source }) => {
    const beats = source.split(/\n\s*\n/).flatMap((paragraph) => paragraph.match(/[\s\S]{1,2000}/gu) ?? []);
    return { title, source, shots: beats.map((beat) => ({ description: beat, seconds, prompt: beat })) };
  }));
}

export async function productionData(db: Queries, actor: Identity, project: string) {
  const keys = [actor.workspace_id, project];
  const { rows: episodes } = await db.query<Episode>(`SELECT id, number, title, adopted_board, current_script FROM story_episodes
    WHERE workspace_id = $1 AND project_id = $2 ORDER BY number`, keys);
  const { rows: entities } = await db.query<{ id: string; kind: keyof typeof entityKinds; name: string; description: string }>(`SELECT id, kind, name, description
    FROM story_production_entities WHERE workspace_id = $1 AND project_id = $2 ORDER BY kind, name`, keys);
  const { rows: [script] } = await db.query<{ current_revision: string | null }>(`SELECT current_revision FROM story_documents
    WHERE workspace_id = $1 AND project_id = $2 AND kind = 'script'`, keys);
  return { episodes, entities, scriptRevision: script?.current_revision ?? null };
}

export async function createEpisode(db: Database, actor: Identity, project: string, title: string, request: string) {
  const id = randomUUID();
  await db.transaction(async (client) => {
    const keys = [actor.workspace_id, project];
    await client.query('SELECT id FROM story_projects WHERE workspace_id = $1 AND id = $2 FOR UPDATE', keys);
    await client.query(`INSERT INTO story_episodes (workspace_id, project_id, id, number, title)
      SELECT $1, $2, $3, COALESCE(max(number), 0) + 1, $4 FROM story_episodes WHERE workspace_id = $1 AND project_id = $2`, [...keys, id, title]);
    await auditWriting(client, actor, project, 'episode.created', request);
  });
  return id;
}

export async function createEntity(db: Database, actor: Identity, project: string, kind: string, name: string, description: string, request: string) {
  if (!Object.hasOwn(entityKinds, kind)) throw new WritingError(400, '实体类型无效');
  return db.transaction(async (client) => {
    const id = randomUUID();
    const result = await client.query(`INSERT INTO story_production_entities (workspace_id, project_id, id, kind, name, description)
      VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (workspace_id, project_id, kind, name) DO NOTHING`, [actor.workspace_id, project, id, kind, name, description]);
    if (!result.rowCount) throw new WritingError(409, '制作实体已存在');
    await auditWriting(client, actor, project, 'entity.created', request);
    return id;
  });
}

export async function episodeBoards(db: Queries, actor: Identity, project: string, episode: string) {
  const keys = [actor.workspace_id, project, episode];
  const { rows: [record] } = await db.query<Episode>(`SELECT id, number, title, adopted_board, current_script FROM story_episodes
    WHERE workspace_id = $1 AND project_id = $2 AND id = $3`, keys);
  if (!record) throw new WritingError(404, '剧集不存在');
  const { rows: boards } = await db.query<Board>(`SELECT id, script_revision, parent_id, created_at, scenes FROM story_board_revisions
    WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3
    ORDER BY (id = $4) DESC NULLS LAST, created_at DESC, id LIMIT 25`, [...keys, record.adopted_board]);
  return { episode: record, boards };
}

export async function requireAdoptedShot(db: Queries, scope: string[], board: string, shot: number, lock = false) {
  const { rows: [record] } = await db.query<{ adopted_board: string | null }>(`SELECT adopted_board FROM story_episodes
    WHERE workspace_id = $1 AND project_id = $2 AND id = $3${lock ? ' FOR UPDATE' : ''}`, scope);
  if (!record) throw new WritingError(404, '剧集不存在');
  if (record.adopted_board === board) {
    const { rows: [revision] } = await db.query<{ scenes: Scene[] }>(`SELECT scenes FROM story_board_revisions
      WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4`, [...scope, board]);
    if (Number.isInteger(shot) && shot >= 0 && revision?.scenes.flatMap((scene) => scene.shots)[shot]) return;
  }
  throw new WritingError(409, '请刷新并选择已采用分镜中的镜头');
}

export async function createBoard(db: Database, actor: Identity, project: string, episode: string,
  input: { parent?: string; scenes?: Scene[]; seconds?: number; inheritUnchangedMedia?: boolean }, request: string) {
  return db.transaction(async (client) => {
    const keys = [actor.workspace_id, project, episode];
    const { rows: [found] } = await client.query('SELECT id FROM story_episodes WHERE workspace_id = $1 AND project_id = $2 AND id = $3', keys);
    if (!found) throw new WritingError(404, '剧集不存在');
    const { rows: [source] } = input.parent ? await client.query<{ id: string; body: string; scenes?: Scene[] }>(`SELECT r.id, r.body, b.scenes FROM story_board_revisions b
      JOIN story_revisions r ON r.id = b.script_revision WHERE b.workspace_id = $1 AND b.project_id = $2 AND b.episode_id = $3 AND b.id = $4`, [...keys, input.parent])
      : await client.query<{ id: string; body: string; scenes?: Scene[] }>(`SELECT r.id, r.body FROM story_episodes ep
        LEFT JOIN story_documents d ON d.workspace_id = ep.workspace_id AND d.project_id = ep.project_id AND d.kind = 'script'
        JOIN story_revisions r ON r.id = COALESCE(ep.current_script, d.current_revision)
        WHERE ep.workspace_id = $1 AND ep.project_id = $2 AND ep.id = $3`, keys);
    if (!source) throw new WritingError(409, '请先采用剧本或选择有效的分镜版本');
    const scenes = input.scenes ?? splitScript(source.body, input.seconds ?? 5);
    const refs = [...new Set(scenes.flatMap((scene) => scene.shots.flatMap((shot) => shot.entities)))];
    if (refs.length) {
      const result = await client.query(`SELECT id FROM story_production_entities
        WHERE workspace_id = $1 AND project_id = $2 AND id = ANY($3::text[])`, [actor.workspace_id, project, refs]);
      if (result.rows.length !== refs.length) throw new WritingError(400, '分镜包含其他项目的实体或无效实体');
    }
    const id = randomUUID();
    await client.query(`INSERT INTO story_board_revisions (workspace_id, project_id, episode_id, id, script_revision, parent_id, scenes)
      VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`, [...keys, id, source.id, input.parent ?? null, JSON.stringify(scenes)]);
    // 制作配置基线与跨修订稳定镜头标识：未变化的镜头沿用父版本 key，避免重排后串镜
    const { rows: [parentBoard] } = await client.query<{ shot_keys: string[]; scenes: Scene[] }>(
      `SELECT shot_keys, scenes FROM story_board_revisions
        WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4`, [...keys, input.parent ?? '']);
    const before = (parentBoard?.scenes ?? []).flatMap((scene) => scene.shots);
    const shotKeys = scenes.flatMap((scene) => scene.shots).map((shot, index) => {
      const previous = before[index];
      return previous && parentBoard?.shot_keys?.[index] &&
        (Object.keys(shot) as (keyof Shot)[]).every((field) => JSON.stringify(shot[field]) === JSON.stringify(previous[field]))
        ? parentBoard.shot_keys[index] : `sk-${randomUUID().slice(0, 12)}`;
    });
    const baseline = await ensureConfigBaseline(client, actor, project, episode, source.id, request);
    await client.query(`UPDATE story_board_revisions SET config_baseline = $4, shot_keys = $5::jsonb
      WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $6`,
    [...keys, baseline, JSON.stringify(shotKeys), id]);
    if (input.inheritUnchangedMedia && input.parent && source.scenes) {
      const previous = source.scenes.flatMap((scene) => scene.shots);
      const next = scenes.flatMap((scene) => scene.shots);
      const unchanged = next.flatMap((shot, index) => {
        const before = previous[index];
        return before && (Object.keys(shot) as (keyof Shot)[]).every((field) => JSON.stringify(shot[field]) === JSON.stringify(before[field])) ? [index] : [];
      });
      if (unchanged.length) await client.query(`INSERT INTO story_shot_media
        (workspace_id, project_id, episode_id, board_id, shot_index, kind, asset_id, asset_version)
        SELECT workspace_id, project_id, episode_id, $4, shot_index, kind, asset_id, asset_version FROM story_shot_media
        WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND board_id = $5 AND shot_index = ANY($6::int[])`,
      [...keys, id, input.parent, unchanged]);
    }
    for (const ref of refs) await client.query(`INSERT INTO story_board_entity_refs (workspace_id, project_id, episode_id, revision_id, entity_id)
      VALUES ($1, $2, $3, $4, $5)`, [...keys, id, ref]);
    await auditWriting(client, actor, project, 'board.created', request);
    return id;
  });
}

export async function adoptBoard(db: Database, actor: Identity, project: string, episode: string, id: string, expected: string, request: string) {
  await db.transaction(async (client) => {
    const result = await client.query(`UPDATE story_episodes e SET adopted_board = $4
      WHERE e.workspace_id = $1 AND e.project_id = $2 AND e.id = $3 AND COALESCE(e.adopted_board, '') = $5
      AND EXISTS (SELECT 1 FROM story_board_revisions b WHERE b.workspace_id = $1 AND b.project_id = $2 AND b.episode_id = $3 AND b.id = $4)`,
    [actor.workspace_id, project, episode, id, expected]);
    if (!result.rowCount) throw new WritingError(409, '当前分镜已变化或版本不存在');
    await auditWriting(client, actor, project, 'board.adopted', request);
  });
}
