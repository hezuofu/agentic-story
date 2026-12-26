import { html, t } from './i18n.js';
/* 资产分类与详情、模板、技能详情与新建、画布项目、项目次级界面（mock 驱动） */
import { M, S } from './store.js';
import { art, badge, credits, esc } from './format.js';
import type { MockData } from './types.js';
import { API } from './api.js';

  function pt(title: string, sub = '', actions = '') {
    return html`<div class="panel-title"><div><h2>${title}</h2>${sub ? html`<p>${sub}</p>` : ''}</div><div class="panel-actions">${actions || ''}</div></div>`;
  }

  /* ============ 项目功能统一头部：项目信息 / 统计 / 次级导航 ============ */
  const projNav: [string, string, string][] = [
    ['overview', '项目概览', '#/studio/overview'], ['board', '分镜与镜头', '#/studio/board/ep-1'],
    ['media', '媒体中心', '#/studio/media'], ['timeline', '时间线', '#/studio/timeline'],
    ['release', '发行与本地化', '#/studio/release'], ['generate', '批量生成', '#/studio/generate'],
    ['prompt', '提示词设定', '#/studio/prompt'], ['readiness', '交付检查', '#/studio/readiness'],
    ['updates', '版本更新', '#/studio/updates'], ['settings', '项目设置', '#/studio/settings'],
    ['templates', '模板库', '#/templates'], ['help', '界面索引', '#/help'],
  ];
  function projHead(kind: string) {
    if (kind === 'help') return '';
    const m = M(), p = m.activeProject;
    const stats = [
      ['剧集', m.episodes.length], ['资产', m.entities.length],
      ['待更新镜头', 3], ['任务', m.tasks.length],
    ];
    return html`<div class="proj-head">
      <div class="proj-head-top"><a class="back" href="#/studio/outline">←</a><span class="proj-name">${esc(p.name)}</span>
        ${badge(p.scriptRevision, 'accent')}<span class="chip">${esc(p.configBaseline)}</span><span class="chip">${esc(p.ratio)}</span>
        <span class="spacer"></span>${p.needsUpdate ? badge('3 镜 needsUpdate', 'warn') : ''}
        <a class="btn btn-ghost btn-sm" href="#/creator">项目列表</a></div>
      <div class="proj-stats">${stats.map(([label, n]) => html`<div class="proj-stat"><span class="small muted">${esc(t(String(label)))}</span><b class="num">${n}</b></div>`).join('')}</div>
      <nav class="proj-nav">${projNav.map(([k, label, href]) => `<a href="${href}"${k === kind ? ' data-active' : ''}>${esc(t(label))}</a>`).join('')}</nav>
    </div>`;
  }

  /* ============ Creative assets 分类（对应 deep-assets-* 6 页） ============ */
  const assetTabs: [string, string][] = [
    ['main', 'Main assets'], ['published', 'Published'], ['images', 'Images'],
    ['videos', 'Videos'], ['audio', 'Audio'], ['shortfilm', 'Short film'], ['3d', '3D'],
  ];
  const assetMediaLabels: Record<string, string> = {
    main: '主资产 · 人物、场景、道具与造型',
    published: '已发布资产 · 可跨项目复用',
    images: '图片资产 · 角色设定与分镜参考帧',
    videos: '视频资产 · 按日期归档的生成片段',
    audio: '音频资产 · 配音、音效与配乐',
    shortfilm: '短片资产 · 已合成片段',
    '3d': '3D 资产 · 场景模型与机位参考',
  };

  function renderAssetCategory(cat: string) {
    const m = M(), c = assetTabs.find((x) => x[0] === cat) || assetTabs[0];
    const top = [['main', 'Main assets'], ['published', 'Published'], ['images', 'Creative assets']];
    const sub = assetTabs.slice(3);
    const groups: [string, number][] = [['2026-12-09', 1], ['2026-12-06', 8], ['2026-12-02', 8]];
    return html`<div class="creative-assets-page">
      <div class="assets-top-pills">${top.map(([k, label]) => `<a class="assets-pill${(k === 'images' && ['images', 'videos', 'audio', 'shortfilm', '3d'].includes(c[0])) || c[0] === k ? ' active' : ''}" href="#/assets/${k}">${esc(t(label))}</a>`).join('')}</div>
      <div class="assets-subbar"><div class="assets-subtabs">${sub.map(([k, label]) => `<a class="assets-subtab${c[0] === k ? ' active' : ''}" href="#/assets/${k}">${esc(t(label))}</a>`).join('')}</div>
        <div class="row"><input class="search" id="assetSearch" placeholder="搜索资产…"><a class="btn btn-ghost btn-sm" href="#/studio/episodes" title="批量选择与批量生成位于分集工作台">Batch Actions</a></div></div>
      ${c[0] === 'audio' ? html`<div class="notice-bar info">Your creations will appear here · 当前展示 mock 配音与音效示例</div>` : ''}
      ${groups.map(([date, count], gi) => html`<div class="asset-date-group"><div class="asset-date">${date}</div>
        <div class="asset-tiles">${Array.from({ length: count }, (_, i) => {
          const idx = gi * 8 + i, e = m.entities[idx % m.entities.length];
          return `<article class="asset-tile" data-action="asset-detail" data-value="${e.id}" title="${esc(e.name)}"><div class="art">${art('asset-' + (idx % 40 + 1), 'tile')}</div></article>`;
        }).join('')}</div></div>`).join('')}
      <p class="muted small" style="margin-top:18px">${assetMediaLabels[c[0]]} · 共 17 项 · 点击任意素材查看版本与引用</p>
    </div>`;
  }

  /* ============ 资产详情独立页 ============ */
  function renderAssetDetailPage(id: string) {
    const m = M(), e = m.entities.find((x) => x.id === id) || m.entities[0];
    return html`<div class="page">${pt(`${e.name} · 资产详情`, `${m.entityKinds[e.kind]} · Variant Added ${e.adopted}/${e.variants} · 被 ${e.affectedShots} 个镜头引用`, html`<a class="btn btn-ghost btn-sm" href="#/assets/main">← 返回资产库</a><button class="btn btn-primary btn-sm" data-action="quote-modal" data-count="1" data-scope="${esc(e.name)} · 新变体">生成新变体</button>`)}
      <div class="detail-layout"><div class="detail-cover"><div class="art">${art(e.name + e.id, 'portrait')}</div><div class="scrim"></div><span class="badge badge-accent" style="position:absolute;left:16px;bottom:16px">当前采用 v${e.adopted || '—'}</span></div>
        <div class="detail-info"><p>${esc(e.desc)}</p>
          <div class="quote-grid"><div class="quote-cell"><label>使用范围</label><b>${esc(e.usedBy)}</b></div><div class="quote-cell"><label>受影响镜头</label><b class="num">${e.affectedShots} 镜</b></div>
          <div class="quote-cell"><label>类型</label><b>${esc(m.entityKinds[e.kind])}</b></div><div class="quote-cell"><label>版本状态</label><b>${e.adopted ? '已采用' : '待采用'}</b></div></div>
          <h3 style="font-size:14px;margin:18px 0 8px">候选版本与采用</h3>
          <div class="list">${e.variantsList.map((v, i) => html`<div class="list-item"><div class="grow"><div class="t">${esc(v)} · v${i + 1}</div><div class="d">${i < e.adopted ? '后续镜头默认使用此版本' : '候选版本'}</div></div>
            ${i < e.adopted ? badge('已采用', 'accent') : `<button class="btn btn-quiet btn-sm" data-action="adopt-asset" data-value="${e.id}:${i + 1}">采用</button>`}</div>`).join('')}</div>
          <div class="notice-bar" style="margin-top:14px">采用新版本只影响后续镜头，既有镜头继续引用已固定版本。</div></div></div></div>`;
  }

  /* ============ 模板库 ============ */
  function renderTemplates() {
    const m = M();
    return html`<div class="page">${pt(t('模板库'), t('把可复用的风格、角色设定与叙事结构沉淀为团队模板'), html`<a class="btn btn-ghost btn-sm" href="#/template-hub">Remix 与审核</a><button class="btn btn-primary btn-sm" data-action="toast" data-value="已打开保存为模板表单（mock）">+ 保存为模板</button>`)}
      <div class="grid-2">${m.templates.map((t) => html`<article class="card card-pad"><div class="row"><h3 style="font-size:15px">${esc(t.name)}</h3>${badge(t.tag, 'accent')}</div>
        <p class="muted small" style="margin:8px 0 14px">${esc(t.desc)}</p><div class="row"><span class="small muted">被使用 <b class="num">${t.uses}</b> 次</span><button class="btn btn-ghost btn-sm" style="margin-left:auto" data-action="wf-remix" data-value="${esc(t.id)}">套用模板</button></div></article>`).join('')}</div>
      ${m.templates.length ? '' : html`<div class="empty-state"><p>当前项目暂无模板记录</p></div>`}</div>`;
  }

  /* ============ 技能详情独立页（对应 deep-skill-detail） ============ */
  function renderSkillPage(id: string) {
    const m = M(), x = m.skills.find((k) => k.id === id) || m.skills[0];
    if (!x) return html`<div class="page">${pt('技能详情', '暂无技能记录', html`<a class="btn btn-ghost btn-sm" href="#/skills">← 返回技能墙</a>`)}<div class="empty-state"><p>当前工作区技能目录为空</p></div></div>`;
    return html`<div class="page">${pt(x.name, `${x.category} · ${x.tag}`, html`<a class="btn btn-ghost btn-sm" href="#/skills">← 返回技能墙</a><button class="btn btn-primary btn-sm" data-action="skill-review-submit" data-value="${esc(x.name)}">生成待审草稿</button>`)}
      <div class="skill-detail-hero"><div class="art">${art(x.id, 'wide')}</div><div class="scrim"></div><span class="badge badge-accent" style="position:absolute;left:18px;bottom:18px">${esc(x.tag)}</span></div>
      <div class="row wrap" style="margin:16px 0">${[x.category, x.tag].filter((v, i, a) => v && a.indexOf(v) === i).map((t) => html`<span class="chip">${esc(t)}</span>`).join('')}</div>
      <div class="grid-3">
        <div class="card card-pad"><h3 style="font-size:14px;margin-bottom:8px">Introduction</h3><p class="muted small">${esc(x.desc)}</p></div>
        <div class="card card-pad"><h3 style="font-size:14px;margin-bottom:8px">Use Cases</h3><p class="muted small">${esc(x.desc)} 适用于剧本拆镜、待审草稿生成与分集制作前的风格统一。</p></div>
        <div class="card card-pad"><h3 style="font-size:14px;margin-bottom:8px">How to Use</h3><p class="muted small">在待审草稿中调用技能，附原文证据与人工确认后采用；不直接改动已采用剧本与已生成镜头。</p></div>
      </div>
      <div class="card card-pad" style="margin-top:16px"><h3 style="font-size:14px;margin-bottom:8px">Outputs</h3><p class="muted small">可制作镜头表 / 设定卡 / 分集草稿；输出落在新草稿节点，采用前不影响固定输入版本与既有镜头。</p>
        <div class="row" style="margin-top:14px"><button class="btn btn-primary btn-sm" data-action="quote-modal" data-count="4" data-scope="${esc(x.name)} · 生成待审草稿">按技能生成（报价确认）</button></div></div></div>`;
  }

  /* ============ 新建技能（对应 deep-skill-new） ============ */
  function renderNewSkill() {
    return html`<div class="page">${pt(t('New Skill'), t('创建自由技能或导入已有 SKILL.md'), html`<a class="btn btn-ghost btn-sm" href="#/skills">← 返回技能墙</a>`)}
      <div class="grid-2">
        <div class="card card-pad"><span class="badge badge-accent">方式一</span><h3 style="font-size:16px;margin:10px 0">Create a New Skill</h3><p class="muted small">Create a Skill freely by chatting with Agent</p>
          <form class="fields" data-action="skill-create-submit" style="margin-top:14px"><label>技能名称<input name="skillName" placeholder="例如：反转短剧开场设计" required></label><label>描述与输入要求<textarea name="skillDesc" rows="3" placeholder="描述触发条件、视觉风格与输出格式"></textarea></label><button class="btn btn-primary btn-sm" type="submit">创建技能（进入待审列表）</button></form></div>
        <div class="card card-pad"><span class="badge">方式二</span><h3 style="font-size:16px;margin:10px 0">Import Existing Skill</h3><p class="muted small">Upload a SKILL.md file or Skill folder</p>
          <div class="creator-drop" style="margin-top:14px"><label class="btn btn-ghost btn-sm">↑ 选择 SKILL.md 或文件夹<input type="file" accept=".md,.zip" hidden></label><p class="muted small" style="margin-top:10px">导入后先进入待审列表，审核通过才出现在技能墙。</p></div>
          <button class="btn btn-primary btn-sm" style="margin-top:12px" data-action="skill-review-submit" data-value="导入的 SKILL.md 技能">导入技能（进入待审列表）</button></div>
      </div></div>`;
  }

  /* ============ 画布项目详情（对应 deep-project-detail） ============ */
  function renderCanvasProject(id: string) {
    const m = M(), nodes = S().canvasNodes || [];
    return html`<div class="canvas-page">
      <div class="canvas-side"><div class="canvas-side-head"><a class="back" href="#/canvas">←</a><span class="pname">${esc(m.activeProject.name)}</span></div>
        <a class="canvas-create-btn" href="#/canvas">Create New Project</a>
        <div class="canvas-elements-head"><span>Canvas Elements ▾</span><span>All ▾</span><span>⌕</span></div>
        <div class="canvas-elements-list">${['Character Four Views', 'Reference to generate video', 'Voice clone', 'Image', 'Video', 'Audio'].map((x) => html`<div class="canvas-elem"><span class="canvas-elem-dot"></span>${esc(x)}</div>`).join('')}</div>
        <div class="canvas-side-foot"><a class="btn btn-quiet btn-sm" style="width:100%" href="#/canvas/project/${esc(id)}">▭ 打开真实画布</a><p class="muted small">Editing runs on the infinite canvas</p></div></div>
      <div class="canvas-surface" id="canvasSurface" title="双击空白处创建节点">
        <div class="canvas-center"${nodes.length ? ' hidden' : ''}><p class="small muted">✦ Double-click canvas to freely create nodes</p>
          <div class="canvas-quick"><button class="quick-node q-purple" data-action="quick-node" data-value="Character Four Views">◎ Character Four Views</button>
            <button class="quick-node q-blue" data-action="quick-node" data-value="Reference to generate video">◈ Reference to generate video</button>
            <button class="quick-node q-orange" data-action="quick-node" data-value="Voice clone">♫ Voice clone</button></div>
          <p class="muted small" style="margin-top:14px">Press enter or space to select a node · arrow keys to move · delete to remove</p></div>
        ${nodes.map((n) => `<div class="canvas-node" style="left:${n.x}px;top:${n.y}px"><div class="art">${art(n.title, 'wide')}</div><div class="scrim"></div><span>${esc(n.title)}</span></div>`).join('')}
        <div class="canvas-tool-left"><a href="#/canvas/project/${esc(id)}" title="网格与布局工具位于真实画布">▦</a><a href="#/canvas/project/${esc(id)}" title="自动布局位于真实画布">▥</a><span class="num">60%</span></div>
        <div class="canvas-tool-center"><button class="primary" data-action="quick-node" data-value="新节点">+</button><button data-action="reset">↺</button><button data-action="assistant-open">▭</button></div></div>
      <div class="canvas-top-right"><button class="btn btn-ghost btn-sm" data-action="canvas-share">↗ Share</button><a class="btn btn-primary btn-sm" href="#/canvas/project/${esc(id)}">✦ 打开画布</a></div>
    </div>`;
  }

  /* 交付检查：由 mock 数据动态计算，供页面与导出动作共用 */
  function readinessChecks(m: MockData) {
    const live = S().live || {};
    if (API && API.enabled && live.checks && live.checks.length) {
      return live.checks.map((c: any) => ({ t: c.title, d: c.detail, st: c.state }));
    }
    const p = m.activeProject;
    const pending = m.shots.filter((x) => x.needsUpdate).length || (p.needsUpdate ? 3 : 0);
    const adoptedOk = m.shots.every((x) => Object.values(x.takes || {}).every((arr) => (arr || []).filter((t) => t.adopted).length <= 1));
    return [
      { t: '剧本修订基线一致', d: `当前稿件 ${p.scriptRevision} 与制作配置基线 ${p.configBaseline} 匹配`, st: p.scriptCompleted ? '已具备' : '缺失' },
      { t: '镜头输入版本固定', d: `${m.shots.length} 个镜头均绑定角色 / 场景已采用版本`, st: '已具备' },
      { t: '上游变更处理', d: `${pending} 个镜头标记 needsUpdate，需确认是否重生成`, st: pending ? '建议补充' : '已具备' },
      { t: '多 Take 唯一采用', d: `每镜每类型仅有一个采用版本 · ${adoptedOk ? '校验通过' : '存在冲突'}`, st: adoptedOk ? '已具备' : '缺失' },
      { t: '交付分辨率', d: `${p.ratio} · 720×1280 MP4，符合投稿与母版要求`, st: '已具备' },
    ];
  }

  /* ============ 项目次级界面：设置 / 交付检查 / 更新 / 批量生成 / 提示词 / 分镜 / 发行 ============ */
  function projectSubPage(kind: string) {
    const m = M();
    if (kind === 'settings') {
      return html`<div class="page proj-sub">${projHead(kind)}${pt(t('项目设置'), `${m.activeProject.name} · ${m.activeProject.scriptRevision}`, html`<a class="btn btn-ghost btn-sm" href="#/studio/outline">← 返回工作台</a>`)}
        <div class="card card-pad" style="max-width:680px"><div class="list">
          <div class="list-item"><div class="grow"><div class="t">项目名称</div><div class="d">${esc(m.activeProject.name)}</div></div><span class="chip">${m.activeProject.id}</span></div>
          <div class="list-item"><div class="grow"><div class="t">画幅与模型基线</div><div class="d">${esc(m.activeProject.ratio)} · ${esc(m.activeProject.configBaseline)}</div></div><button class="btn btn-quiet btn-sm" data-action="conflict-modal">基线校验</button></div>
          <div class="list-item"><div class="grow"><div class="t">Auto Sync</div><div class="d">上游资产更新后自动标记受影响镜头 needsUpdate</div></div><button class="btn btn-ghost btn-sm" data-action="toggle-sync">${S().autoSync ? 'ON' : 'OFF'}</button></div>
          <div class="list-item"><div class="grow"><div class="t">章节快照</div><div class="d">改编前冻结原文证据快照</div></div><a class="btn btn-quiet btn-sm" href="#/books">书库</a></div>
        </div></div></div>`;
    }
    if (kind === 'readiness') {
      const m = M(), checks = readinessChecks(m);
      const live = S().live || {};
      const liveMode = Boolean(API && API.enabled);
      const delivery = liveMode && live.delivery ? live.delivery : null;
      const deliveryChecks: Array<{ key?: string; title: string; detail: string; state: string }> =
        delivery && Array.isArray(delivery.checks) ? delivery.checks : [];
      const deliveryBlockers: string[] = delivery && Array.isArray(delivery.blockers) ? delivery.blockers.map((b: any) => String(b)) : [];
      const blockedCount = delivery ? deliveryBlockers.length : checks.filter((x: any) => x.st === '缺失').length;
      const blockerTitles = deliveryBlockers.map((b: string) => b.split('：')[0]).slice(0, 3).join('、');
      const apiBar = liveMode
        ? html`<div class="notice-bar api-source">数据源：GET /workflow/readiness · 项目 ${esc(String(API.projectId || '').slice(0, 8))}；交付检查 ${delivery ? (delivery.passed ? '通过' : `${deliveryBlockers.length} 项阻断`) : '未读取'}；只读检查不写库、不创建任务、不扣费。</div>`
        : '';
      return html`<div class="page proj-sub">${projHead(kind)}${pt(t('交付检查 · Readiness'), t('生产准备度只读检查：结果由当前项目数据计算，分「已具备 / 建议补充 / 缺失」，不自动补写、不生成任务、不扣费'), html`<button class="btn btn-primary btn-sm" data-action="export-final">按固定输入版本导出</button>`)}
        ${apiBar}
        <div class="notice-bar">查看检查前后：任务 ${m.tasks.length} 个 · 积分 ${credits().toLocaleString()}，均无变化。${blockedCount ? `存在 ${blockedCount} 项阻断${blockerTitles ? `（${esc(blockerTitles)}）` : ''}，导出将被阻止。` : '无阻断项，可导出。'}历史导出 ${m.exports.length} 条，均固定输入版本。</div>
        <div class="list">${checks.map(({ t: title, d, st }: { t: string; d: string; st: string }) => html`<div class="list-item"><div class="grow"><div class="t">${esc(t(title))}</div><div class="d">${esc(d)}</div></div>${badge(st, st === '已具备' ? 'success' : st === '建议补充' ? 'warn' : 'danger')}</div>`).join('')}</div>
        ${deliveryChecks.length ? `${pt(t('交付检查 · Delivery'), t('导出前由服务端逐项校验：状态为缺失或越界的项会阻止导出（409），不写导出记录、不扣费'))}
        <div class="list">${deliveryChecks.map((c) => html`<div class="list-item"><div class="grow"><div class="t">${esc(t(c.title))}</div><div class="d">${esc(c.detail)}</div></div>${badge(c.state, c.state === '通过' ? 'success' : 'danger')}</div>`).join('')}</div>` : ''}
        ${pt(t('历史导出记录'), t('旧导出固定输入版本，可定位到具体修订'))}
        <div class="list">${m.exports.map((x) => html`<div class="list-item"><span class="rev num">${esc(x.id)}</span><div class="grow"><div class="t">第 ${x.episode} 集 · ${esc(x.title)}</div><div class="d">${x.time} · ${x.width}×${x.height} MP4 · ${esc(x.version)}</div></div>${badge('可回读', 'success')}</div>`).join('')}</div></div>`;
    }
    if (kind === 'updates') {
      const drafts = (S().savedDrafts || []).length, done = (S().localUpdates || []).length;
      const live = S().live || {};
      const apiList = (API && API.enabled && live.impacts && live.impacts.length)
        ? `${pt('服务端变更影响 · ' + live.impactOpen + ' 项待更新', t('来源 GET /workflow/impacts；局部更新由服务端记录决策，只改状态不覆盖媒体'))}
           <div class="list">${live.impacts.slice(0, 8).map((x: any, i: number) => html`<div class="list-item"><span class="rev num">${String(i + 1).padStart(2, '0')}</span><div class="grow"><div class="t">${esc(x.target_kind || 'shot')} · ${esc(x.target_id || '')}</div><div class="d">${esc(x.reason || x.source_event || '')}</div></div>${badge(x.state || '', x.state === 'needs_update' ? 'warn' : 'success')}<button class="btn btn-quiet btn-sm" data-action="impact-item" data-value="${i}">局部更新</button></div>`).join('')}</div>`
        : '';
      return html`<div class="page proj-sub">${projHead(kind)}${pt(t('版本与更新记录'), t('上游剧本 / 资产变更只标记不覆盖，保留采用轨迹；支持历史回读与逐项局部更新'),
        html`<button class="btn btn-ghost btn-sm" data-action="impact-modal">变更影响列表</button><button class="btn btn-ghost btn-sm" data-action="sync-all-modal">自动同步全部 · ${S().autoSyncAll ? 'ON' : 'OFF（默认）'}</button><button class="btn btn-quiet btn-sm" data-action="conflict-modal">冲突处理</button>`)}
        <div class="notice-bar">自动同步全部默认关闭并需二次确认；仅标记 needsUpdate，不覆盖既有结果、不触发供应商调用、不扣费。已标记局部更新 ${done} 项 · 另存草稿 ${drafts} 份 · 当前任务 ${M().tasks.length} 个 · 积分 ${credits().toLocaleString()}。</div>
        <div class="list">${m.revisions.map((r) => html`<div class="list-item"><span class="rev">${esc(r.id)}</span><div class="grow"><div class="t">${esc(r.label)} · ${esc(r.text.slice(0, 48))}…</div><div class="d">${r.time}</div></div>${badge(r.label, r.state === 'accepted' ? 'success' : r.state === 'current' ? 'accent' : 'warn')}<button class="btn btn-quiet btn-sm" data-action="revision-read" data-value="${esc(r.id)}">历史回读</button></div>`).join('')}
        <div class="list-item"><span class="rev">ASSET</span><div class="grow"><div class="t">资产版本候选示例</div><div class="d">影响 12 处镜头引用 · 既有镜头引用 v1 不变</div></div>${badge('needsUpdate', 'warn')}${m.entities[0] ? html`<button class="btn btn-quiet btn-sm" data-action="asset-detail" data-value="${esc(m.entities[0].id)}">查看版本</button>` : ''}</div></div>${apiList}</div>`;
    }
    if (kind === 'generate') {
      return html`<div class="page proj-sub">${projHead(kind)}${pt(t('批量生成与任务'), t('确认报价与预算原子性后才创建任务，重复确认返回同一批次'))}
        <div class="tabs-bar"><div class="row wrap"><button class="btn btn-primary btn-sm" data-action="quote-modal" data-count="4" data-scope="第 1 集 · 镜头 1–4">批量生成图片</button><button class="btn btn-ghost btn-sm" data-action="quote-modal" data-count="2" data-kind="video" data-scope="第 1 集 · 镜头 1–2">生成视频</button><button class="btn btn-ghost btn-sm" data-action="quote-modal" data-count="2" data-kind="audio" data-scope="第 1 集 · 对白配音">配音合成</button></div></div>
        ${pt(t('任务队列'), `${m.tasks.length} 个任务 · 点击右上角查看任务抽屉`)}
        <div class="list">${m.tasks.map((t) => html`<div class="list-item"><div class="grow"><div class="t">${esc(t.label)} · 第 ${t.episode} 集 镜头 ${t.shot}</div><div class="d">${esc(t.model)} · ${t.time} · ${t.percent}%</div></div><span class="badge ${t.status === 'succeeded' ? 'badge-success' : t.status === 'running' ? 'badge-accent' : t.status === 'failed' ? 'badge-danger' : 'badge-warn'}">${esc(t.status)}</span></div>`).join('')}</div></div>`;
    }
    if (kind === 'prompt') {
      const registry = API.mediaModels;
      const profiles = registry?.profiles || [];
      const isOwner = registry?.canManage === true;
      const modalities: Record<string, string> = { image: '图像', video: '视频', audio: '音频' };
      const registryRows = profiles.map((p) => `<div class="list-item"><div class="grow"><div class="t">${esc(p.display_name)}${p.is_default && p.status === 'enabled' ? ' <span class="chip">默认</span>' : ''}${p.status !== 'enabled' ? ' <span class="badge badge-warn">已停用</span>' : ''}</div><div class="d">${modalities[p.modality] || p.modality} · ${esc(p.provider_model_id)} · v${p.version}</div></div>${isOwner ? `<span class="row wrap" style="gap:6px">
          ${p.status === 'enabled' && !p.is_default ? `<button class="btn btn-quiet btn-sm" data-action="model-patch" data-value="${esc(p.id)}" data-op="default">设为默认</button>` : ''}
          <button class="btn btn-quiet btn-sm" data-action="model-patch" data-value="${esc(p.id)}" data-op="toggle">${p.status === 'enabled' ? '停用' : '启用'}</button>
          <button class="btn btn-ghost btn-sm" data-action="model-patch" data-value="${esc(p.id)}" data-op="archive">归档</button></span>` : ''}</div>`).join('');
      const registryCard = API.enabled ? `<div class="card card-pad"><h3 style="font-size:14px;margin-bottom:10px">模型注册表</h3>
        <div class="list">${registryRows || '<p class="muted small">还没有登记任何模型。登记后可在生成任务中选择模型；未登记时生成任务无法发起。</p>'}</div>
        ${isOwner ? `<form class="fields" data-action="model-create-submit" style="margin-top:12px"><label>模型名称<input name="displayName" maxlength="120" placeholder="例如：演示视频模型" required></label><div class="row wrap"><label>媒体类型<select name="modality"><option value="video">视频</option><option value="image">图像</option><option value="audio">音频</option></select></label><label>供应商模型 ID<input name="providerModelId" maxlength="160" placeholder="提交给供应商的真实模型标识" required></label></div><label class="row" style="gap:8px;align-items:center"><input type="checkbox" name="isDefault" style="width:auto"> 设为该类型的默认模型</label><button class="btn btn-primary btn-sm" type="submit">登记模型</button></form>`
          : '<p class="muted small" style="margin-top:8px">模型清单由全局模型管理员维护。</p>'}</div>` : '';
      return html`<div class="page proj-sub">${projHead(kind)}${pt(t('提示词与风格设定'), t('镜头提示词引用固定输入版本，避免重排后串镜'), html`<a class="btn btn-ghost btn-sm" href="#/prompt-lab">组合式提示词工作台 →</a>`)}
        <div class="grid-2"><div class="card card-pad"><h3 style="font-size:14px;margin-bottom:10px">全局风格</h3><form class="fields" data-action="prompt-style-submit"><label>视觉风格<input name="visualStyle" value="${esc(m.activeProject.style)}" maxlength="200" required></label><label>画幅<select name="aspectRatio"><option${m.activeProject.ratio === '9:16' ? ' selected' : ''}>9:16</option><option${m.activeProject.ratio === '16:9' ? ' selected' : ''}>16:9</option><option${m.activeProject.ratio === '1:1' ? ' selected' : ''}>1:1</option></select></label><label>集数<input name="plannedEpisodes" type="number" min="1" max="99" value="${Math.max(1, m.activeProject.episodes || 1)}" required></label><button class="btn btn-primary btn-sm" style="margin-top:12px" type="submit">${API.enabled ? '保存到项目' : '保存草稿'}</button></form></div>
        ${registryCard}
        <div class="card card-pad"><h3 style="font-size:14px;margin-bottom:10px">第 1 集镜头提示词</h3><div class="list">${m.shots.map((s) => html`<div class="list-item"><div class="grow"><div class="t">${esc(s.title)} · ${esc(s.framing)}</div><div class="d">${esc(s.prompt)}</div></div><span class="chip">${s.seconds}s</span></div>`).join('')}</div></div></div></div>`;
    }
    return html`<div class="page">${pt(t('界面索引'), t('所有界面均可通过左侧导航、顶栏菜单或本页直达'))}
      <div class="grid-4">${[
        ['#/home', '首页'], ['#/inspiration', 'Inspiration'], ['#/show/discovery', 'Pavo.Show · Discovery'], ['#/show/marketing', 'Creative Marketing'],
        ['#/mode/freeform', 'Freedom creation'], ['#/mode/3d-previs', '3D previs'], ['#/discovery/tools', 'Creative Tools'], ['#/short-drama', '短剧首页'],
        ['#/playlet', '短剧项目列表'], ['#/playlet/generate', 'Generate Script'], ['#/playlet/upload', 'Upload Script'], ['#/playlet/publish', 'Publish Short Drama'],
        ['#/my-work', 'My Work'], ['#/skills', '技能墙'], ['#/skills/new', 'New Skill'], ['#/assets/main', 'Creative assets'],
        ['#/templates', '模板库'], ['#/canvas', 'Project 入口'], ['#/canvas/project/p-canvas-1', '无限画布'], ['#/canvas/publish', 'My Work 发布'], ['#/mobile', 'Pavo App'], ['#/upgrade', 'Upgrade'],
        ['#/account', 'Account information'], ['#/account/credits', 'Credit Management'], ['#/account/subscription', 'Subscription'], ['#/watermark', 'Watermark'],
        ['#/studio/settings', '项目设置'], ['#/studio/readiness', '交付检查'], ['#/studio/updates', '版本更新'], ['#/studio/generate', '批量生成'],
        ['#/bible', 'Story Bible'], ['#/prompt-lab', '提示词工作台'], ['#/voices', '角色声线槽'],
        ['#/template-hub', '模板 Remix 与审核'], ['#/entity-lock', 'Entity Lock 与风格墙'], ['#/agent', '导演 Agent 与 MCP'],
      ].map(([href, label]) => `<a class="card card-pad index-link" href="${href}">${esc(label)}<span class="accent small">→</span></a>`).join('')}</div></div>`;
  }

  export const PAGES_LIBRARY = {
    renderAssetCategory, renderAssetDetailPage, renderTemplates, renderSkillPage,
    renderNewSkill, renderCanvasProject, projectSubPage, readinessChecks,
  };
