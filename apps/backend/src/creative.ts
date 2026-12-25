import { randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import type { Database, Queries } from './db.js';
import { auditWriting, writingText, WritingError } from './writing.js';

const scope = (actor: Identity, project: string) => [actor.workspace_id, project];
const json = (value: unknown) => JSON.stringify(value ?? []);

/* ---- 证据级故事圣经：人工确认内容受保护 ---- */

export async function bibleFacts(db: Queries, actor: Identity, project: string, category?: string) {
  const { rows } = await db.query(`SELECT id, category, statement, evidence, source_revision, confirmed_by, protected, created_at
    FROM story_bible_facts WHERE workspace_id = $1 AND project_id = $2 AND ($3::text IS NULL OR category = $3)
    ORDER BY protected DESC, created_at DESC, id LIMIT 200`, [...scope(actor, project), category ?? null]);
  return rows;
}

export async function addBibleFact(db: Database, actor: Identity, project: string, input: {
  category: string; statement: string; evidence?: string; sourceRevision?: string;
}, request: string) {
  const categories = ['character', 'location', 'prop', 'event', 'rule', 'tone'];
  if (!categories.includes(input.category)) throw new WritingError(400, '事实分类无效');
  const id = randomUUID();
  await db.query(`INSERT INTO story_bible_facts
    (workspace_id, project_id, id, category, statement, evidence, source_revision)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`,
  [...scope(actor, project), id, input.category, writingText(input.statement, 4000), input.evidence ?? '', input.sourceRevision ?? null]);
  await auditWriting(db, actor, project, 'bible.fact_added', request);
  return { id };
}

export async function confirmBibleFact(db: Database, actor: Identity, project: string, id: string, request: string) {
  const result = await db.query(`UPDATE story_bible_facts SET confirmed_by = $4, protected = true
    WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND protected = false`, [...scope(actor, project), id, actor.id]);
  if (!result.rowCount) throw new WritingError(409, '事实不存在或已受保护');
  await auditWriting(db, actor, project, 'bible.fact_confirmed', request);
  return { id, protected: true };
}

/** 受保护事实不可被覆写，原文修订可追溯。 */
export async function reviseBibleFact(db: Database, actor: Identity, project: string,
  id: string, statement: string, request: string) {
  const { rows: [fact] } = await db.query<{ protected: boolean }>(
    'SELECT protected FROM story_bible_facts WHERE workspace_id = $1 AND project_id = $2 AND id = $3', [...scope(actor, project), id]);
  if (!fact) throw new WritingError(404, '事实不存在');
  if (fact.protected) throw new WritingError(409, '人工确认内容受保护，请新增修订事实');
  await db.query('UPDATE story_bible_facts SET statement = $4 WHERE workspace_id = $1 AND project_id = $2 AND id = $3',
    [...scope(actor, project), id, writingText(statement, 4000)]);
  await auditWriting(db, actor, project, 'bible.fact_revised', request);
  return { id };
}

/* ---- 组合式提示词：不可变版本 ---- */

export async function promptVersions(db: Queries, actor: Identity, project: string, shotKey?: string) {
  const { rows } = await db.query(`SELECT id, shot_key, version, blocks_json, mentions_json, created_by, created_at
    FROM story_prompt_versions WHERE workspace_id = $1 AND project_id = $2 AND ($3::text IS NULL OR shot_key = $3)
    ORDER BY created_at DESC, id LIMIT 100`, [...scope(actor, project), shotKey ?? null]);
  return rows;
}

export async function savePromptVersion(db: Database, actor: Identity, project: string, input: {
  shotKey: string; blocks: unknown[]; mentions?: unknown[];
}, request: string) {
  return db.transaction(async (client) => {
    const keys = scope(actor, project);
    const shotKey = writingText(input.shotKey, 120);
    await client.query('SELECT id FROM story_projects WHERE workspace_id = $1 AND id = $2 FOR UPDATE', keys);
    const { rows: [last] } = await client.query<{ version: number }>(
      `SELECT COALESCE(max(version), 0) AS version FROM story_prompt_versions
        WHERE workspace_id = $1 AND project_id = $2 AND shot_key = $3`, [...keys, shotKey]);
    const id = randomUUID();
    await client.query(`INSERT INTO story_prompt_versions
      (workspace_id, project_id, id, shot_key, version, blocks_json, mentions_json, created_by)
      VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8)`,
    [...keys, id, shotKey.trim(), last.version + 1, json(input.blocks), json(input.mentions ?? []), actor.id]);
    await auditWriting(client, actor, project, 'prompt.version_saved', request);
    return { id, version: last.version + 1, immutable: true };
  });
}

/* ---- 角色声线槽与局部同步 ---- */

export async function voiceSlots(db: Queries, actor: Identity, project: string) {
  const { rows } = await db.query(`SELECT v.entity_id, e.name, v.voice_name, v.state, v.updated_at
    FROM story_voice_slots v JOIN story_production_entities e
      ON (e.workspace_id, e.project_id, e.id) = (v.workspace_id, v.project_id, v.entity_id)
    WHERE v.workspace_id = $1 AND v.project_id = $2 ORDER BY e.name`, scope(actor, project));
  return rows;
}

export async function bindVoice(db: Database, actor: Identity, project: string,
  entity: string, voiceName: string, request: string) {
  await db.query(`INSERT INTO story_voice_slots (workspace_id, project_id, entity_id, voice_name)
    VALUES ($1,$2,$3,$4) ON CONFLICT (workspace_id, project_id, entity_id)
    DO UPDATE SET voice_name = EXCLUDED.voice_name, state = 'pending', updated_at = now()`,
  [...scope(actor, project), entity, writingText(voiceName, 120)]);
  await auditWriting(db, actor, project, 'voice.bound', request);
  return { entity, state: 'pending' };
}

/** 逐句重做进入待审；局部同步只改变本轨状态，保留其他轨。 */
export async function localVoiceSync(db: Database, actor: Identity, project: string,
  entity: string, decision: 'redo' | 'adopt', request: string) {
  const state = decision === 'redo' ? 'review' : 'adopted';
  const result = await db.query(`UPDATE story_voice_slots SET state = $4, updated_at = now()
    WHERE workspace_id = $1 AND project_id = $2 AND entity_id = $3`, [...scope(actor, project), entity, state]);
  if (!result.rowCount) throw new WritingError(404, '声线槽不存在');
  await auditWriting(db, actor, project, `voice.${decision}`, request);
  return { entity, state, otherTracksChanged: false };
}

/* ---- 模板 Remix 与技能导入审核 ---- */

export async function templates(db: Queries, actor: Identity, project: string) {
  const { rows } = await db.query(`SELECT id, name, kind, content_json, remix_count, created_at
    FROM story_templates WHERE workspace_id = $1 AND project_id = $2 ORDER BY created_at DESC, id`, scope(actor, project));
  return rows;
}

export async function remixTemplate(db: Database, actor: Identity, project: string, id: string, request: string) {
  const result = await db.query(`UPDATE story_templates SET remix_count = remix_count + 1
    WHERE workspace_id = $1 AND project_id = $2 AND id = $3`, [...scope(actor, project), id]);
  if (!result.rowCount) throw new WritingError(404, '模板不存在');
  await auditWriting(db, actor, project, 'template.remixed', request);
  return { id, reused: true };
}

export async function skillReviews(db: Queries, actor: Identity, project: string) {
  const { rows } = await db.query(`SELECT id, name, submitted_by, state, decided_by, created_at
    FROM story_skill_reviews WHERE workspace_id = $1 AND project_id = $2 ORDER BY created_at DESC, id`, scope(actor, project));
  return rows;
}

export async function submitSkill(db: Database, actor: Identity, project: string, name: string, request: string) {
  const id = randomUUID();
  await db.query(`INSERT INTO story_skill_reviews (workspace_id, project_id, id, name, submitted_by)
    VALUES ($1,$2,$3,$4,$5)`, [...scope(actor, project), id, writingText(name, 120), actor.id]);
  await auditWriting(db, actor, project, 'skill.submitted', request);
  return { id, state: 'pending' };
}

export async function decideReview(db: Database, actor: Identity, project: string,
  id: string, decision: 'approved' | 'rejected', request: string) {
  const result = await db.query(`UPDATE story_skill_reviews SET state = $4, decided_by = $5
    WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND state = 'pending'`,
  [...scope(actor, project), id, decision, actor.id]);
  if (!result.rowCount) throw new WritingError(409, '审核项不存在或已处理');
  await auditWriting(db, actor, project, `skill.${decision}`, request);
  return { id, state: decision };
}

/* ---- Entity Lock 与风格墙 ---- */

export async function entityLocks(db: Queries, actor: Identity, project: string) {
  const { rows } = await db.query(`SELECT l.entity_id, e.name, e.kind, l.locked, l.style, l.updated_at
    FROM story_production_entities e LEFT JOIN story_entity_locks l
      ON (l.workspace_id, l.project_id, l.entity_id) = (e.workspace_id, e.project_id, e.id)
    WHERE e.workspace_id = $1 AND e.project_id = $2 ORDER BY e.kind, e.name`, scope(actor, project));
  return rows;
}

export async function toggleLock(db: Database, actor: Identity, project: string,
  entity: string, locked: boolean, style?: string, request?: string) {
  await db.query(`INSERT INTO story_entity_locks (workspace_id, project_id, entity_id, locked, style)
    VALUES ($1,$2,$3,$4,$5) ON CONFLICT (workspace_id, project_id, entity_id)
    DO UPDATE SET locked = EXCLUDED.locked, style = COALESCE(EXCLUDED.style, story_entity_locks.style), updated_at = now()`,
  [...scope(actor, project), entity, locked, style ?? null]);
  await auditWriting(db, actor, project, 'entity.lock_changed', request ?? 'workflow');
  return { entity, locked, configOnly: true };
}

/* ---- 导演 Agent 规划与人类拍板、MCP 只读注册表 ---- */

export async function agentPlans(db: Queries, actor: Identity, project: string) {
  const { rows } = await db.query(`SELECT id, goal, steps_json, state, approved_by, created_at
    FROM story_agent_plans WHERE workspace_id = $1 AND project_id = $2 ORDER BY created_at DESC, id LIMIT 50`, scope(actor, project));
  return rows;
}

export async function createAgentPlan(db: Database, actor: Identity, project: string,
  goal: string, steps: unknown[], request: string) {
  const id = randomUUID();
  await db.query(`INSERT INTO story_agent_plans (workspace_id, project_id, id, goal, steps_json, state)
    VALUES ($1,$2,$3,$4,$5::jsonb,'awaiting_approval')`,
  [...scope(actor, project), id, writingText(goal, 800), json(steps)]);
  await auditWriting(db, actor, project, 'agent.plan_created', request);
  return { id, state: 'awaiting_approval', approved: false };
}

export async function approvePlan(db: Database, actor: Identity, project: string,
  id: string, decision: 'approved' | 'rejected', request: string) {
  const result = await db.query(`UPDATE story_agent_plans SET state = $4, approved_by = $5
    WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND state = 'awaiting_approval'`,
  [...scope(actor, project), id, decision, actor.id]);
  if (!result.rowCount) throw new WritingError(409, '规划不存在或已拍板');
  await auditWriting(db, actor, project, `agent.${decision}`, request);
  return { id, state: decision, humanApproval: true };
}

export async function mcpTools(db: Queries, actor: Identity) {
  const { rows } = await db.query(`SELECT name, methods_json, read_only FROM story_mcp_tools
    WHERE workspace_id = $1 ORDER BY name`, [actor.workspace_id]);
  return rows;
}

/** MCP 只读试调用：不写业务数据、不创建任务、不扣费。 */
export async function callMcpTool(db: Queries, actor: Identity, project: string, name: string, method: string) {
  const { rows: [tool] } = await db.query<{ methods_json: unknown[]; read_only: boolean }>(
    'SELECT methods_json, read_only FROM story_mcp_tools WHERE workspace_id = $1 AND name = $2', [actor.workspace_id, name]);
  if (!tool) throw new WritingError(404, '工具未注册');
  if (!tool.read_only || !(tool.methods_json as string[]).includes(method)) throw new WritingError(403, '仅允许已注册的只读方法');
  const { rows: [count] } = await db.query<{ total: number }>(
    'SELECT count(*)::int AS total FROM story_episodes WHERE workspace_id = $1 AND project_id = $2', scope(actor, project));
  return { tool: name, method, readOnly: true, result: { episodes: count.total }, writes: 0 };
}
