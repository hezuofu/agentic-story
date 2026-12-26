import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { provisionAccount, sessionIdentity, startSession, type Identity } from '../backend/src/accounts.js';
import { embeddedDatabase, migrate, type Database } from '../backend/src/db.js';
import { createModelProfile, updateModelProfile } from '../backend/src/model-registry.js';
import { createProject } from '../backend/src/projects.js';
import { decideDraft, saveDraft } from '../backend/src/writing.js';
import { adoptBoard, createBoard, createEntity, createEpisode } from '../backend/src/production.js';
import { BaselineConflict, atomicAdoption, conflictDetail, continueStage, drafts, historyRead, impactList,
  localUpdate, readinessChecks, recordImpacts, refreshMerge, saveConflictDraft } from '../backend/src/workflow.js';
import { adoptTake, batches, confirmQuote, createQuote, quotePreview } from '../backend/src/quotes.js';
import { DeliveryBlocked, deliveryChecks, exportHistory, submitExport } from '../backend/src/delivery.js';
import { addBibleFact, agentPlans, approvePlan, bibleFacts, confirmBibleFact, createAgentPlan,
  entityLocks, mcpTools, promptVersions, reviseBibleFact, savePromptVersion, toggleLock } from '../backend/src/creative.js';

const script = '第一场 旧楼道\n林歌推开家门，看见桌上那封信。\n\n镜头跟随她穿过走廊。\n\n第二场 天台\n两人在夜色里对视，谁也没有开口。\n\n远处传来钟声。';
const req = 'workflow-test';
let db: Database;
let actor: Identity;

type Fixture = { project: string; episode: string; board: string; scriptRevision: string; baseline: string };

async function fixture(): Promise<Fixture> {
  const project = (await createProject(db, actor, `流程 ${randomUUID().slice(0, 8)}`, req)).id;
  await saveDraft(db, actor, project, 'script', script, req);
  const { rows: [draft] } = await db.query<{ id: string }>(
    `SELECT id FROM story_revisions WHERE workspace_id = $1 AND project_id = $2 AND kind = 'script' AND state = 'draft'
      ORDER BY created_at DESC, id LIMIT 1`, [actor.workspace_id, project]);
  await decideDraft(db, actor, project, 'script', draft.id, '', true, req);
  const episode = await createEpisode(db, actor, project, '第一集', req);
  const board = await createBoard(db, actor, project, episode, { seconds: 5 }, req);
  await adoptBoard(db, actor, project, episode, board, '', req);
  const { rows: [record] } = await db.query<{ config_baseline: string }>(
    'SELECT config_baseline FROM story_board_revisions WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4',
    [actor.workspace_id, project, episode, board]);
  return { project, episode, board, scriptRevision: draft.id, baseline: record.config_baseline };
}

const balance = async () => (await db.query<{ credit_balance: number }>(
  'SELECT credit_balance FROM story_workspaces WHERE id = $1', [actor.workspace_id])).rows[0].credit_balance;
const jobCount = async (project: string) => (await db.query<{ total: number }>(
  'SELECT count(*)::int AS total FROM story_generation_jobs WHERE workspace_id = $1 AND project_id = $2',
  [actor.workspace_id, project])).rows[0].total;
const resetBalance = (value: number) => db.query('UPDATE story_workspaces SET credit_balance = $2 WHERE id = $1', [actor.workspace_id, value]);

beforeAll(async () => {
  db = await embeddedDatabase('memory://');
  await migrate(db);
  await createModelProfile(db, { key: 'test-image', displayName: '测试图像模型', modality: 'image', providerModelId: 'test-image-1', isDefault: true }).catch(() => undefined); /* 注册表登记测试图像模型 */
  await provisionAccount(db, 'workflow@example.test', 'test-fixture-password');
  const token = await startSession(db, 'workflow@example.test', 'test-fixture-password');
  actor = (await sessionIdentity(db, token!))!;
});
afterAll(async () => { await db?.end(); });

describe('增量 1：制作检查与续做', () => {
  it('只读检查与继续制作不创建任务、不扣费', async () => {
    const f = await fixture();
    const before = { tasks: await jobCount(f.project), credits: await balance() };
    const readiness = await readinessChecks(db, actor, f.project);
    const next = await continueStage(db, actor, f.project);
    expect(readiness.checks.length).toBe(6);
    expect(readiness.summary.ready + readiness.summary.suggested + readiness.summary.missing).toBe(6);
    expect(readiness.checks.find((c) => c.key === 'config_baseline')?.state).toBe('已具备');
    expect(readiness.checks.find((c) => c.key === 'script_baseline')?.state).toBe('已具备');
    expect(next.path).toContain(`/projects/${f.project}`);
    expect({ tasks: await jobCount(f.project), credits: await balance() }).toEqual(before);
    expect(readiness.tasks).toBe(0);
  });

  it('缺少剧本时定位修复入口并标记缺失', async () => {
    const project = (await createProject(db, actor, '空项目', req)).id;
    const readiness = await readinessChecks(db, actor, project);
    const next = await continueStage(db, actor, project);
    expect(readiness.checks[0].state).toBe('缺失');
    expect(readiness.blockers.length).toBeGreaterThan(0);
    expect(next.stage).toBe('writing');
  });
});

describe('增量 2：双修订基线与更新中心', () => {
  it('拆镜自动绑定配置基线与稳定镜头标识，跨修订继承未变化镜头', async () => {
    const f = await fixture();
    const { rows: [first] } = await db.query<{ config_baseline: string; shot_keys: string[] }>(
      'SELECT config_baseline, shot_keys FROM story_board_revisions WHERE workspace_id = $1 AND project_id = $2 AND id = $3',
      [actor.workspace_id, f.project, f.board]);
    expect(first.config_baseline).toMatch(/^cfg-/);
    expect(first.shot_keys.length).toBeGreaterThan(1);
    expect(new Set(first.shot_keys).size).toBe(first.shot_keys.length);
    const second = await createBoard(db, actor, f.project, f.episode, { parent: f.board, inheritUnchangedMedia: true }, req);
    const { rows: [child] } = await db.query<{ config_baseline: string; shot_keys: string[] }>(
      'SELECT config_baseline, shot_keys FROM story_board_revisions WHERE workspace_id = $1 AND project_id = $2 AND id = $3',
      [actor.workspace_id, f.project, second]);
    expect(child.shot_keys).toEqual(first.shot_keys);
    expect(child.config_baseline).toBeTruthy();
  });

  it('旧草稿采用返回 409 且无部分写入', async () => {
    const f = await fixture();
    const conflict = await atomicAdoption(db, actor, f.project, {
      episode: f.episode, board: f.board, expected: 'stale-board',
      scriptRevision: 'rev-stale', configBaseline: 'cfg-stale', request: req,
    }).catch((error) => error);
    expect(conflict).toBeInstanceOf(BaselineConflict);
    expect((conflict as BaselineConflict).changes.length).toBe(3);
    const { rows: [episode] } = await db.query<{ adopted_board: string | null }>(
      'SELECT adopted_board FROM story_episodes WHERE workspace_id = $1 AND project_id = $2 AND id = $3',
      [actor.workspace_id, f.project, f.episode]);
    expect(episode.adopted_board).toBe(f.board);
    const { rows: audit } = await db.query(
      "SELECT action FROM story_audit_events WHERE workspace_id = $1 AND project_id = $2 AND action = 'board.adopted'",
      [actor.workspace_id, f.project]);
    expect(audit.length).toBe(1); // 仅首次采用，冲突事务未写入
  });

  it('基线一致时原子采用成功', async () => {
    const f = await fixture();
    const result = await atomicAdoption(db, actor, f.project, {
      episode: f.episode, board: f.board, expected: f.board,
      scriptRevision: f.scriptRevision, configBaseline: f.baseline, request: req,
    });
    expect(result.id).toBe(f.board);
    expect(result.configBaseline).toBe(f.baseline);
  });

  it('刷新合并与另存草稿保留冲突轨迹且不继承已采用素材', async () => {
    const f = await fixture();
    const detail = await conflictDetail(db, actor, f.project, f.episode, f.board);
    expect(detail.drafts).toBe(0);
    const saved = await saveConflictDraft(db, actor, f.project, f.episode, f.board, req);
    expect(saved.inheritedMedia).toBe(false);
    expect((await drafts(db, actor, f.project)).length).toBe(1);
    const merged = await refreshMerge(db, actor, f.project, f.episode, f.board, req);
    expect(merged.inheritedMedia).toBe(false);
    expect(merged.scriptRevision).toBe(f.scriptRevision);
    expect((await drafts(db, actor, f.project)).length).toBe(0);
    expect(await jobCount(f.project)).toBe(0);
  });

  it('影响列表只标记不覆盖，局部更新只改状态', async () => {
    const f = await fixture();
    await resetBalance(2480);
    const before = { tasks: await jobCount(f.project), credits: await balance() };
    const marked = await recordImpacts(db, actor, f.project,
      { event: 'script.rev-2', kind: 'script', revision: 'rev-2' },
      [{ targetKind: 'shot', targetId: '0', reason: '剧本场次变化' },
        { targetKind: 'shot', targetId: '1', newVersion: 'v2', reason: '角色参考图变化' }], req);
    expect(marked.created).toBe(2);
    const duplicate = await recordImpacts(db, actor, f.project,
      { event: 'script.rev-2', kind: 'script', revision: 'rev-2' },
      [{ targetKind: 'shot', targetId: '0', reason: '剧本场次变化' }], req);
    expect(duplicate).toEqual({ created: 0, duplicates: 1 });
    const list = await impactList(db, actor, f.project);
    expect(list.open).toBe(2);
    expect((await readinessChecks(db, actor, f.project)).checks.find((c) => c.key === 'upstream_changes')?.state).toBe('建议补充');
    const updated = await localUpdate(db, actor, f.project, list.items[0].id, 'defer', req);
    expect(updated).toMatchObject({ state: 'deferred', mediaChanged: false, jobsCreated: 0 });
    expect((await impactList(db, actor, f.project)).open).toBe(1);
    expect({ tasks: await jobCount(f.project), credits: await balance() }).toEqual(before);
  });

  it('历史回读给出稿件快照与镜头输入版本快照', async () => {
    const f = await fixture();
    const history = await historyRead(db, actor, f.project, f.scriptRevision);
    expect(history.script?.id).toBe(f.scriptRevision);
    expect(history.script?.body).toContain('第一场');
    expect(Array.isArray(history.shotInputs)).toBe(true);
  });
});

describe('增量 3：生成确认与候选管理', () => {
  it('生成入口显式选择的模型优先于注册表默认', async () => {
    const f = await fixture();
    /* 登记一个非默认图像模型，供生成入口选择 */
    const chosen = await createModelProfile(db, {
      key: `chosen-image-${randomUUID().slice(0, 8)}`, displayName: '入口选择图像模型',
      modality: 'image', providerModelId: 'chosen-image-1',
    });
    const preview = await quotePreview(db, actor, f.project,
      { episode: f.episode, board: f.board, shots: [0], kinds: ['image'], model: chosen.id, unitCredits: 16 });
    expect(preview.model).toBe('chosen-image-1');
    /* 未选择时使用注册表默认。 */
    const fallback = await quotePreview(db, actor, f.project,
      { episode: f.episode, board: f.board, shots: [0], kinds: ['image'], unitCredits: 16 });
    expect(fallback.model).toBe('test-image-1');
  });

  it('freezes one model version per modality and does not trust a client price', async () => {
    const f = await fixture();
    const image = await createModelProfile(db, { key: 'freeze-image', displayName: 'Freeze image', modality: 'image', providerModelId: 'freeze-i1' });
    const video = await createModelProfile(db, { key: 'freeze-video', displayName: 'Freeze video', modality: 'video', providerModelId: 'freeze-v1' });
    const input = { episode: f.episode, board: f.board, shots: [0], kinds: ['image', 'video'] as const };
    const quote = await createQuote(db, actor, f.project, { ...input, kinds: [...input.kinds],
      models: { image: image.id, video: video.id }, unitCredits: 1, priceKnown: false }, req);
    expect(quote).toMatchObject({ totalCredits: 32, priceKnown: true });
    await updateModelProfile(db, video.id, { providerModelId: 'freeze-v2' });
    await confirmQuote(db, actor, f.project, quote.id, 'idem-frozen', req);
    const { rows } = await db.query(`SELECT kind, model_id, model_version, model FROM story_generation_jobs
      WHERE workspace_id = $1 AND project_id = $2 ORDER BY kind`, [actor.workspace_id, f.project]);
    expect(rows).toEqual([
      { kind: 'image', model_id: image.id, model_version: 1, model: 'freeze-i1' },
      { kind: 'video', model_id: video.id, model_version: 1, model: 'freeze-v1' },
    ]);
    const next = await createQuote(db, actor, f.project, { ...input, kinds: ['image'], model: image.id }, req);
    await expect(confirmQuote(db, actor, f.project, next.id, 'idem-frozen', req)).rejects.toMatchObject({ status: 409 });
    const { rows: [ledger] } = await db.query('SELECT SUM(delta)::int AS total FROM story_credit_ledger WHERE workspace_id = $1', [actor.workspace_id]);
    expect(ledger.total).toBe(await balance());
  });

  it('拒绝未知、停用与模态不匹配的显式模型选择', async () => {
    const f = await fixture();
    await expect(quotePreview(db, actor, f.project,
      { episode: f.episode, board: f.board, shots: [0], kinds: ['image'], model: randomUUID(), unitCredits: 16 }))
      .rejects.toMatchObject({ status: 404 });
    await expect(quotePreview(db, actor, f.project,
      { episode: f.episode, board: f.board, shots: [0], kinds: ['image'], model: 'mdl-none', unitCredits: 16 }))
      .rejects.toMatchObject({ status: 404 });
    /* 图像模型用于视频生成 → 模态不匹配 */
    const { rows: [imageProfile] } = await db.query<{ id: string }>(
      "SELECT id FROM story_model_profiles WHERE modality = 'image' AND status = 'enabled' LIMIT 1");
    await expect(quotePreview(db, actor, f.project,
      { episode: f.episode, board: f.board, shots: [0], kinds: ['video'], model: imageProfile.id, unitCredits: 16 }))
      .rejects.toMatchObject({ status: 400 });
  });

  it('确认前无任务，确认后原子扣费并创建批次，重复确认返回原批次', async () => {
    const f = await fixture();
    await resetBalance(2480);
    const preview = await quotePreview(db, actor, f.project,
      { episode: f.episode, board: f.board, shots: [0, 1], kinds: ['image'], unitCredits: 16 });
    expect(preview.count).toBe(2);
    expect(preview.totalCredits).toBe(32);
    expect(await jobCount(f.project)).toBe(0);
    const quote = await createQuote(db, actor, f.project,
      { episode: f.episode, board: f.board, shots: [0, 1], kinds: ['image'], unitCredits: 16 }, req);
    expect(quote.state).toBe('pending');
    expect(await jobCount(f.project)).toBe(0);
    expect(await balance()).toBe(2480);
    const confirmed = await confirmQuote(db, actor, f.project, quote.id, 'idem-1', req);
    expect(confirmed.created).toBe(true);
    expect(confirmed.credits).toBe(2448);
    expect(confirmed.jobsCreated).toBe(2);
    expect(await jobCount(f.project)).toBe(2);
    expect((await batches(db, actor, f.project)).length).toBe(1);
    const again = await confirmQuote(db, actor, f.project, quote.id, 'idem-1', req);
    expect(again.created).toBe(false);
    expect(again.jobsCreated).toBe(0);
    expect(again.batch.id).toBe(confirmed.batch.id);
    expect(await balance()).toBe(2448);
    expect(await jobCount(f.project)).toBe(2);
  });

  it('余额不足不创建任务、不扣费；并发确认只有一个得到最后名额', async () => {
    const f = await fixture();
    await resetBalance(32);
    const makeQuote = () => createQuote(db, actor, f.project,
      { episode: f.episode, board: f.board, shots: [0, 1], kinds: ['image'], unitCredits: 16 }, req);
    const first = await makeQuote();
    const second = await makeQuote();
    // 嵌入式 PGlite 为单连接事务，按顺序竞争模拟两个客户端；独立 PostgreSQL 下另做真并发
    if (process.env.STORY_TEST_POSTGRES) {
      const results = await Promise.allSettled([
        confirmQuote(db, actor, f.project, first.id, 'race-a', req),
        confirmQuote(db, actor, f.project, second.id, 'race-b', req),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled').length).toBe(1);
      expect(results.filter((r) => r.status === 'rejected').length).toBe(1);
    } else {
      expect((await confirmQuote(db, actor, f.project, first.id, 'race-a', req)).created).toBe(true);
      await expect(confirmQuote(db, actor, f.project, second.id, 'race-b', req)).rejects.toMatchObject({ status: 402 });
    }
    expect(await balance()).toBe(0);
    expect(await jobCount(f.project)).toBe(2);
    const other = await createQuote(db, actor, f.project,
      { episode: f.episode, board: f.board, shots: [0], kinds: ['image'], unitCredits: 16 }, req);
    await expect(confirmQuote(db, actor, f.project, other.id, 'race-c', req)).rejects.toMatchObject({ status: 402 });
    expect(await jobCount(f.project)).toBe(2);
  });

  it('基线变化使报价作废并要求重新确认', async () => {
    const f = await fixture();
    await resetBalance(2480);
    const quote = await createQuote(db, actor, f.project,
      { episode: f.episode, board: f.board, shots: [0], kinds: ['image'] }, req);
    const changed = 'cfg-' + randomUUID().slice(0, 24);
    await db.query(`INSERT INTO story_config_baselines
      (workspace_id, project_id, id, episode_id, script_revision, aspect_ratio, visual_style)
      VALUES ($1,$2,$3,$4,$5,'9:16','cinematic')`,
    [actor.workspace_id, f.project, changed, f.episode, f.scriptRevision]);
    await db.query(`UPDATE story_board_revisions SET config_baseline = $4
      WHERE workspace_id = $1 AND project_id = $2 AND id = $3`, [actor.workspace_id, f.project, f.board, changed]);
    await expect(confirmQuote(db, actor, f.project, quote.id, 'idem-changed', req)).rejects.toThrow('基线已变化');
    expect(await jobCount(f.project)).toBe(0);
    expect(await balance()).toBe(2480);
  });

  it('每个镜头每种媒体类型仅一个采用版本', async () => {
    const f = await fixture();
    await resetBalance(2480);
    const assets: string[] = [];
    for (let i = 0; i < 2; i++) {
      const id = randomUUID();
      await db.query(`INSERT INTO story_media_assets (workspace_id, project_id, id, kind, name, version, mime_type, bytes, storage_key)
        VALUES ($1,$2,$3,'image','候选',1,'image/png',1024,$4)`, [actor.workspace_id, f.project, id, `key-${i}`]);
      await db.query(`INSERT INTO story_shot_media_candidates
        (workspace_id, project_id, episode_id, board_id, shot_index, asset_id, asset_version)
        VALUES ($1,$2,$3,$4,0,$5,1)`, [actor.workspace_id, f.project, f.episode, f.board, id]);
      assets.push(id);
    }
    const take = { episode: f.episode, board: f.board, shot: 0, kind: 'image' as const };
    await adoptTake(db, actor, f.project, { ...take, asset: assets[0], version: 1 }, req);
    const { rows: [afterFirst] } = await db.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM story_shot_media WHERE workspace_id = $1 AND project_id = $2 AND shot_index = 0 AND kind = 'image'`,
      [actor.workspace_id, f.project]);
    expect(afterFirst.total).toBe(1);
    const second = await adoptTake(db, actor, f.project, { ...take, asset: assets[1], version: 1 }, req);
    expect(second.unique).toBe(true);
    const { rows: [afterSecond] } = await db.query<{ total: number; asset_id: string }>(
      `SELECT count(*)::int AS total, min(asset_id) AS asset_id FROM story_shot_media
        WHERE workspace_id = $1 AND project_id = $2 AND shot_index = 0 AND kind = 'image'`, [actor.workspace_id, f.project]);
    expect(afterSecond.total).toBe(1);
    expect(afterSecond.asset_id).toBe(assets[1]);
  });
});

describe('增量 4：交付检查与可追溯导出', () => {
  it('缺失或越界轨道阻止提交，检查本身只读', async () => {
    const f = await fixture();
    const before = { tasks: await jobCount(f.project), credits: await balance() };
    const checks = await deliveryChecks(db, actor, f.project, f.episode);
    expect(checks.passed).toBe(false);
    expect(checks.blockers.length).toBeGreaterThan(0);
    await expect(submitExport(db, actor, f.project, { episode: f.episode }, req)).rejects.toBeInstanceOf(DeliveryBlocked);
    expect({ tasks: await jobCount(f.project), credits: await balance() }).toEqual(before);
  });

  it('通过检查后创建导出并记录固定输入版本快照', async () => {
    const f = await fixture();
    await resetBalance(2480);
    const { rows: [board] } = await db.query<{ scenes: { shots: unknown[] }[] }>(
      'SELECT scenes FROM story_board_revisions WHERE workspace_id = $1 AND project_id = $2 AND id = $3',
      [actor.workspace_id, f.project, f.board]);
    const shots = board.scenes.flatMap((scene) => scene.shots);
    const assets: { asset: string; version: number; start: number; duration: number }[] = [];
    for (let i = 0; i < shots.length; i++) {
      const id = randomUUID();
      await db.query(`INSERT INTO story_media_assets (workspace_id, project_id, id, kind, name, version, mime_type, bytes, storage_key)
        VALUES ($1,$2,$3,'video','画面',1,'video/mp4',2048,$4)`, [actor.workspace_id, f.project, id, `k-${i}`]);
      await db.query(`INSERT INTO story_shot_media (workspace_id, project_id, episode_id, board_id, shot_index, kind, asset_id, asset_version)
        VALUES ($1,$2,$3,$4,$5,'video',$6,1)`, [actor.workspace_id, f.project, f.episode, f.board, i, id]);
      assets.push({ asset: id, version: 1, start: 0, duration: 5 });
    }
    const timeline = randomUUID();
    await db.query(`INSERT INTO story_timelines (workspace_id, project_id, episode_id, id, tracks)
      VALUES ($1,$2,$3,$4,$5::jsonb)`,
    [actor.workspace_id, f.project, f.episode, timeline,
      JSON.stringify({ video: assets, audio: [], subtitles: [{ at: 0, duration: 5, text: '第一场' }] })]);
    await db.query('UPDATE story_episodes SET current_timeline = $4 WHERE workspace_id = $1 AND project_id = $2 AND id = $3',
      [actor.workspace_id, f.project, f.episode, timeline]);
    const checks = await deliveryChecks(db, actor, f.project, f.episode);
    expect(checks.passed).toBe(true);
    expect(checks.clips).toBe(shots.length);
    const exported = await submitExport(db, actor, f.project, { episode: f.episode }, req);
    expect(exported.created).toBe(true);
    expect(exported.inputSnapshot.assets).toBe(shots.length);
    expect(exported.inputSnapshot.scriptRevision).toBe(f.scriptRevision);
    const history = await exportHistory(db, actor, f.project);
    expect(history.length).toBe(1);
    expect((history[0] as { assets_json: unknown[] }).assets_json.length).toBe(shots.length);
    // 人为制造越界：新增待更新项后导出被阻止，allowStale 只豁免旧素材引用
    await recordImpacts(db, actor, f.project, { event: 'shot-media.changed', kind: 'shot_media' },
      [{ targetKind: 'shot', targetId: '0', reason: '视频采用变化' }], req);
    await expect(submitExport(db, actor, f.project, { episode: f.episode }, req)).rejects.toBeInstanceOf(DeliveryBlocked);
    const allowed = await submitExport(db, actor, f.project, { episode: f.episode, allowStale: true }, req);
    expect(allowed.exportId).toBe(exported.exportId);
  });
});

describe('增量 5：创作与复用扩展', () => {
  it('人工确认的故事圣经事实受保护，原文修订可追溯', async () => {
    const f = await fixture();
    const fact = await addBibleFact(db, actor, f.project,
      { category: 'character', statement: '林歌是旧楼道的住户', evidence: '第一场 第 2 行', sourceRevision: f.scriptRevision }, req);
    expect((await bibleFacts(db, actor, f.project)).length).toBe(1);
    await confirmBibleFact(db, actor, f.project, fact.id, req);
    await expect(reviseBibleFact(db, actor, f.project, fact.id, '改写为旁白', req)).rejects.toThrow('受保护');
    const { rows: [stored] } = await db.query<{ statement: string; protected: boolean }>(
      'SELECT statement, protected FROM story_bible_facts WHERE workspace_id = $1 AND project_id = $2 AND id = $3',
      [actor.workspace_id, f.project, fact.id]);
    expect(stored.protected).toBe(true);
    expect(stored.statement).toBe('林歌是旧楼道的住户');
  });

  it('提示词版本不可变且递增，实体锁定与 Agent 拍板有人工边界', async () => {
    const f = await fixture();
    const first = await savePromptVersion(db, actor, f.project,
      { shotKey: 'shot-0', blocks: [{ type: 'text', value: '近景' }], mentions: ['@林歌'] }, req);
    const second = await savePromptVersion(db, actor, f.project,
      { shotKey: 'shot-0', blocks: [{ type: 'text', value: '远景' }] }, req);
    expect(second.version).toBe(first.version + 1);
    expect(second.immutable).toBe(true);
    expect((await promptVersions(db, actor, f.project, 'shot-0')).length).toBe(2);
    const entity = await createEntity(db, actor, f.project, 'character', '林歌', '女主角', req);
    await toggleLock(db, actor, f.project, entity, true, 'cinematic', req);
    expect((await entityLocks(db, actor, f.project)).find((x) => x.entity_id === entity)).toMatchObject({ locked: true });
    const plan = await createAgentPlan(db, actor, f.project, '生成第一集分镜', ['检查缺项', '拟定批次'], req);
    expect(plan.approved).toBe(false);
    expect((await agentPlans(db, actor, f.project))[0]).toMatchObject({ state: 'awaiting_approval' });
    expect((await approvePlan(db, actor, f.project, plan.id, 'approved', req)).humanApproval).toBe(true);
    const tools = await mcpTools(db, actor);
    expect(Array.isArray(tools)).toBe(true);
  });
});
