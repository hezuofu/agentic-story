import { randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import type { Database, Queries } from './db.js';
import { WritingError, writingText } from './writing.js';

/** 业务示例数据的真实数据库种子：技能目录、社区展示作品、商品与订单、积分流水。
 *  每个工作区仅播种一次；所有页面读取均走同一工作区的数据库记录，不再依赖前端硬编码数组。 */

const CATEGORIES = [
  'Short Dramas & Comics', 'Filmmaking', 'Anime & Gaming', 'Commercials',
  'Creator Content', 'Effects', 'Music Videos',
];

const SKILLS = [
  { id: 's-impact', name: 'Impact Frame', category: 'Effects', description: '生成强冲击力的定格与特效帧。', tag: '视觉冲击', featured: false },
  { id: 's-dialogue', name: 'Dialogue Scene Direction', category: 'Filmmaking', description: '为对白场景设计走位、视线与镜头切换。', tag: '对白调度', featured: false },
  { id: 's-hook', name: 'AI Comic Drama Opening Hook Design', category: 'Short Dramas & Comics', description: '为同一故事序列产出 3 个可制作开场：前 3 秒画面、后 10 秒分镜、第 5 秒悬念问题与回切主线切点。', tag: '短剧开场', featured: true },
  { id: 's-costume', name: 'AI Comic Drama Character Costume Design', category: 'Short Dramas & Comics', description: '基于已有角色图设计或改换服装，保持角色身份与构图稳定。', tag: '服装设计', featured: true },
  { id: 's-world', name: 'Comic Drama Scene & World Design', category: 'Short Dramas & Comics', description: '统一场景环境、光线与道具风格，输出可复用的场景设定。', tag: '场景设定', featured: false },
  { id: 's-anime', name: 'Anime Key Visual', category: 'Anime & Gaming', description: '二次元主视觉与角色立绘风格统一。', tag: '主视觉', featured: false },
  { id: 's-ad', name: 'Product Hook 3s', category: 'Commercials', description: '三秒抓注意力的商品开场。', tag: '广告', featured: false },
  { id: 's-storyboard', name: 'Drama Script to Storyboard', category: 'Short Dramas & Comics', description: '把剧本按叙事节拍转成可制作镜头表，保留事件、对白与空间连续性。', tag: '剧本拆镜', featured: true },
  { id: 's-casting', name: 'Casting Director & Character Sheet', category: 'Short Dramas & Comics', description: '从剧本识别角色、合并别名、排序角色并补全视觉细节。', tag: '角色表', featured: false },
  { id: 's-local', name: 'Script Localization', category: 'Short Dramas & Comics', description: '按目标受众与语种改编对白节奏，保留包袱与情绪落点。', tag: '本地化', featured: false },
];

const WORKS = [
  { id: 'w1', tab: 'Canvas', title: 'FIRST SHOT · 短片创作赛', height: 210, span: 2, synopsis: '社区短片创作赛精选案例：开场定格与转场节奏参考。' },
  { id: 'w2', tab: 'Canvas', title: 'Return to Leave My Beast Husb...', height: 168, span: 1, synopsis: '无限画布上的角色设定与概念分镜实验。' },
  { id: 'w3', tab: 'Canvas', title: 'The Genius Heiress Is Back', height: 168, span: 1, synopsis: '反转叙事分镜与强钩子开场参考。' },
  { id: 'w4', tab: 'Canvas', title: 'Product Concept Showcase', height: 260, span: 1, synopsis: '商品概念视觉与多方案比选画布。' },
  { id: 'w5', tab: 'Discovery', title: 'Sculpture Comes to Life', height: 150, span: 1, synopsis: '材质与光影参考作品。' },
  { id: 'w6', tab: 'Discovery', title: 'The Milk Mystery 2.5', height: 150, span: 1, synopsis: '趣味剧情短片参考。' },
  { id: 'w7', tab: 'Discovery', title: 'Dress-up Doll', height: 150, span: 1, synopsis: '角色服装变体一致性参考。' },
  { id: 'w8', tab: 'Discovery', title: 'Amber, Reimagined', height: 150, span: 1, synopsis: '风格重绘与色彩设计参考。' },
  { id: 'w9', tab: 'Discovery', title: '3D Animated Poster', height: 150, span: 1, synopsis: '三维预演与海报构图参考。' },
  { id: 'w10', tab: 'Discovery', title: 'Telekinetic object retrieval', height: 150, span: 1, synopsis: '特效镜头与运动轨迹参考。' },
  { id: 'w11', tab: 'Short Drama', title: 'God`s Recommendation', height: 150, span: 1, synopsis: '竖屏短剧开场节奏参考。' },
  { id: 'w12', tab: 'Short Drama', title: 'Italian Dining Vlog', height: 150, span: 1, synopsis: '生活化对白与镜头调度参考。' },
  { id: 'w13', tab: 'Short Drama', title: 'A Light Left On Late at Night', height: 150, span: 1, synopsis: '氛围光与悬念尾帧参考。' },
  { id: 'w14', tab: 'Short Drama', title: 'Wes Anderson-style red wine', height: 150, span: 1, synopsis: '对称构图与色调统一参考。' },
  { id: 'w15', tab: 'Marketing', title: 'Beat-synced dancing', height: 150, span: 1, synopsis: '卡点剪辑与节奏转场参考。' },
  { id: 'w16', tab: 'Marketing', title: 'Clean Magic', height: 150, span: 1, synopsis: '品牌特效与产品卖点展示。' },
  { id: 'w17', tab: 'Marketing', title: 'TV Commercial for Home Bedding', height: 150, span: 1, synopsis: '三秒商品钩子与场景化表达。' },
  { id: 'w18', tab: 'Marketing', title: 'Retro Collage VFX Reel', height: 150, span: 1, synopsis: '复古拼贴视觉特效合集。' },
];

const PACKAGES = [
  { id: 'flash-light', kind: 'flash', name: 'Light Experience', amount: '600', unit: 'seconds', price: '¥49', original_price: '¥95', tag: 'Special Offer', description: 'Flash Model Exclusive Boost Pack, Fast Video Generation', valid: '30 days' },
  { id: 'flash-daily', kind: 'flash', name: 'Daily Creation', amount: '800', unit: 'seconds', price: '¥56', original_price: '¥69', tag: 'Hot Sale', description: 'Flash Model Exclusive Boost Pack, Fast Video Generation', valid: '30 days' },
  { id: 'flash-high', kind: 'flash', name: 'High-frequency Creation', amount: '1,500', unit: 'seconds', price: '¥91', original_price: '¥266', tag: 'Save Now', description: 'Flash Model Exclusive Boost Pack, Fast Video Generation', valid: '30 days' },
  { id: 'flash-reserve', kind: 'flash', name: 'Work Reserve', amount: '3,000', unit: 'seconds', price: '¥140', original_price: '¥525', tag: 'Great Value Pack', description: 'Flash Model Exclusive Boost Pack, Fast Video Generation', valid: '60 days' },
  { id: 'general-daily', kind: 'general', name: 'Daily Creation', credits: '1,500', price: '¥ 50', description: 'General Credits, Used for All Model Generation' },
  { id: 'general-heavy', kind: 'general', name: 'Heavy Creation', credits: '2,000', price: '¥ 100', description: 'General Credits, Used for All Model Generation' },
  { id: 'general-carefree', kind: 'general', name: 'Carefree Work', credits: '3,000', price: '¥ 135', description: 'General Credits, Used for All Model Generation' },
  { id: 'general-bestseller', kind: 'general', name: 'Bestseller', credits: '5,000', price: '¥ 200', description: 'General Credits, Used for All Model Generation' },
  { id: 'agnes-taste', kind: 'agnes', name: 'Taste Pack', credits: '1,200', price: '¥ 56', original_price: '¥119', valid: '30 days', description: 'Agnes 模型专属积分' },
  { id: 'agnes-advanced', kind: 'agnes', name: 'Advanced Pack', credits: '1,600', price: '¥ 70', original_price: '¥154', valid: '30 days', description: 'Agnes 模型专属积分' },
  { id: 'agnes-professional', kind: 'agnes', name: 'Professional Pack', credits: '3,000', price: '¥ 126', original_price: '¥280', valid: '30 days', tag: 'Recommended', description: 'Agnes 模型专属积分' },
  { id: 'agnes-flagship', kind: 'agnes', name: 'Flagship Pack', credits: '6,000', price: '¥ 210', original_price: '¥581', valid: '60 days', tag: 'Great Value', description: 'Agnes 模型专属积分' },
  { id: 'sub-basic', kind: 'subscription', name: '基础版', price: '¥ 99 / 月', description: '每月 2,000 积分 · 单人' },
  { id: 'sub-pro', kind: 'subscription', name: '专业版', price: '¥ 299 / 月', description: '每月 8,000 积分 · 3 人协作' },
  { id: 'sub-team', kind: 'subscription', name: '团队版', price: '¥ 899 / 月', description: '每月 30,000 积分 · 无限成员' },
  { id: 'upgrade-basic', kind: 'upgrade', name: 'BASIC', price: '¥ 859', original_price: '¥948', off: '35.9% off', tag: 'Recommended', meta: { unit: '/year', monthly: '1,500', flash: '+600 s', parallel: '8', speed: '≈375 videos/mo', unitPrice: '0.0477' } },
  { id: 'upgrade-standard', kind: 'upgrade', name: 'STANDARD', price: '¥ 1999', original_price: '¥2388', off: '12.8% off', meta: { unit: '/year', monthly: '4,000', flash: '+1,500 s', parallel: '12', speed: '≈1000 videos/mo', unitPrice: '0.0416' } },
  { id: 'upgrade-premier', kind: 'upgrade', name: 'PREMIER', price: '¥ 6999', original_price: '¥8988', off: '22.2% off', meta: { unit: '/year', monthly: '15,000', flash: '+3,000 s', parallel: '30', speed: '≈3750 videos/mo', unitPrice: '0.0389' } },
  { id: 'upgrade-ultra', kind: 'upgrade', name: 'ULTRA', price: '¥ 9999', original_price: '¥15588', off: '35.9% off', meta: { unit: '/year', monthly: '28,000', flash: '+5,000 s', parallel: '50', speed: '≈7000 videos/mo', unitPrice: '0.0298' } },
];

const ACCOUNTING: Record<string, [grantCredits: number, priceMinor: number]> = {
  'general-daily': [1500, 5000], 'general-heavy': [2000, 10000],
  'general-carefree': [3000, 13500], 'general-bestseller': [5000, 20000],
  'sub-basic': [2000, 9900], 'sub-pro': [8000, 29900], 'sub-team': [30000, 89900],
  'upgrade-basic': [1500, 85900], 'upgrade-standard': [4000, 199900],
  'upgrade-premier': [15000, 699900], 'upgrade-ultra': [28000, 999900],
};

const PROJECT_TEMPLATES = [
  { id: 'tpl-ink-wash', name: '国风水墨动态漫', kind: 'style', description: '分镜节奏与古风材质统一，适合仙侠与志怪', uses: 312, tag: '风格模板' },
  { id: 'tpl-turnaround', name: '三视图角色设定', kind: 'character', description: '正面 / 侧面 / 背面 + 表情与服装变体', uses: 248, tag: '资产模板' },
  { id: 'tpl-reverse-hook', name: '反转短剧开场', kind: 'structure', description: '前 3 秒钩子 + 第 5 秒悬念 + 回切主线', uses: 196, tag: '叙事模板' },
  { id: 'tpl-three-stage', name: '三段式漫剧流水线', kind: 'structure', description: '剧本大纲 → 资产库 → 分集视频标准流程', uses: 154, tag: '流程模板' },
];

export async function ensureBusinessSeed(client: Queries, workspace: string, project?: string): Promise<void> {
  if (project) {
    const tpl = await client.query('SELECT 1 FROM story_templates WHERE workspace_id = $1 AND project_id = $2 LIMIT 1', [workspace, project]);
    if (!tpl.rowCount) {
      for (const t of PROJECT_TEMPLATES) {
        await client.query(`INSERT INTO story_templates (workspace_id, project_id, id, name, kind, content_json, remix_count)
          VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7) ON CONFLICT DO NOTHING`,
        [workspace, project, t.id, t.name, t.kind, JSON.stringify({ description: t.description, tag: t.tag }), t.uses]);
      }
    }
  }
  const existing = await client.query('SELECT 1 FROM story_skill_categories WHERE workspace_id = $1 LIMIT 1', [workspace]);
  if (existing.rowCount) return;
  for (let i = 0; i < CATEGORIES.length; i++) {
    await client.query(`INSERT INTO story_skill_categories (workspace_id, name, sort_order) VALUES ($1,$2,$3)
      ON CONFLICT DO NOTHING`, [workspace, CATEGORIES[i], i]);
  }
  for (let i = 0; i < SKILLS.length; i++) {
    const s = SKILLS[i];
    await client.query(`INSERT INTO story_skills
      (workspace_id, id, name, category, featured, sort_order)
      VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
    [workspace, s.id, s.name, s.category, s.featured, i]);
    await client.query(`INSERT INTO story_skill_versions (workspace_id,skill_id,version,description,tag)
      VALUES ($1,$2,1,$3,$4) ON CONFLICT DO NOTHING`, [workspace, s.id, s.description, s.tag]);
    await client.query(`UPDATE story_skills SET active_version = 1 WHERE workspace_id = $1 AND id = $2 AND status = 'approved' AND active_version IS NULL`, [workspace, s.id]);
  }
  for (let i = 0; i < WORKS.length; i++) {
    const w = WORKS[i];
    await client.query(`INSERT INTO story_showcase_works
      (workspace_id, id, tab, title, seed, height, span, synopsis)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
    [workspace, w.id, w.tab, w.title, 'show-w' + (i + 1), w.height, w.span, w.synopsis]);
  }
  for (let i = 0; i < PACKAGES.length; i++) {
    const p = PACKAGES[i];
    await client.query(`INSERT INTO story_credit_packages
      (workspace_id, id, kind, name, credits, amount, unit, price, original_price, off, description, tag, valid, meta_json, sort_order, grant_credits, price_minor)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,$16,$17) ON CONFLICT DO NOTHING`,
    [workspace, p.id, p.kind, p.name, p.credits || '', p.amount || '', p.unit || '', p.price,
      p.original_price || '', p.off || '', p.description || '', p.tag || '', p.valid || '',
      JSON.stringify(p.meta || {}), i, ...(ACCOUNTING[p.id] ?? [null, null])]);
  }
}

export async function ensureOpeningBalance(client: Queries, workspace: string): Promise<void> {
  await client.query(`INSERT INTO story_credit_ledger (workspace_id, id, title, delta, balance)
    SELECT id, 'ledger-initial', '初始余额', credit_balance, credit_balance FROM story_workspaces w WHERE id = $1
      AND NOT EXISTS (SELECT 1 FROM story_credit_ledger l WHERE l.workspace_id = w.id)
    ON CONFLICT DO NOTHING`, [workspace]);
}

export async function recordCreditSpend(client: Queries, workspace: string, project: string, batch: string,
  title: string, delta: number, balance: number): Promise<void> {
  await client.query(`INSERT INTO story_credit_ledger (workspace_id, id, title, pack, delta, balance, batch_project_id, batch_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [workspace, randomUUID(), title, '生成消耗', -Math.abs(delta), balance, project, batch]);
}

export async function ensureProjectTemplates(db: Database, workspace: string, project: string): Promise<void> {
  return db.transaction(async (client) => {
    await ensureBusinessSeed(client, workspace, project);
  });
}

export async function loadCatalog(db: Database, actor: Identity, project?: string) {
  return db.transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(701261146)');
    await client.query('SELECT id FROM story_workspaces WHERE id = $1 FOR UPDATE', [actor.workspace_id]);
    await ensureOpeningBalance(client, actor.workspace_id);
    await ensureBusinessSeed(client, actor.workspace_id, project);
    const w = actor.workspace_id;
    const [categories, skills, works, packages, orders, ledger, submissions] = await Promise.all([
      client.query('SELECT name, sort_order FROM story_skill_categories WHERE workspace_id = $1 ORDER BY sort_order, name', [w]),
      client.query(`SELECT s.id,s.name,s.category,v.description,v.tag,s.featured,(f.skill_id IS NOT NULL) AS favorite,s.sort_order,s.status
        FROM story_skills s JOIN story_skill_versions v ON (v.workspace_id,v.skill_id,v.version) = (s.workspace_id,s.id,COALESCE(s.active_version,1))
        LEFT JOIN story_skill_favorites f ON (f.workspace_id,f.skill_id,f.user_id) = (s.workspace_id,s.id,$2)
        WHERE s.workspace_id = $1 ORDER BY s.sort_order,s.id`, [w, actor.id]),
      client.query('SELECT id, tab, title, seed, height, span, synopsis, status, source_project_id, created_at FROM story_showcase_works WHERE workspace_id = $1 ORDER BY created_at DESC, id', [w]),
      client.query('SELECT id, kind, name, credits, amount, unit, price, original_price, off, description, tag, valid, meta_json, sort_order, (grant_credits IS NOT NULL AND price_minor IS NOT NULL) AS available FROM story_credit_packages WHERE workspace_id = $1 ORDER BY sort_order, id', [w]),
      client.query('SELECT id, title, amount, status, payment_mode, price_minor, created_at FROM story_credit_orders WHERE workspace_id = $1 ORDER BY created_at DESC, id', [w]),
      client.query('SELECT id, title, pack, delta, balance, created_at FROM story_credit_ledger WHERE workspace_id = $1 ORDER BY created_at DESC, id LIMIT 100', [w]),
      client.query('SELECT id, work_title, episode, synopsis, script_description, status, source_project_id, source_episode_id, source_export_id, created_at FROM story_showcase_submissions WHERE workspace_id = $1 ORDER BY created_at DESC, id LIMIT 50', [w]),
    ]);
    return {
      skillCategories: categories.rows.map((r) => r.name),
      skills: skills.rows.map((r) => ({ ...r, featured: Boolean(r.featured), favorite: Boolean(r.favorite) })),
      showWorks: works.rows.map((r) => ({ ...r, h: Number(r.height), span: Number(r.span), tab: r.tab, created_at: r.created_at })),
      packages: packages.rows.map((r) => ({ ...r, meta: r.meta_json || {} })),
      orders: orders.rows,
      ledger: ledger.rows,
      submissions: submissions.rows,
      skillReviews: actor.role === 'owner' || actor.role === 'reviewer' ? await catalogSkillReviews(client, actor.workspace_id) : [],
    };
  });
}

export async function catalogSkillReviews(db: Queries, workspace: string) {
  const { rows } = await db.query(`SELECT id,name,skill_id,skill_version,state,submitted_by,decided_by FROM story_skill_reviews
    WHERE workspace_id = $1 AND project_id IS NULL ORDER BY created_at DESC,id LIMIT 100`, [workspace]);
  return rows;
}

/** 积分包/订阅下单：真实订单 + 同事务积分流水 + 工作区余额更新。
 *  支付通道为开发模拟（订单直接 completed），但不伪造任何余额：流水与 credit_balance 严格对账。 */
export async function purchaseCredits(db: Database, actor: Identity, packageId: string): Promise<Record<string, unknown>> {
  if (actor.role !== 'owner') throw new WritingError(403, '需要工作区所有者权限');
  const id = writingText(packageId, 80);
  return db.transaction(async (client) => {
    await client.query('SELECT id FROM story_workspaces WHERE id = $1 FOR UPDATE', [actor.workspace_id]);
    await ensureOpeningBalance(client, actor.workspace_id);
    await ensureBusinessSeed(client, actor.workspace_id);
    const { rows: [pack] } = await client.query(
      'SELECT * FROM story_credit_packages WHERE workspace_id = $1 AND id = $2', [actor.workspace_id, id]);
    if (!pack) throw new WritingError(404, '商品不存在');
    if (pack.kind === 'subscription' || pack.kind === 'upgrade') throw new WritingError(400, '请使用订阅下单接口购买该方案');
    const grant = pack.grant_credits;
    if (pack.kind !== 'general' || !grant || pack.price_minor == null) throw new WritingError(400, '该商品未配置可用的积分权益');
    const order = { id: 'ord-' + randomUUID().slice(0, 8), title: `Credit Store · ${pack.name}`, amount: pack.price };
    await client.query(`INSERT INTO story_credit_orders (workspace_id, id, title, amount, status, package_id, price_minor, payment_mode)
      VALUES ($1,$2,$3,$4,'completed',$5,$6,'simulation')`, [actor.workspace_id, order.id, order.title, order.amount, id, pack.price_minor]);
    const { rows: [ws] } = await client.query<{ credit_balance: number }>(
      'SELECT credit_balance FROM story_workspaces WHERE id = $1', [actor.workspace_id]);
    const balance = Number(ws.credit_balance) + grant;
    await client.query('UPDATE story_workspaces SET credit_balance = $2 WHERE id = $1', [actor.workspace_id, balance]);
    await client.query(`INSERT INTO story_credit_ledger (workspace_id, id, title, pack, delta, balance, order_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [actor.workspace_id, randomUUID(), `积分包购买 · ${pack.name}`, pack.name, grant, balance, order.id]);
    return { order, granted: grant, balance };
  });
}

/** 开发模拟：按配置发放首期积分，不创建续费计划。 */
export async function subscribePlan(db: Database, actor: Identity, packageId: string): Promise<Record<string, unknown>> {
  if (actor.role !== 'owner') throw new WritingError(403, '需要工作区所有者权限');
  const id = writingText(packageId, 80);
  return db.transaction(async (client) => {
    await client.query('SELECT id FROM story_workspaces WHERE id = $1 FOR UPDATE', [actor.workspace_id]);
    await ensureOpeningBalance(client, actor.workspace_id);
    await ensureBusinessSeed(client, actor.workspace_id);
    const { rows: [pack] } = await client.query(
      'SELECT * FROM story_credit_packages WHERE workspace_id = $1 AND id = $2', [actor.workspace_id, id]);
    if (!pack) throw new WritingError(404, '订阅方案不存在');
    if (pack.kind !== 'subscription' && pack.kind !== 'upgrade') throw new WritingError(400, '该商品不是订阅方案');
    const grant = pack.grant_credits;
    if (!grant || pack.price_minor == null) throw new WritingError(400, '订阅积分配置无效，无法入账');
    const order = { id: 'sub-' + randomUUID().slice(0, 8), title: `订阅 · ${pack.name}`, amount: pack.price };
    await client.query(`INSERT INTO story_credit_orders (workspace_id, id, title, amount, status, package_id, price_minor, payment_mode)
      VALUES ($1,$2,$3,$4,'completed',$5,$6,'simulation')`, [actor.workspace_id, order.id, order.title, order.amount, id, pack.price_minor]);
    const { rows: [ws] } = await client.query<{ credit_balance: number }>(
      'SELECT credit_balance FROM story_workspaces WHERE id = $1', [actor.workspace_id]);
    const balance = Number(ws.credit_balance) + grant;
    await client.query('UPDATE story_workspaces SET credit_balance = $2 WHERE id = $1', [actor.workspace_id, balance]);
    await client.query(`INSERT INTO story_credit_ledger (workspace_id, id, title, pack, delta, balance, order_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [actor.workspace_id, randomUUID(), `订阅发放 · ${pack.name}`, pack.name, grant, balance, order.id]);
    return { order, granted: grant, balance };
  });
}

/** 用户提交新技能：真实落库，状态 pending 等待审核，不出现在默认技能墙的可用列表里。 */
export async function submitSkill(db: Database, actor: Identity, input: {
  name: string; category?: string; description?: string; tag?: string; project?: string;
}) {
  const name = writingText(input.name, 80);
  const category = input.category === undefined ? CATEGORIES[0] : writingText(input.category, 60);
  const description = typeof input.description === 'string' && input.description.trim() ? writingText(input.description, 500) : '';
  const tag = typeof input.tag === 'string' && input.tag.trim() ? writingText(input.tag, 40) : '自定义';
  return db.transaction(async (client) => {
    await ensureBusinessSeed(client, actor.workspace_id);
    const exists = await client.query('SELECT 1 FROM story_skill_categories WHERE workspace_id = $1 AND name = $2',
      [actor.workspace_id, category]);
    if (!exists.rowCount) throw new WritingError(400, '技能分类不存在，请从已有分类中选择');
    const dup = await client.query('SELECT 1 FROM story_skills WHERE workspace_id = $1 AND name = $2',
      [actor.workspace_id, name]);
    if (dup.rowCount) throw new WritingError(409, '同名技能已存在');
    const id = 'u-' + randomUUID().slice(0, 8);
    const { rows: [skill] } = await client.query(`INSERT INTO story_skills
      (workspace_id, id, name, category, featured, sort_order, status)
      VALUES ($1,$2,$3,$4,false,9999,'pending') RETURNING *`,
    [actor.workspace_id, id, name, category]);
    await client.query(`INSERT INTO story_skill_versions (workspace_id,skill_id,version,description,tag)
      VALUES ($1,$2,1,$3,$4)`, [actor.workspace_id, id, description, tag]);
    const reviewId = randomUUID();
    await client.query(`INSERT INTO story_skill_reviews (workspace_id,id,name,submitted_by,skill_id,skill_version,project_id)
      VALUES ($1,$2,$3,$4,$5,1,$6)`, [actor.workspace_id, reviewId, name, actor.id, id, input.project ?? null]);
    return { skill: { ...skill, description, tag }, reviewId };
  });
}

export async function toggleSkillFavorite(db: Database, actor: Identity, skillId: string): Promise<{ id: string; favorite: boolean }> {
  const id = writingText(skillId, 80);
  return db.transaction(async (client) => {
    await ensureBusinessSeed(client, actor.workspace_id);
    const { rows: [skill] } = await client.query<{ id: string }>(
      'SELECT id FROM story_skills WHERE workspace_id = $1 AND id = $2 FOR UPDATE', [actor.workspace_id, id]);
    if (!skill) throw new WritingError(404, '技能不存在');
    const keys = [actor.workspace_id, id, actor.id];
    const { rowCount } = await client.query('DELETE FROM story_skill_favorites WHERE workspace_id = $1 AND skill_id = $2 AND user_id = $3', keys);
    if (!rowCount) await client.query('INSERT INTO story_skill_favorites (workspace_id,skill_id,user_id) VALUES ($1,$2,$3)', keys);
    return { id, favorite: !rowCount };
  });
}

export async function submitShowcase(db: Database, actor: Identity, input: {
  workTitle: string; episode?: string; synopsis?: string; scriptDescription?: string; publish?: boolean;
  projectId?: string; episodeId?: string; exportId?: string;
}): Promise<{ submission: Record<string, unknown>; work: Record<string, unknown> | null }> {
  const workTitle = writingText(input.workTitle, 120);
  const episode = input.episode?.trim() ? writingText(input.episode, 80) : '';
  const synopsis = input.synopsis?.trim() ? writingText(input.synopsis, 500) : '';
  const scriptDescription = input.scriptDescription?.trim() ? writingText(input.scriptDescription, 500) : '';
  const publish = input.publish === true;
  if (publish && actor.role !== 'owner' && actor.role !== 'editor') throw new WritingError(403, '需要编辑或所有者权限');
  const { projectId, episodeId, exportId } = input;
  if (Boolean(episodeId) !== Boolean(exportId) || (exportId && !projectId)) throw new WritingError(400, '成片来源不完整');
  return db.transaction(async (client) => {
    if (projectId) {
      const source = await client.query('SELECT 1 FROM story_projects WHERE workspace_id = $1 AND id = $2', [actor.workspace_id, projectId]);
      if (!source.rowCount) throw new WritingError(404, '来源项目不存在');
    }
    if (exportId) {
      const source = await client.query(`SELECT 1 FROM story_exports
        WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4 AND mode = 'final' AND status = 'succeeded'`,
      [actor.workspace_id, projectId, episodeId, exportId]);
      if (!source.rowCount) throw new WritingError(404, '找不到已完成的来源成片');
    }
    await ensureBusinessSeed(client, actor.workspace_id);
    const id = randomUUID();
    const { rows: [submission] } = await client.query(`INSERT INTO story_showcase_submissions
      (workspace_id, id, work_title, episode, synopsis, script_description, status, source_project_id, source_episode_id, source_export_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [actor.workspace_id, id, workTitle, episode, synopsis, scriptDescription, publish ? 'approved' : 'submitted',
      projectId || null, episodeId || null, exportId || null]);
    let work: Record<string, unknown> | null = null;
    if (publish) {
      const workId = 'w-' + id;
      const { rows: [created] } = await client.query(`INSERT INTO story_showcase_works
        (workspace_id, id, tab, title, seed, height, span, synopsis, status, submission_id, source_project_id)
        VALUES ($1,$2,'Short Drama',$3,$4,150,1,$5,'published',$6,$7) RETURNING *`,
      [actor.workspace_id, workId, workTitle, 'publish-cover', synopsis, id, projectId || null]);
      work = created;
    }
    return { submission, work };
  });
}

export async function decideSkillVersion(db: Database, actor: Identity, id: string, decision: 'approved' | 'rejected', project?: string) {
  if (actor.role !== 'owner' && actor.role !== 'reviewer') throw new WritingError(403, '需要审核权限');
  return db.transaction(async (client) => {
    const { rows: [review] } = await client.query<{ skill_id: string; skill_version: number }>(
      `UPDATE story_skill_reviews SET state = $3, decided_by = $4
       WHERE workspace_id = $1 AND id = $2 AND project_id IS NOT DISTINCT FROM $5::text AND state = 'pending'
       RETURNING skill_id,skill_version`, [actor.workspace_id, id, decision, actor.id, project ?? null]);
    if (!review) throw new WritingError(409, '审核项不存在或已处理');
    if (review.skill_id && decision === 'approved') await client.query(`UPDATE story_skills SET status = 'approved', active_version = $3
      WHERE workspace_id = $1 AND id = $2`, [actor.workspace_id, review.skill_id, review.skill_version]);
    if (review.skill_id && decision === 'rejected') await client.query(`UPDATE story_skills SET status = 'rejected'
      WHERE workspace_id = $1 AND id = $2 AND active_version IS NULL`, [actor.workspace_id, review.skill_id]);
    return { id, state: decision };
  });
}
