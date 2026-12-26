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
        <div class="row"><input class="search" id="assetSearch" placeholder="搜索资产…"><button class="btn btn-ghost btn-sm" data-action="toast" data-value="已开启批量选择（mock）">Batch Actions</button></div></div>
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
        <p class="muted small" style="margin:8px 0 14px">${esc(t.desc)}</p><div class="row"><span class="small muted">被使用 <b class="num">${t.uses}</b> 次</span><button class="btn btn-ghost btn-sm" style="margin-left:auto" data-action="toast" data-value="已套用模板「${esc(t.name)}」（mock）">套用模板</button></div></article>`).join('')}</div></div>`;
  }

  /* ============ 技能详情独立页（对应 deep-skill-detail） ============ */
  function renderSkillPage(id: string) {
    const m = M(), x = m.skills.find((k) => k.id === id) || m.skills[0];
    return html`<div class="page">${pt(x.name, `${x.category} · ${x.tag}`, html`<a class="btn btn-ghost btn-sm" href="#/skills">← 返回技能墙</a><button class="btn btn-primary btn-sm" data-action="toast" data-value="已生成待审草稿（mock）">生成待审草稿</button>`)}
      <div class="skill-detail-hero"><div class="art">${art(x.id, 'wide')}</div><div class="scrim"></div><span class="badge badge-accent" style="position:absolute;left:18px;bottom:18px">${esc(x.tag)}</span></div>
      <div class="row wrap" style="margin:16px 0">${['Seedance 2.0', 'Seedance 2.5', x.category].map((t) => html`<span class="chip">${esc(t)}</span>`).join('')}</div>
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
          <form class="fields" data-action="assistant" style="margin-top:14px"><label>技能名称<input placeholder="例如：反转短剧开场设计" required></label><label>描述与输入要求<textarea rows="3" placeholder="描述触发条件、视觉风格与输出格式"></textarea></label><button class="btn btn-primary btn-sm" type="submit">与 Agent 创建</button></form></div>
        <div class="card card-pad"><span class="badge">方式二</span><h3 style="font-size:16px;margin:10px 0">Import Existing Skill</h3><p class="muted small">Upload a SKILL.md file or Skill folder</p>
          <div class="creator-drop" style="margin-top:14px"><label class="btn btn-ghost btn-sm">↑ 选择 SKILL.md 或文件夹<input type="file" accept=".md,.zip" hidden></label><p class="muted small" style="margin-top:10px">导入后先进入待审列表，审核通过才出现在技能墙。</p></div>
          <button class="btn btn-primary btn-sm" style="margin-top:12px" data-action="toast" data-value="已导入 SKILL.md 至待审列表（mock）">导入技能</button></div>
      </div></div>`;
  }

  /* ============ 画布项目详情（对应 deep-project-detail） ============ */
  function renderCanvasProject(id: string) {
    const m = M(), nodes = S().canvasNodes || [];
    return html`<div class="canvas-page">
      <div class="canvas-side"><div class="canvas-side-head"><a class="back" href="#/canvas">←</a><span class="pname">${esc(m.activeProject.name)}</span></div>
        <button class="canvas-create-btn" data-action="toast" data-value="已新建画布项目（mock）">Create New Project</button>
        <div class="canvas-elements-head"><span>Canvas Elements ▾</span><span>All ▾</span><span>⌕</span></div>
        <div class="canvas-elements-list">${['Character Four Views', 'Reference to generate video', 'Voice clone', 'Image', 'Video', 'Audio'].map((x) => html`<div class="canvas-elem"><span class="canvas-elem-dot"></span>${esc(x)}</div>`).join('')}</div>
        <div class="canvas-side-foot"><button class="btn btn-quiet btn-sm" style="width:100%" data-action="toast" data-value="已打开聊天面板（mock）">▭ New Chat</button><p class="muted small">Each Skill starts a new chat</p></div></div>
      <div class="canvas-surface" id="canvasSurface" title="双击空白处创建节点">
        <div class="canvas-center"${nodes.length ? ' hidden' : ''}><p class="small muted">✦ Double-click canvas to freely create nodes</p>
          <div class="canvas-quick"><button class="quick-node q-purple" data-action="quick-node" data-value="Character Four Views">◎ Character Four Views</button>
            <button class="quick-node q-blue" data-action="quick-node" data-value="Reference to generate video">◈ Reference to generate video</button>
            <button class="quick-node q-orange" data-action="quick-node" data-value="Voice clone">♫ Voice clone</button></div>
          <p class="muted small" style="margin-top:14px">Press enter or space to select a node · arrow keys to move · delete to remove</p></div>
        ${nodes.map((n) => `<div class="canvas-node" style="left:${n.x}px;top:${n.y}px"><div class="art">${art(n.title, 'wide')}</div><div class="scrim"></div><span>${esc(n.title)}</span></div>`).join('')}
        <div class="canvas-tool-left"><button data-action="toast" data-value="网格视图">▦</button><button data-action="toast" data-value="自动布局">▥</button><button data-action="toast" data-value="设置">⚙</button><span class="num">60%</span></div>
        <div class="canvas-tool-center"><button class="primary" data-action="quick-node" data-value="新节点">+</button><button data-action="reset">↺</button><button data-action="assistant-open">▭</button><button data-action="toast" data-value="Shuffle 推荐技能">⤨</button></div></div>
      <div class="canvas-top-right"><button class="btn btn-ghost btn-sm" data-action="toast" data-value="分享链接已复制">↗ Share</button><button class="btn btn-primary btn-sm" data-action="quote-modal">✦ Agent</button></div>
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
        <div class="list-item"><span class="rev">ASSET</span><div class="grow"><div class="t">角色「林歌」新增 v2 候选</div><div class="d">影响 12 处镜头引用 · 既有镜头引用 v1 不变</div></div>${badge('needsUpdate', 'warn')}<button class="btn btn-quiet btn-sm" data-action="asset-detail" data-value="e-linge">查看版本</button></div></div>${apiList}</div>`;
    }
    if (kind === 'generate') {
      return html`<div class="page proj-sub">${projHead(kind)}${pt(t('批量生成与任务'), t('确认报价与预算原子性后才创建任务，重复确认返回同一批次'))}
        <div class="tabs-bar"><div class="row wrap"><button class="btn btn-primary btn-sm" data-action="quote-modal" data-count="4" data-scope="第 1 集 · 镜头 1–4">批量生成图片</button><button class="btn btn-ghost btn-sm" data-action="quote-modal" data-count="2" data-kind="video" data-scope="第 1 集 · 镜头 1–2">生成视频</button><button class="btn btn-ghost btn-sm" data-action="quote-modal" data-count="2" data-kind="audio" data-scope="第 1 集 · 对白配音">配音合成</button></div></div>
        ${pt(t('任务队列'), `${m.tasks.length} 个任务 · 点击右上角查看任务抽屉`)}
        <div class="list">${m.tasks.map((t) => html`<div class="list-item"><div class="grow"><div class="t">${esc(t.label)} · 第 ${t.episode} 集 镜头 ${t.shot}</div><div class="d">${esc(t.model)} · ${t.time} · ${t.percent}%</div></div><span class="badge ${t.status === 'succeeded' ? 'badge-success' : t.status === 'running' ? 'badge-accent' : t.status === 'failed' ? 'badge-danger' : 'badge-warn'}">${esc(t.status)}</span></div>`).join('')}</div></div>`;
    }
    if (kind === 'prompt') {
      return html`<div class="page proj-sub">${projHead(kind)}${pt(t('提示词与风格设定'), t('镜头提示词引用固定输入版本，避免重排后串镜'), html`<a class="btn btn-ghost btn-sm" href="#/prompt-lab">组合式提示词工作台 →</a>`)}
        <div class="grid-2"><div class="card card-pad"><h3 style="font-size:14px;margin-bottom:10px">全局风格</h3><div class="fields"><label>视觉风格<input value="${esc(m.activeProject.style)}"></label><label>画幅<select><option>${esc(m.activeProject.ratio)}</option><option>9:16</option></select></label><label>模型基线<input value="Seedance 2.5 / Kling 2.1"></label></div><button class="btn btn-primary btn-sm" style="margin-top:12px" data-action="toast" data-value="风格设定已保存至草稿（mock）">保存草稿</button></div>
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
