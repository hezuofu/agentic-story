import { formatNumber, html, msg, selectLocale, t as translate } from './i18n.js';
/* 漫剧工坊 · 前端 SPA 路由与交互（TS 实现，默认走真实 API，?api=0 可切离线 mock） */
import { MOCK as M, STATE as S } from './store.js';
import { art, badge, credits, esc } from './format.js';
import { API } from './api.js';
import { closeModal, openModal, toast } from './ui.js';
import { EXTRA } from './views-extra.js';
import { PAGES_SHOW } from './views-show.js';
import { PAGES_PLAYLET } from './views-playlet.js';
import { PAGES_ACCOUNT } from './views-account.js';
import { PAGES_LIBRARY } from './views-library.js';
import { VIEWS_CANVAS } from './views-canvas.js';
import { WORKFLOW } from './views-workflow.js';
import type { ApiResult, Shot, TakeKind } from './types.js';
  const E = EXTRA;
  const byId = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
  const app = byId('app');
  const drawer = byId('taskDrawer');
  const drawerBody = byId('taskDrawerBody');

  const go = (hash: string): void => { location.hash = hash; };



  /* ============ 导航（对齐 Pavo 实测左侧图标栏与右上角胶囊） ============ */
  const railItems = [
    ['home', '灵感', 'spark', '#/home'],
    ['short', '短剧', 'film', '#/creator'],
    ['skills', '技能', 'spark', '#/skills'],
    ['canvas', '画布', 'grid', '#/canvas'],
    ['project', '项目', 'layers', '#/studio/outline'],
    ['assets', '资产', 'cube', '#/assets'],
    ['3dbox', '3D-BOX', 'cube', '#/3dbox'],
    ['cli', 'Pavo CLI', 'terminal', '#/cli'],
    ['mobile', 'Mobile', 'phone', '#/mobile'],
    ['settings', 'Settings', 'gear', '#/settings'],
  ];

  function renderRail(route: string) {
    const nav = byId('railNav');
    nav.innerHTML = railItems.map(([key, label, icon, href], i) =>
      `${i === 6 ? html`<div class="rail-sep"></div>` : ''}<button class="rail-btn" data-action="rail" data-value="${key}" data-href="${href}" title="${esc(translate(label))}" aria-label="${esc(translate(label))}"${route === key ? ' data-active' : ''}>${M.icon(icon)}</button>`
    ).join('');
  }
  function renderTopNav() {
    const api = API;
    byId('topNav').innerHTML = api
      ? html`<button class="api-chip${api.connected ? ' live' : ''}" data-action="api-panel" title="数据源与 API 连接状态">${api.connected ? '● LIVE' : api.enabled ? translate('◌ API 未连接') : '○ MOCK'}</button>`
      : '';
    byId('creditNum').textContent = formatNumber(credits());
  }
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', S.theme);
    localStorage.setItem('manju-theme', S.theme);
  }

  /* ============ 首页（对齐 Pavo 实测首页） ============ */
  function renderHome() {
    const mode = S.homeMode;
    const tabs = ['Pavo.Show', 'Discovery', 'Canvas', 'Short Drama', 'Marketing'];
    const works = S.showTab === 'Pavo.Show' ? M.showWorks : M.showWorks.filter((w) => w.tab === S.showTab);
    return html`<div class="hero-glow" aria-hidden="true"><div class="glow-a"></div><div class="glow-b"></div></div>
      ${localStorage.getItem('manju-banner-closed') ? '' : html`<div class="home-banner" id="homeBanner"><span class="banner-spark">✦</span><b>Heyyyan series models newly launched</b><span class="sep-dot">·</span><span>Up to 18% off</span><button data-action="banner-close" aria-label="关闭">✕</button></div>`}
      <section class="page home-top">
        <h1>What do you want to create today?</h1>
        ${API.enabled ? html`<nav class="row wrap" aria-label="项目操作">${app.dataset.role === 'owner' || app.dataset.role === 'editor' ? html`<a class="btn btn-primary btn-sm" href="#/creator/new">新建项目</a><a class="btn btn-ghost btn-sm" href="#/creator/import">导入剧本</a>` : ''}${API.connected && !M.projects.length ? html`<span>暂无项目</span>` : ''}</nav>` : ''}
        <div class="seg creation-modes"><button class="seg-item" data-action="home-mode" data-value="freedom"${mode === 'freedom' ? ' data-active' : ''}>Freedom creation</button>
          <button class="seg-item" data-action="home-mode" data-value="3d"${mode === '3d' ? ' data-active' : ''}>3D previs workspace</button></div>
        <form class="free-composer" data-action="free-submit">
          <textarea name="prompt" rows="3" placeholder="Just give instructions or upload references, Pavo will handle everything for you"></textarea>
          <div class="free-composer-bar"><div class="row"><label class="round-btn" data-action="ref-upload" title="添加参考">${API.enabled ? html`<input type="file" data-action="ref-file" hidden>${'' }` : ''}+</label>
            <button type="button" class="pill-sm" title="当前创作由 Agent 模式承接：提交后会创建真实项目草稿">✦ Agent ▾</button>
            <button type="button" class="round-btn" disabled title="工具设置将随批次 D 的模型能力注册表开放">⚙</button>
            <button type="button" class="round-btn" disabled title="高级设置将随批次 D 的能力注册表开放">◎</button></div>
            <button class="btn btn-primary btn-sm" type="submit">Send</button></div>
        </form>
        <nav class="bento home-bento">
          <a class="bento-card" href="#/creator"><div class="art">${art('bento-short-drama', 'tile')}</div><div class="scrim"></div><div class="content"><h3>Short Drama</h3><p>Spatial storytelling, a new paradigm for short drama</p></div></a>
          <a class="bento-card" href="#/canvas"><div class="art">${art('bento-infinite-canvas', 'tile')}</div><div class="scrim"></div><div class="content"><h3>Infinite Canvas</h3><p>Boundless canvas, limitless ideas</p></div></a>
          <a class="bento-card" href="#/skills"><div class="art">${art('bento-skills', 'tile')}</div><div class="scrim"></div><span class="corner">${M.icon('arrow')}</span><div class="content"><h3>Path-Guided FPV Flythrough</h3><p>100+ Skills <span class="more-link">More →</span></p></div></a>
        </nav>
      </section>
      <section class="show-section">
        <div class="show-head"><div class="show-tabs">${tabs.map((tab) => `<button class="show-tab" data-action="show-tab" data-value="${esc(tab)}"${S.showTab === tab ? ' data-active' : ''}>${esc(translate(tab))}</button>`).join('')}</div>
          <input class="search" data-action="show-search" placeholder="搜索作品…" aria-label="搜索作品"></div>
        <div class="show-masonry">${works.map((w) => `<article class="show-card${w.span ? ' span-2' : ''}" data-action="show-detail" data-value="${w.id}" data-search="${esc((w.title + ' ' + (w.synopsis || '')).toLowerCase())}"><div class="show-cover" style="height:${w.h}px"><div class="art">${art(w.seed, 'wide')}</div><div class="scrim"></div></div><div class="show-title">${esc(w.title)}</div></article>`).join('')}</div>
      </section>`;
  }

  /* ============ AI Script Creator（对应实测 /playlet/list） ============ */
  function renderCreator(route?: string) {
    if (API.enabled && (route === 'new' || route === 'import')) {
      const importing = route === 'import';
      const label = translate(importing ? '导入剧本' : '创建项目');
      return html`<section class="creator-page"><h1>${importing ? label : translate('新建项目')}</h1><div class="creator-box">
        <form class="creator-inner fields" data-action="composer-submit"><label>项目名称<input name="name" maxlength="120" required></label>
        <label>画幅<select name="aspectRatio"><option>9:16</option><option>16:9</option><option>1:1</option></select></label>
        <label>集数<input name="plannedEpisodes" type="number" min="1" max="100" value="1" required></label>
        ${importing ? html`<label>剧本正文<textarea name="script" rows="8" required></textarea></label>` : ''}
        <button class="btn btn-primary" type="submit">${label}</button></form></div></section>`;
    }
    const mode = S.composerMode;
    const listed = S.projectTab === 'featured' ? M.projects.filter((x) => x.featured) : M.projects;
    return html`<section class="creator-page">
      <h1>AI Script Creator</h1><p class="creator-sub">Create Your Next Hit Short Drama with AI</p>
      <div class="creator-box">
        <div class="creator-tabs"><button class="creator-tab${mode === 'upload' ? ' active' : ''}" data-action="composer-mode" data-value="upload">↑ Upload My Script</button>
          <button class="creator-tab${mode === 'ai' ? ' active' : ''}" data-action="composer-mode" data-value="ai">▤ Generate Script with AI</button></div>
        <form class="creator-inner" data-action="composer-submit">
          <div class="creator-drop">
            ${mode === 'upload' ? html`<div class="row" style="justify-content:center;margin-bottom:14px"><label class="creator-pill${S.pasteMode ? '' : ' active'}">↑ Upload My Script<input type="file" accept=".txt,.md,.markdown,.docx" data-action="upload-script" hidden></label>
                <button type="button" class="creator-pill${S.pasteMode ? ' active' : ''}" data-action="paste-mode" data-value="paste">Paste Script</button></div>
              ${S.pasteMode ? html`<textarea name="script" rows="7" placeholder="Paste your script here. Supports TXT/DOCX/Markdown formats; up to 100,000 characters">${esc(S.uploadedScript || '')}</textarea><div class="creator-count num">0 / 100000</div>`
                : html`<div class="drop-hint"><p>Supports TXT/DOCX/Markdown formats; script length up to 100,000 characters. Drag and drop here to upload</p></div>`}`
              : html`<textarea name="idea" rows="7" placeholder="Enter your story ideas here. You can include story setting, protagonist traits, plot, ending, etc..."></textarea><div class="creator-count num">0 / 100000</div>`}
          </div>
          <div class="creator-footer"><div class="row wrap">
            <label class="creator-pill">✧ <select name="style" aria-label="风格"><option value="cinematic">电影写实</option><option value="animation">动画</option><option value="comic">漫画</option><option value="documentary">纪实</option></select></label>
            <label class="creator-pill">▯ <select name="aspectRatio" aria-label="画幅"><option>9:16</option><option>16:9</option><option>1:1</option></select></label>
            <label class="creator-pill num">集 <input name="plannedEpisodes" type="number" min="1" max="100" value="1" style="width:52px;background:none;border:none;color:inherit;font:inherit;text-align:center"></label>
            </div>
            <button class="btn btn-primary btn-sm" type="submit">Start Creating</button></div>
        </form>
      </div>
      <div class="creator-projects-head"><div class="row"><span class="creator-tab-label${S.projectTab === 'mine' ? ' active' : ''}" data-action="project-tab" data-value="mine">My Projects</span>
        <span class="creator-tab-label${S.projectTab === 'featured' ? ' active' : ''}" data-action="project-tab" data-value="featured">Featured Projects</span></div>
        <a class="creator-pill" href="#/playlet">Manage</a></div>
      <div class="creator-project-grid">${listed.map((x) => html`<article class="creator-project"><a class="creator-cover" href="${API.enabled ? `/?project=${encodeURIComponent(x.id)}#/studio/outline` : `#/playlet/${x.id}/outline`}" aria-label="${esc(x.name)}"><div class="art">${art(x.seed, 'wide')}</div><div class="scrim"></div></a>
        <div class="creator-meta"><div class="row"><b>${esc(x.name)}</b><span class="spacer"></span><a class="icon-btn-sm" href="${API.enabled ? `/?project=${encodeURIComponent(x.id)}#/studio/overview` : `#/playlet/${x.id}/outline`}" title="打开项目概览" aria-label="打开项目概览">···</a></div>
        <div class="small muted num">${x.episodes} Episodes · ${x.updated}</div></div></article>`).join('')}</div>
    </section>`;
  }

  /* ============ 工作台公共框架（对齐 Pavo 三段胶囊进度条） ============ */
  function studioShell(page: string, stage: string, body: string) {
    const p = M.activeProject;
    const done: Record<string, boolean> = { outline: p.scriptCompleted, assets: true, episodes: false };
    const steps = [
      ['outline', 'Script Outline', '#/studio/outline'],
      ['assets', 'Asset Library', '#/studio/assets'],
      ['episodes', 'Episode Videos', '#/studio/episodes'],
    ];
    const pipeline = html`<nav class="pipeline" aria-label="制作阶段">${steps.map(([key, en, href], i) => {
      const complete = done[key] && key !== stage;
      return `<a class="pipeline-step${key === stage ? ' current' : ''}${complete ? ' done' : ''}" href="${href}"${key === stage ? ' aria-current="page"' : ''}>${complete ? '✓' : `${i + 1}.`} ${translate(en)}</a>${i < 2 ? html`<span class="pipeline-arrow" aria-hidden="true">›</span>` : ''}`;
    }).join('')}</nav>`;
    const ext = [
      ['项目概览', '#/studio/overview', 'overview'],
      ['分镜与镜头', '#/studio/board', 'board'],
      ['媒体中心', '#/studio/media', 'media'],
      ['项目文件', '#/studio/files', 'files'],
      ['时间线', '#/studio/timeline', 'timeline'],
      ['发行与本地化', '#/studio/release', 'release'],
      ['批量生成', '#/studio/generate', 'generate'],
      ['提示词设定', '#/studio/prompt', 'prompt'],
      ['交付检查', '#/studio/readiness', 'readiness'],
      ['版本更新', '#/studio/updates', 'updates'],
      ['项目设置', '#/studio/settings', 'settings'],
      ['模板库', '#/templates', 'templates'],
      ['界面索引', '#/help', 'help'],
    ];
    const episodeLinks = M.episodes.map((e) =>
      html`<a class="studio-episode" href="#/studio/board/${e.id}"${S.episodeId === e.id ? ' aria-current="true"' : ''}>第 ${e.number} 集 · ${esc(e.title)}</a>`).join('');
    return html`<div class="studio-head"><div class="row"><a class="back" href="#/creator">←</a><span class="pname">${esc(p.name)}</span></div>
      ${pipeline}
      <div class="right">${p.needsUpdate ? badge('3 镜 needsUpdate', 'warn') : ''}<button class="btn btn-ghost btn-sm" data-action="conflict-modal">409 冲突</button>
      <button class="btn btn-ghost btn-sm" data-action="toggle-studio-right">写作助理 / 任务</button></div></div>
      <div class="studio-ext"><span class="small muted">延展制作</span>${ext.map(([label, href, key]) =>
        `<a href="${href}"${page === key ? ' data-active' : ''}>${translate(label)}</a>`).join('')}
        <details class="studio-ep-switch"><summary>切换剧集 ▾</summary><div class="studio-ep-pop">${episodeLinks}</div></details></div>
      <div class="studio-body"><div class="studio-main">${body}</div>
      <aside class="studio-right" id="studioRight"${S.showStudioRight ? '' : ' hidden'}><details class="studio-inspector" open><summary>写作助理</summary><div class="studio-chat">
        <div class="turn"><p><strong>你</strong></p><p>把第 1 集开场改得更克制，保留第 5 秒悬念。</p><p><strong>写作助理</strong></p><p>已生成待审草稿，附 3 条原文证据；未改动已采用剧本。</p></div>
        <form class="fields" data-action="assistant"><label>消息<textarea name="message" rows="2" placeholder="从一段创意开始，或调整当前剧本"></textarea></label><button class="btn btn-primary btn-sm">发送</button></form></div></details>
        <details class="studio-inspector" open><summary>项目任务</summary><div class="inspector-body">${taskListHtml()}</div></details></aside></div>`;
  }
  function taskListHtml() {
    return html`<div class="task-list">${M.tasks.slice(0, 4).map((t) => html`<div class="task-item" data-action="task-drawer"><div class="row"><span>${esc(t.label)} · 第 ${t.episode} 集</span>${badge(t.status === 'succeeded' ? '完成' : t.status === 'running' ? '处理中' : t.status === 'needs_review' ? '待核对' : '失败', t.status === 'succeeded' ? 'success' : t.status === 'failed' ? 'danger' : 'warn')}</div>
      <div class="meta">${esc(t.model)} · ${t.time}</div><div class="task-bar"><i style="width:${t.percent}%"></i></div></div>`).join('')}</div>`;
  }

  /* ============ 阶段 1 · Script Outline（对齐实测窄栏 + 底部浮动条） ============ */
  function outlineView() {
    const p = M.activeProject;
    return html`<div class="stage-narrow">
      <h1 class="stage-title">${esc(p.name)}</h1>
      <div class="style-line"><span class="style-tag">▣ Video Style: ${esc(p.style)}</span><span class="style-tag">▯ Aspect Ratio: ${esc(p.ratio)}</span></div>
      <div class="card synopsis-card">
        <div class="syn-row"><label>Synopsis</label><div></div></div>
        <div class="syn-row"><label>Episodes</label><div class="num">${p.episodes}</div></div>
        <div class="syn-row"><label>Story Type</label><div>${esc(p.storyType)}</div></div>
        <div class="syn-row"><label>Target Audience</label><div>${esc(p.audience)}</div></div>
        <div class="syn-row"><label>Synopsis Outline</label><p>${esc(p.outline)}</p></div>
      </div>
      <div class="card script-content"><div class="row"><h3>Script Content</h3><span class="spacer"></span><button class="icon-btn-sm" data-action="history-modal" title="稿件历史与修订基线">···</button></div>
        ${M.episodes.slice(0, 2).map((ep, i) => `<details class="episode-block"${i === 0 ? ' open' : ''}><summary><span class="caret">▾</span><b>Episode ${ep.number} ${esc(ep.title)}</b>${badge(ep.status, ep.status === 'Completed' ? 'success' : 'warn')}<span class="spacer"></span><span class="small muted">${ep.characters} Characters | ${ep.scenes} Scene</span></summary>
          <div class="episode-body">${M.scriptScenes.map((sc) => html`<div class="scene-block"><h4>${sc.code}</h4><div class="scene-meta">时空：${esc(sc.title)}</div><div class="scene-meta">出场角色：${esc(sc.characters)}</div><p>${esc(sc.text).replace(/\n/g, html`<br>`)}</p></div>`).join('')}
            <div class="actions" style="margin-top:12px"><button class="btn btn-ghost btn-sm" data-action="scene-edit" data-value="${esc(ep.id)}">编辑场次</button><a class="btn btn-quiet btn-sm" href="#/studio/board/${ep.id}">查看分镜 →</a></div></div></details>`).join('')}
      </div></div>
      <div class="stage-footer"><span class="footer-orb">✦</span><span class="stage-footer-msg">Script organized. Assets are ready to be generated.</span><span class="spacer"></span>
        <button class="btn btn-quiet btn-sm" data-action="conflict-modal">模拟 409 冲突</button><a class="btn btn-white btn-sm" href="#/studio/assets">Next</a></div>`;
  }

  /* ============ 阶段 2 · Asset Library（对齐实测横排卡与绿色提示条） ============ */
  function assetsView() {
    const tabs = [['all', 'All'], ...Object.entries(M.entityKinds).map(([k, label]) => [k, label === '人物' ? 'Characters List' : label === '地点' ? 'Scenes List' : label === '道具' ? 'Props List' : 'Looks List'])];
    const kind = S.assetCategory;
    const list = M.entities.filter((e) => kind === 'all' || e.kind === kind);
    const label = M.entityKinds[kind] || '人物';
    return html`<div class="assets-page">
      <div class="assets-top"><div class="assets-tabs-wrap"><div class="count-tabs">${tabs.map(([k, name]) =>
        `<button class="count-tab asset-tab" data-action="asset-cat" data-value="${k}"${kind === k ? ' data-active' : ''}>${esc(translate(name))}</button>`).join('')}</div>
        <div class="asset-tip-bubble">Before generating assets, please note that generated versions are bound to shots, not names</div></div>
        <div class="assets-sync"><button class="btn btn-quiet btn-sm" data-action="sync-assets">↻ Sync Assets</button>
          <span class="small muted">Auto Sync</span><span class="switch" role="switch" aria-checked="${S.autoSync}" data-action="toggle-sync"></span></div></div>
      <div class="asset-add-bar"><div><b>Add New ${esc(translate(label === '人物' ? '角色实体' : label))}</b><p>Create a Blank Character or Add from Library.</p></div>
        <button class="btn btn-white btn-sm" data-action="add-entity">+ Add</button></div>
      <div class="asset-row-grid">${list.map((e) => `<article class="asset-mini" id="entity-${e.id}">
        <div class="asset-mini-portrait"><div class="art">${art(e.name + e.id, 'portrait')}</div><div class="scrim"></div>
          ${e.adopted ? html`<span class="corner-mark">✓</span>` : ''}</div>
        <div class="asset-mini-body"><div class="row"><b>${esc(e.name)}</b><span class="spacer"></span>
          <button class="icon-btn-sm" data-action="asset-detail" data-value="${e.id}" title="候选版本与引用关系">···</button></div>
          <div class="variant-line">Variant Added <b class="num">${e.adopted}/${e.variants}</b><span class="spacer"></span><button class="icon-btn-sm" data-action="asset-detail" data-value="${e.id}">+</button></div>
          <div class="asset-mini-bottom"><button class="btn btn-generate btn-sm" data-action="quote-modal" data-count="1" data-scope="${esc(e.name)} · 生成变体">✦ Generate</button>
            <div class="asset-thumbs">${e.variantsList.map((v, i) => `<span title="${esc(v)}"${i < e.adopted ? ' data-current' : ''}>${esc(v.slice(0, 1))}</span>`).join('')}</div></div></div></article>`).join('')}</div>
      <p class="asset-foot-note small muted">镜头绑定具体资产版本而非名称 · 新增变体只影响后续镜头，既有镜头保持原版本；变体采用与引用镜头见卡片「···」。</p></div>
      <div class="stage-footer"><span class="footer-orb">✦</span><span class="stage-footer-msg">The assets on this page will be used throughout ...</span><span class="spacer"></span>
        <button class="btn btn-quiet btn-sm" data-action="quote-modal" data-count="${list.length}">Generate All Character Images</button><a class="btn btn-white btn-sm" href="#/studio/episodes">Next</a></div>`;
  }

  /* ============ 阶段 3 · Episode Videos（对齐实测双列宽卡） ============ */
  function episodesView() {
    return html`<div class="episodes-page">
      <div class="row" style="margin-bottom:20px"><h1 class="stage-title">${M.episodes.length} Episodes</h1><span class="spacer"></span>
        <button class="btn btn-ghost btn-sm" data-action="episode-new">+ New Episode</button>
        <button class="btn btn-white btn-sm" data-action="bulk-select"${S.bulkMode ? ' data-active' : ''}>Bulk Select</button></div>
      <div class="episode-row-grid">${M.episodes.map((e) => html`<article class="episode-wide${S.bulkMode && (S.bulkSelection || []).includes(e.id) ? ' selected' : ''}"${S.bulkMode ? ` data-action="bulk-toggle" data-value="${esc(e.id)}" style="cursor:pointer"` : ''}>
        <div class="episode-wide-num num">${e.number}</div>
        <div class="episode-wide-thumb"><div class="art">${art('ep' + e.number, 'wide')}</div><div class="scrim"></div><span class="thumb-play">▣</span></div>
        <div class="episode-wide-body"><div class="row"><b>${esc(e.title)}</b><span class="spacer"></span>
          <button class="icon-btn-sm" data-action="toast" data-value="第 ${e.number} 集：${esc(e.synopsis)}">···</button></div>
          <div class="small muted num">${e.characters} Characters | ${e.scenes} Scene</div>
          <div class="row" style="margin-top:12px"><button class="btn btn-white btn-sm" data-action="quote-modal" data-count="${e.shots || 4}" data-scope="第 ${e.number} 集 · ${esc(e.title)}">Generate Storyboard Script</button></div></div></article>`).join('')}</div>
      ${S.bulkMode ? html`<div class="notice-bar" style="margin-top:12px">批量选择模式：已选 ${(S.bulkSelection || []).length} 集。选择后点下方按钮，进入报价确认后批量生成分镜脚本。<span class="spacer"></span>
        <button class="btn btn-primary btn-sm" data-action="bulk-generate" ${(S.bulkSelection || []).length ? '' : 'disabled'}>批量生成已选剧集</button></div>` : ''}
      <p class="asset-foot-note small muted">每集先核对角色数与场景数，再生成分镜脚本；提交前展示可取得价格与次数确认，确认前无任务、无扣费。</p></div>
      <div class="stage-footer"><span class="footer-orb">✦</span><span class="stage-footer-msg">分镜采用后可单镜或批量提交生成；导出使用固定输入版本。</span><span class="spacer"></span>
        <a class="btn btn-quiet btn-sm" href="#/studio/timeline">时间线工作台</a><a class="btn btn-white btn-sm" href="#/studio/timeline">Next</a></div>`;
  }

  /* ============ 分镜与多 Take ============ */
  function boardView() {
    const ep = M.episodes.find((e) => e.id === S.episodeId) || M.episodes[0];
    if (API.snapshot.contextError || !ep) return html`<p class="empty-state">${esc(API.snapshot.contextError || '暂无剧集')}</p>`;
    return html`<a class="back" href="#/studio/episodes">← 返回分集视频</a>
      <div class="panel-title"><div><h1>第 ${ep.number} 集 · ${esc(ep.title)}</h1><p>${M.shots.length} 个镜头 · 3 个已采用画面 · 双修订基线：${M.activeProject.scriptRevision} / ${M.activeProject.configBaseline}</p></div>
        <div class="panel-actions"><button class="btn btn-ghost btn-sm" data-action="conflict-modal">冲突演示</button>
        <button class="btn btn-primary btn-sm" data-action="quote-modal" data-count="${M.shots.length}" data-scope="第 ${ep.number} 集 · 批量 ${M.shots.length} 镜">批量生成</button></div></div>
      ${M.activeProject.needsUpdate ? html`<div class="notice-bar"><span>上游剧本变更：3 个镜头标记为 needsUpdate，既有素材继续引用已固定版本，不自动替换。</span><span class="spacer"></span><button class="btn btn-ghost btn-sm" data-action="quote-modal" data-count="3" data-scope="局部更新 · 3 镜">局部更新</button></div>` : ''}
      ${M.shots.map((shot) => `<article class="shot-row" id="shot-${shot.index}"><div class="shot-head"><h4>${shot.title} · ${shot.seconds} 秒</h4>
        <span class="version-chip">${esc(shot.framing)}</span><span class="version-chip">${shot.entities.map(esc).join(' · ')}</span><span class="spacer"></span>
        <button class="btn btn-quiet btn-sm" data-action="shot-edit" data-value="${shot.index}">编辑镜头</button></div>
        <div class="shot-grid"><div class="shot-pane"><h5>画面描述 <span>${shot.seconds}s</span></h5><p>${esc(shot.description)}</p>
          <p class="small muted" style="margin-top:10px">提示词：${esc(shot.prompt)}</p>
          <div class="actions" style="margin-top:12px"><button class="btn btn-ghost btn-sm" data-action="quote-modal" data-count="1" data-scope="${shot.title}">单镜生成</button>
            <button class="btn btn-quiet btn-sm" data-action="shot-move" data-value="${shot.index}:up" title="上移并生成新分镜草稿">↑ 上移</button>
            <button class="btn btn-quiet btn-sm" data-action="shot-move" data-value="${shot.index}:down" title="下移并生成新分镜草稿">↓ 下移</button></div></div>
        ${(['image', 'video', 'audio'] as TakeKind[]).map((kind) => {
          const takes = shot.takes[kind] || [];
          const adopted = takes.find((t) => t.adopted);
          return html`<div class="shot-pane"><h5>${kind === 'image' ? '参考图' : kind === 'video' ? '视频' : '音频'} ${adopted ? badge('已采用', 'accent') : badge('未采用', '')}</h5>
            <div class="shot-media">${adopted ? html`<div class="art">${art(shot.index + kind + adopted.id, kind === 'audio' ? 'portrait' : 'wide')}</div>` : '未采用'}</div>
            <div class="take-list">${takes.map((t) => `<div class="take-item"${t.adopted ? ' data-adopted' : ''}><span class="grow">${esc(t.name)}</span>
              ${t.adopted ? badge('采用', 'accent') : `<button data-action="adopt-take" data-value="${shot.index}:${kind}:${t.id}">采用</button>`}</div>`).join('')}</div>
            <div class="actions" style="margin-top:8px"><button class="btn btn-quiet btn-sm" data-action="take-modal" data-value="${shot.index}:${kind}">比较 ${takes.length} 个 Take</button>
            <button class="btn btn-quiet btn-sm" data-action="quote-modal" data-count="1" data-scope="${shot.title} · ${kind}">生成</button></div></div>`;
        }).join('')}</div></article>`).join('')}
      <div class="stage-footer"><span class="dot-accent"></span><span class="stage-footer-msg">同镜头可保留多个 Take；每镜每类型仅一个采用版本，所有镜头采用画面后可创建时间线。</span><span class="spacer"></span>
        <a class="btn btn-primary btn-sm" href="#/studio/timeline">创建时间线 →</a></div>`;
  }

  /* ============ 时间线工作台 ============ */
  function timelineView() {
    const on = Boolean(API && API.enabled);
    const live = on ? ((S.live || {}).timeline || null) : null;
    const tl = live && live.current && live.current.tracks;
    const tracks = tl ? {
      video: Array.isArray(tl.video) ? tl.video : [],
      audio: Array.isArray(tl.audio) ? tl.audio : [],
      subtitles: Array.isArray(tl.subtitles) ? tl.subtitles : [],
    } : null;
    const seconds = tracks ? tracks.video.reduce((sum: number, c: any) => sum + (Number(c.duration) || 0), 0) : 0;
    const clip = (c: any, cls = '') => `<span class="clip ${cls}">${esc(String(c.asset || '').slice(0, 8))} v${c.version} · ${c.duration}s</span>`;
    const videoClips = on
      ? (tracks ? tracks.video.map((c: any) => clip(c)).join('') : html`<span class="clip">服务端尚未创建时间线</span>`)
      : M.shots.map((s) => html`<span class="clip">${s.title} · ${s.framing}</span>`).join('');
    const audioClips = on
      ? (tracks ? (tracks.audio.length ? tracks.audio.map((c: any) => clip(c, 'audio')).join('') : html`<span class="clip audio">无音频片段</span>`) : '')
      : html`<span class="clip audio">对白 · 敖光</span><span class="clip audio">对白 · 阿九</span><span class="clip audio">环境音 · 客服大厅</span>`;
    const captionClips = on
      ? (tracks ? (tracks.subtitles.length ? tracks.subtitles.map((c: any) => html`<span class="clip caption">${esc(String(c.text || '').slice(0, 24))}</span>`).join('') : html`<span class="clip caption">无字幕片段</span>`) : '')
      : html`<span class="clip caption">[1-1] 按官方模板…</span><span class="clip caption">可这份模板…</span>`;
    const blockers = on && S.live && S.live.delivery && S.live.delivery.blockers ? S.live.delivery.blockers : [];
    const checks = on ? [
      [live && live.current ? 'ok' : 'warn', '服务端时间线版本', live && live.current ? msg`当前 ${live.current.id.slice(0, 8)} · 固定输入版本` : translate('尚无时间线，需先从已采用镜头创建')],
      [tracks && tracks.video.length ? 'ok' : 'warn', '画面轨道', tracks ? msg`${tracks.video.length} 个片段 · 成片 ${seconds.toFixed(1)} 秒` : translate('未读取')],
      [tracks && tracks.audio.length ? 'ok' : 'warn', '音频轨道', tracks ? msg`${tracks.audio.length} 个片段` : translate('未读取')],
      [tracks && tracks.subtitles.length ? 'ok' : 'warn', '字幕轨', tracks ? msg`${tracks.subtitles.length} 条字幕 · 与片段起点对齐` : translate('未读取')],
      ['ok', '历史导出', msg`${live && live.exports ? live.exports.length : 0} 条服务端导出记录`],
      ...(blockers.length ? [['warn', '交付检查阻断项', blockers.map((blocker: string) => {
        const index = blocker.indexOf('：');
        return index < 0 ? translate(blocker) : `${translate(blocker.slice(0, index))}: ${blocker.slice(index + 1)}`;
      }).join(' · ')]] : []),
    ] : [
      ['ok', '画面轨道完整', '4 / 4 个镜头已采用画面'],
      ['ok', '输入素材版本已固定', '导出记录角色 v1 / 场景 v1'],
      ['warn', '音频越界', '镜头 03 音频超出 0.4 秒，导出前可自动裁切'],
      ['ok', '字幕轨对齐', 'SRT 与 24 帧时间码一致'],
    ];
    const apiBar = on ? html`<div class="notice-bar api-source">数据源：GET /api/projects/&lt;id&gt;/production/episodes/&lt;ep&gt;/timeline；剧集 ${esc(live && live.episode ? live.episode.title : '')} · 素材 ${live && live.assets ? live.assets.length : 0} 个。只读读取，不写库、不创建任务、不扣费。</div>` : '';
    return html`<a class="back" href="#/studio/board/${encodeURIComponent(S.episodeId)}">← 返回分镜</a>
      <div class="panel-title"><div><h1>时间线工作台${live?.episode ? ` · ${esc(live.episode.title)}` : ''}</h1></div>
        <div class="panel-actions">${on && API.hasContext() && ['owner', 'editor'].includes(app.dataset.role || '') ? html`<button class="btn btn-ghost btn-sm" data-action="timeline-sync">从已采用镜头同步</button>` : ''}<button class="btn btn-primary btn-sm" data-action="export-final">导出前检查并导出</button></div></div>
      ${apiBar}
      <div class="timeline-layout"><aside class="preview-stage"><div class="phone-frame"><div class="art">${art('timeline-preview', 'portrait')}</div><div class="overlay">[1-1] 林歌：这份模板，上个月刚被改过。</div></div>
        <div class="row small muted"><span>00:08 / 00:24</span><span class="spacer"></span><span>9:16 · 360×640</span></div></aside>
        <div style="min-width:0"><div class="timeline-tracks"><div class="track-head"><span>多轨时间线</span><span class="small muted">${on ? msg`${tracks?.video.length ?? 0} 画面 / ${tracks?.audio.length ?? 0} 音频 / ${tracks?.subtitles.length ?? 0} 字幕` : translate('24 fps · 3 轨')}</span></div>
          <div class="timeline-lane"><span class="lane-label">画面</span>${videoClips}</div>
          <div class="timeline-lane"><span class="lane-label">音频</span>${audioClips}</div>
          <div class="timeline-lane"><span class="lane-label">字幕</span>${captionClips}</div></div>
          <div class="export-card" style="margin-top:18px"><div class="section-head"><h3>交付前检查</h3><span>${checks.filter((x) => x[0] === 'ok').length} 项通过 · ${checks.filter((x) => x[0] !== 'ok').length} 项提示</span></div>
            <div class="check-list">${checks.map(([state, title, desc]) => html`<div class="check-row"><span class="state ${state}"></span><span>${esc(translate(title))}</span><span class="desc">${esc(desc)}</span></div>`).join('')}</div>
            <div class="notice-bar" style="margin:14px 0 0">缺失或无效轨道阻止提交；历史成片始终从原导出固定版本播放，不受后续改动影响。</div></div></div></div>`;
  }

  /* ============ 媒体中心 ============ */
  function mediaView() {
    const statusTone = (s: string): string => s === 'succeeded' ? 'success' : s === 'failed' ? 'danger' : 'warn';
    const statusText = (s: string): string => ({ queued: '排队中', submitting: '提交中', running: '生成中', succeeded: '可采用', failed: '失败', needs_review: '待核对', cancelled: '已取消' } as Record<string, string>)[s] || s;
    const on = Boolean(API && API.enabled);
    const live = on ? ((S.live || {}).media || null) : null;
    const jobs = live && Array.isArray(live.jobs) ? live.jobs : [];
    const assets = live && Array.isArray(live.assets) ? live.assets : [];
    const rows = on ? jobs.map((j: any) => ({
      id: j.id, label: `${j.kind} · ${j.model}`, episode: j.episode_id ? String(j.episode_id).slice(0, 4) : '—',
      model: j.model || '', time: `尝试 ${j.attempts}${j.error ? ' · ' + j.error : ''}`,
      percent: j.status === 'succeeded' ? 100 : j.status === 'running' ? 64 : 12, status: j.status,
    })) : M.tasks;
    const stats = on ? [
      ['素材文件', `${assets.length} 个`],
      ['成功 / 失败', `${jobs.filter((j: any) => j.status === 'succeeded').length} / ${jobs.filter((j: any) => j.status === 'failed').length}`],
      ['剩余积分', credits().toLocaleString()],
      ['待核对', `${jobs.filter((j: any) => j.status === 'needs_review').length} 项`],
    ] : [['本月已生成', '128 次'], ['成功 / 失败', '121 / 3'], ['剩余积分', credits().toLocaleString()], ['待核对', '1 项']];
    const apiBar = on ? html`<div class="notice-bar api-source">数据源：GET /api/projects/&lt;id&gt;/media；服务端任务 ${jobs.length} 个 · 素材 ${assets.length} 个。只读读取，不写库、不创建任务、不扣费。</div>` : '';
    return html`<div class="panel-title"><div><h1>媒体中心</h1><p>任务租约恢复 · 供应商任务 ID 对账 · 预算原子性校验</p></div>
      <div class="panel-actions"><button class="btn btn-ghost btn-sm" data-action="task-drawer">任务中心</button><button class="btn btn-primary btn-sm" data-action="quote-modal" data-count="4">新建生成批次</button></div></div>
      ${apiBar}
      <div class="meta-grid">${stats.map(([k, v]) => html`<div class="meta-cell"><label>${esc(translate(k))}</label><div class="num">${v}</div></div>`).join('')}</div>
      <div class="list">${rows.length ? rows.map((t: any) => html`<div class="list-item"><span class="rev num">${esc(String(t.id).slice(0, 8))}</span><div class="grow"><div class="t">${esc(t.label)} · 第 ${t.episode} 集 · ${esc(t.model)}</div><div class="d">${esc(t.time)} · ${t.percent}%</div></div>
        ${badge(statusText(t.status), statusTone(t.status))}
        ${t.status === 'failed' ? html`<button class="btn btn-ghost btn-sm" data-action="task-retry" data-value="${esc(String(t.id))}" title="按供应商任务 ID 重试">重试</button>` : ''}
        ${t.status === 'needs_review' ? html`<button class="btn btn-primary btn-sm" data-action="task-reconcile" data-value="${esc(String(t.id))}">核对</button>` : ''}</div>`).join('') : html`<div class="list-item"><div class="grow"><div class="t">服务端暂无生成任务与媒体素材</div><div class="d">确认报价或上传素材后回读</div></div></div>`}</div>`;
  }

  /* ============ 项目概览 / 发行 ============ */
  function overviewView() {
    const steps = [
      ['采用剧本', true, '故事、分集大纲与剧本', '#/studio/outline'],
      ['建立剧集', true, msg`${M.episodes.length} 集`, '#/studio/episodes'],
      ['确认分镜', true, '2 集已采用', '#/studio/board/ep-1'],
      ['准备素材', true, msg`${M.entities.length} 个实体`, '#/studio/assets'],
      ['导出成片', true, msg`${M.exports.length} 个成片交付版本`, '#/studio/release'],
    ];
    return html`<div class="panel-title"><div><h1>制作进度</h1><p>单一数据源 · 继续制作不会自动拆镜或触发付费生成</p></div><a class="btn btn-primary btn-sm" href="#/studio/outline">继续制作 →</a></div>
      <div class="check-list">${steps.map(([name, done, info, href]) => `<a class="check-row" href="${href}"><span class="state ${done ? 'ok' : 'miss'}"></span><span>${esc(translate(String(name)))}</span><span class="desc">${esc(translate(String(info)))}</span>${badge(done ? '已完成' : '待完成', done ? 'success' : 'muted')}</a>`).join('')}</div>`;
  }
  function filesView() {
    if (!API.enabled || !API.projectId) return html`<h1>项目文件</h1><p class="empty-state">请选择项目</p>`;
    if (!API.snapshot.files && !API.snapshot.filesError) return html`<h1>项目文件</h1><p role="status">正在加载文件…</p>`;
    const canEdit = ['owner', 'editor', 'reviewer'].includes(app.dataset.role || '');
    const files: { id: string; name: string; bytes: number }[] = API.snapshot.files?.files ?? [];
    return html`<div class="panel-title"><h1>项目文件</h1></div>
      ${canEdit ? html`<form class="fields" data-action="file-upload"><label>附件<input name="file" type="file" required></label><button class="btn btn-primary btn-sm" type="submit">上传文件</button></form>` : ''}
      ${API.snapshot.filesError ? html`<p role="alert">${esc(API.snapshot.filesError)}</p>` : files.length ? html`<div class="list">${files.map((file) => {
        const id = encodeURIComponent(file.id);
        return html`<div class="list-item wrap"><div class="grow" style="overflow-wrap:anywhere"><b>${esc(file.name)}</b><div class="muted">${file.bytes} 字节</div></div>
          <a class="btn btn-ghost btn-sm" href="/projects/${encodeURIComponent(API.projectId)}/files/${id}" aria-label="下载 ${esc(file.name)}">下载</a>
          ${canEdit ? html`<button class="btn btn-ghost btn-sm" data-action="file-delete" data-value="${id}" aria-label="删除 ${esc(file.name)}">删除</button>` : ''}</div>`;
      }).join('')}</div>` : html`<p class="empty-state">暂无项目文件</p>`}`;
  }

  function releaseView() {
    if (API.enabled) {
      const rows: { export_id: string; episode_id: string; number: number; mode: string; width: number; height: number; status: string }[] = API.snapshot.exports?.items ?? [];
      return html`<div class="panel-title"><h1>发行与本地化</h1><div class="panel-actions"><button class="btn btn-ghost btn-sm" data-action="api-refresh">刷新状态</button><a class="btn btn-primary btn-sm" href="#/studio/timeline">前往时间线</a></div></div>
        ${rows.length ? html`<div class="list">${rows.map((row) => {
          const url = `/projects/${encodeURIComponent(API.projectId)}/production/episodes/${encodeURIComponent(row.episode_id)}/timeline/exports/${encodeURIComponent(row.export_id)}`;
          const status = ({ queued: '排队中', running: '导出中', succeeded: '已成片', failed: '失败' } as Record<string, string>)[row.status] || row.status;
          return html`<div class="list-item wrap"><div class="grow">第 ${row.number} 集 · ${row.width}×${row.height} · ${translate(row.mode === 'preview' ? '预览' : '正式')}</div>${badge(status, row.status === 'succeeded' ? 'success' : 'muted')}
            ${row.status === 'succeeded' ? html`<a class="btn btn-ghost btn-sm" href="${url}/captions" download>字幕</a><a class="btn btn-primary btn-sm" href="${url}?download=1">下载 MP4</a>` : ''}</div>`;
        }).join('')}</div>` : html`<p class="empty-state">暂无导出任务</p>`}`;
    }
    return html`<div class="panel-title"><div><h1>发行与本地化</h1><p>一次母版，多语种字幕与配音，输出各渠道规格</p></div>
      <div class="panel-actions"><button class="btn btn-ghost btn-sm" data-action="publish-modal">Publish Short Drama</button><a class="btn btn-primary btn-sm" href="#/studio/timeline">前往时间线</a></div></div>
      <div class="list">${M.exports.map((x) => html`<div class="list-item"><span class="rev num">${x.width}×${x.height}</span><div class="grow"><div class="t">第 ${x.episode} 集 · ${esc(x.title)}</div><div class="d">${x.time} · ${x.version}</div></div>
        ${badge('已成片', 'success')}<a class="btn btn-ghost btn-sm" href="${x.epId ? API.projectPath(`/production/episodes/${encodeURIComponent(x.epId)}/assets.zip`) : '#/studio/media'}" download>下载素材包</a></div>`).join('')}</div>`;
  }

  /* ============ 路由调度 ============ */
  function parseRoute() {
    const raw = (location.hash || '#/home').replace(/^#/, '');
    const [path] = raw.split('?');
    const parts = path.split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch (_) { return x; } });
    return { page: parts[0] || 'home', sub: parts[1], id: parts[2], parts };
  }
  function render() {
    closeModal();
    const r = parseRoute();
    const P = PAGES_SHOW, L = PAGES_PLAYLET, A = PAGES_ACCOUNT, B = PAGES_LIBRARY, C = VIEWS_CANVAS, W = WORKFLOW;
    if (r.page === 'login') { location.href = '/login'; return; }
    let railKey = r.page, body = '';
    switch (r.page) {
      case 'home': body = renderHome(); railKey = 'home'; break;
      case 'inspiration': body = P.renderInspiration(); railKey = 'home'; break;
      case 'show': body = P.renderShow(r.sub); railKey = 'home'; break;
      case 'mode': body = r.sub === '3d-previs' ? P.render3dPrevis() : P.renderFreeform(); railKey = 'home'; break;
      case 'discovery': body = P.renderDiscoveryTools(); railKey = 'home'; break;
      case 'short-drama': body = L.renderShortDramaHome(); railKey = 'short'; break;
      case 'creator': body = renderCreator(r.sub); railKey = 'short'; break;
      case 'playlet':
        railKey = 'short';
        if (r.sub === 'generate') body = L.renderPlayletGenerate();
        else if (r.sub === 'upload') body = L.renderPlayletUpload();
        else if (r.sub === 'publish') body = L.renderPublish();
        else if (r.sub && r.id) body = L.renderPlayletStep(r.sub, r.id);
        else body = L.renderPlayletList();
        break;
      case 'my-work': body = L.renderMyWork(); railKey = 'short'; break;
      case 'studio':
        S.episodeId = API.enabled ? API.context().episode : r.id || S.episodeId;
        switch (r.sub) {
          case 'outline': S.stage = 'outline'; body = studioShell('outline', 'outline', outlineView()); railKey = 'project'; break;
          case 'assets': S.stage = 'assets'; body = studioShell('assets', 'assets', assetsView()); railKey = 'project'; break;
          case 'episodes': S.stage = 'episodes'; body = studioShell('episodes', 'episodes', episodesView()); railKey = 'project'; break;
          case 'board': S.stage = 'episodes'; body = studioShell('board', 'episodes', boardView()); railKey = 'project'; break;
          case 'timeline': S.stage = 'episodes'; body = studioShell('timeline', 'episodes', timelineView()); railKey = 'project'; break;
          case 'media': S.stage = 'episodes'; body = studioShell('media', 'episodes', mediaView()); railKey = 'project'; break;
          case 'files': body = studioShell('files', S.stage, filesView()); railKey = 'project'; break;
          case 'release': S.stage = 'episodes'; body = studioShell('release', 'episodes', releaseView()); railKey = 'project'; break;
          case 'settings': case 'readiness': case 'updates': case 'generate': case 'prompt':
            body = B.projectSubPage(r.sub); railKey = 'project'; break;
          default: body = studioShell('overview', 'outline', overviewView()); railKey = 'project';
        }
        break;
      case 'skills':
        railKey = 'skills';
        if (r.sub === 'new') body = B.renderNewSkill();
        else if (r.sub === 'category') body = L.renderSkillCategory();
        else if (r.sub) body = B.renderSkillPage(r.sub);
        else body = E.renderSkills();
        break;
      case 'assets':
        railKey = 'assets';
        if (r.sub === 'detail') body = B.renderAssetDetailPage(r.id);
        else if (r.sub) body = B.renderAssetCategory(r.sub);
        else body = E.renderAssets();
        break;
      case 'templates': body = B.renderTemplates(); railKey = 'assets'; break;
      case 'books': body = E.renderBooks(); break;
      case 'team': body = E.renderTeam(); break;
      case 'canvas':
        railKey = 'canvas';
        if (r.sub === 'project') body = C.renderCanvasBoard(r.id);
        else if (r.sub === 'publish') body = C.renderCanvasPublish();
        else body = C.renderCanvasHome();
        break;
      case '3dbox': body = E.render3dbox(); railKey = '3dbox'; break;
      case 'cli': body = E.renderCli(); railKey = 'cli'; break;
      case 'credits': body = A.renderCreditStore(); break;
      case 'upgrade': body = A.renderUpgrade(); break;
      case 'account': body = r.sub === 'credits' ? A.renderAccountCredits() : r.sub === 'subscription' ? A.renderAccountSubscription() : A.renderAccount(); break;
      case 'watermark': body = A.renderWatermark(); break;
      case 'mobile': body = P.renderMobile(); railKey = 'mobile'; break;
      case 'settings': body = E.renderSettings(); railKey = 'settings'; break;
      case 'bible': body = W.renderBible(); railKey = 'project'; break;
      case 'prompt-lab': body = W.renderPromptLab(); railKey = 'project'; break;
      case 'voices': body = W.renderVoices(); railKey = 'project'; break;
      case 'template-hub': body = W.renderTemplateHub(); railKey = 'assets'; break;
      case 'entity-lock': body = W.renderEntityLock(); railKey = 'assets'; break;
      case 'agent': body = W.renderDirectorAgent(); railKey = 'cli'; break;
      case 'help': body = B.projectSubPage('help'); break;
      default: body = renderHome();
    }
    app.innerHTML = body;
    document.body.classList.toggle('assistant-open', !!S.showStudioRight && r.page === 'studio');
    renderRail(railKey);
    renderTopNav();
    byId('taskDrawerBody').innerHTML = taskListHtml();
  }

  /* ============ 事件委托 ============ */
  /* 真实 API 模式：写操作交给服务端判定，成功后刷新只读快照再渲染 */
  async function liveAction<T extends ApiResult>(fn: () => Promise<T>, describe: (res: T) => string): Promise<T> {
    const res = await fn();
    toast(res.ok ? describe(res) : API.message(res));
    await API.refresh();
    render();
    return res;
  }
  /* 画布 DAG 自动持久化：debounce 写入服务端，409 时不静默覆盖 */
  let canvasSaveTimer: number | undefined;
  async function flushCanvasSave(force = false): Promise<void> {
    clearTimeout(canvasSaveTimer);
    const pending = canvasSaveTimer !== undefined;
    canvasSaveTimer = undefined;
    if (!API.enabled || !API.projectId) return;
    const s = VIEWS_CANVAS.ensureBoard() as ReturnType<typeof VIEWS_CANVAS.ensureBoard> & { canvasDirty?: boolean };
    if (!force && !pending && !s.canvasDirty) return; // 无结构改动时不空转 revision
    VIEWS_CANVAS.setCanvasSaveState('saving');
    const res = await API.saveCanvas(s.canvasId || 'main', Number(s.canvasRevision) || 0, s.boardNodes, s.boardEdges);
    if (res.ok) {
      s.canvasDirty = false;
      VIEWS_CANVAS.setCanvasSaveState('saved', Number(res.data?.revision) || 0);
      return;
    }
    VIEWS_CANVAS.setCanvasSaveState(res.status === 409 ? 'conflict' : 'error');
    toast(API.message(res, '画布保存失败'));
  }
  function queueCanvasSave(): void {
    if (!API.enabled) return;
    (VIEWS_CANVAS.ensureBoard() as { canvasDirty?: boolean }).canvasDirty = true;
    clearTimeout(canvasSaveTimer);
    canvasSaveTimer = window.setTimeout(() => { void flushCanvasSave(); }, 400);
  }
  /** F07-05/06/13/16：同步当前画布的运行历史与 Agent 提案卡 */
  async function refreshCanvasRuntime(canvasId = VIEWS_CANVAS.activeCanvasId(), notice?: string): Promise<void> {
    if (!API.enabled || !API.projectId) return;
    const [runs, proposals] = await Promise.all([
      API.loadCanvasRuns(canvasId), API.loadCanvasProposals(canvasId),
    ]);
    VIEWS_CANVAS.setCanvasRuntime((runs.data && runs.data.items) || [],
      (proposals.data && proposals.data.items) || [], notice);
  }
  /** 将自然语言目标翻译为受限画布工具提案（批准前不执行任何写入） */
  function proposalStepsFromGoal(goal: string, s: ReturnType<typeof VIEWS_CANVAS.ensureBoard>): Array<{ tool: string; args: Record<string, unknown> }> {
    const lower = goal.toLowerCase();
    if (/运行整图|run (all|workflow)/i.test(lower)) return [{ tool: 'run_node', args: {} }];
    if (/新增|创建|补充|生成.*节点|add|create/i.test(lower)) {
      const id = 'a-' + Date.now().toString(36).slice(-6);
      const kind = /分镜|镜头|storyboard/i.test(lower) ? 'storyboard'
        : /剧本|脚本|script/i.test(lower) ? 'script'
        : /图|image/i.test(lower) ? 'image' : 'text';
      const steps: Array<{ tool: string; args: Record<string, unknown> }> = [{
        tool: 'create_node', args: { id, title: goal.slice(0, 60), kind,
          x: 80 + (s.boardNodes.length % 4) * 190, y: 70 + Math.floor(s.boardNodes.length / 4) * 120 },
      }];
      const anchor = s.boardSelection || s.boardNodes[s.boardNodes.length - 1]?.id;
      if (anchor && /连接|connect|下游/i.test(lower)) steps.push({ tool: 'connect', args: { from: anchor, to: id } });
      if (/运行|run/i.test(lower)) steps.push({ tool: 'run_node', args: { node: id } });
      return steps;
    }
    const target = s.boardNodes.find((n) => goal.includes(n.title))?.id || s.boardSelection || s.boardNodes[0]?.id;
    if (/运行|run/i.test(lower) && target) return [{ tool: 'run_node', args: { node: target } }];
    if (/删除|delete/i.test(lower) && target) return [{ tool: 'delete_node', args: { node: target } }];
    if (/移动|move/i.test(lower) && target) return [{ tool: 'move_node', args: { node: target, x: 120, y: 120 } }];
    if (/连接|connect/i.test(lower) && s.boardNodes.length >= 2) {
      return [{ tool: 'connect', args: { from: s.boardNodes[s.boardNodes.length - 2].id,
        to: s.boardNodes[s.boardNodes.length - 1].id } }];
    }
    return [];
  }
  async function loadLiveCanvas(projectId: string, canvasId = 'main'): Promise<void> {
    if (!API.enabled || !projectId) return;
    await API.ensureConnected();
    if (API.projectId !== projectId) {
      API.projectId = projectId;
      localStorage.setItem('manju-project', projectId);
      try {
        const url = new URL(location.href);
        url.searchParams.set('project', projectId);
        history.replaceState(null, '', url.pathname + url.search + url.hash);
      } catch { /* 忽略非浏览器环境 */ }
      await API.connect();
    }
    await API.refreshCanvases();
    const res = await API.loadCanvas(canvasId);
    const key = `${API.projectId}:${canvasId}`;
    if (res.ok && res.data && Array.isArray(res.data.nodes) && res.data.nodes.length) {
      VIEWS_CANVAS.setCanvasData(key, res.data);
    } else {
      VIEWS_CANVAS.setCanvasData(key, null);
      await flushCanvasSave(true);
    }
    await refreshCanvasRuntime(canvasId);
  }
  async function handleAction(ev: Event) {
    const target = ev.target as Element | null;
    const t = target?.closest<HTMLElement>('[data-action],[data-nav]');
    if (!t || (ev.type === 'click' && t instanceof HTMLFormElement)) return;
    const action = t.dataset.action, value = t.dataset.value || '';
    if (!action && t.dataset.nav) { go('#/' + t.dataset.nav); return; }
    switch (action) {
      case 'rail':
        if (!t.dataset.href) { openModal('mobile'); return; }
        go(t.dataset.href); break;
      case 'home-mode': S.homeMode = value; render(); break;
      case 'show-tab': S.showTab = value; render(); break;
      case 'show-detail': openModal('show', value); break;
      case 'paste-mode': S.pasteMode = value === 'paste'; render(); break;
      case 'asset-detail': openModal('asset', value); break;
      case 'free-submit': {
        ev.preventDefault();
        if (API.enabled) {
          const prompt = String(new FormData(t as HTMLFormElement).get('prompt') || '').trim();
          const firstLine = prompt.split('\n')[0].trim();
          const name = (firstLine || '自由创作项目').slice(0, 40);
          const res = await API.createProject({ name });
          if (!res.ok) { toast(API.message(res, '项目创建失败')); break; }
          render(); go('#/studio/outline');
          toast('已创建项目 ' + name + '，进入三段式流水线');
          break;
        }
        toast('已拆解需求卡，确认后再进入生产（mock）'); go('#/creator'); break;
      }
      case 'toggle-studio-right': {
        S.showStudioRight = !S.showStudioRight;
        const panel = byId('studioRight');
        if (panel) panel.hidden = !S.showStudioRight;
        document.body.classList.toggle('assistant-open', S.showStudioRight);
        break;
      }
      case 'composer-mode': S.composerMode = value; render(); break;
      case 'project-tab': S.projectTab = value; render(); break;
      case 'bento':
        if (value === '剧情漫剧') go('#/studio/outline');
        else if (value === '书籍改编') go('#/books');
        else go('#/studio/board/ep-1');
        break;
      case 'composer-submit': {
        ev.preventDefault();
        if (API.enabled) {
          const data = new FormData(t as HTMLFormElement);
          const script = String(data.get('script') || '').trim();
          const idea = String(data.get('idea') || '').trim();
          const firstLine = (script || idea).split('\n')[0].replace(/^#+\s*/, '').trim();
          const name = String(data.get('name') || firstLine || '我的漫剧项目').trim().slice(0, 120);
          const style = String(data.get('style') || '');
          const res = await API.createProject({ name, script,
            style: style || undefined,
            aspectRatio: String(data.get('aspectRatio') || '9:16'),
            plannedEpisodes: Number(data.get('plannedEpisodes') || 1) });
          if (!res.ok) { toast(API.message(res, '项目创建失败')); break; }
          render(); go('#/studio/outline');
          toast('已创建项目 ' + name + '，进入三段式流水线');
          break;
        }
        toast('已创建项目草稿并进入三段式流水线（mock）'); go('#/studio/outline'); break;
      }
      case 'asset-cat': S.assetCategory = value; render(); break;
      case 'global-asset-cat': S.globalAssetCategory = value; render(); break;
      case 'quick-node': {
        const C = VIEWS_CANVAS, s = C.ensureBoard();
        const len = s.boardNodes.length;
        C.addNode(value || 'New Node', 120 + (len % 4) * 190, 470 - Math.floor(len / 4) * 120);
        render(); queueCanvasSave();
        toast(`已创建节点「${value}」${API.enabled ? '' : '（mock）'}`); break;
      }
      case 'canvas-new-work': {
        const id = VIEWS_CANVAS.defaultCanvasId();
        toast(API.enabled ? '已进入项目画布，可新建画布标签页' : '已新建画布项目（mock）');
        go(`#/canvas/project/${id}`); break;
      }
      case 'canvas-submit': {
        ev.preventDefault();
        const prompt = String(new FormData(t as HTMLFormElement).get('prompt') || '').trim();
        if (API.enabled) {
          const id = VIEWS_CANVAS.defaultCanvasId();
          await loadLiveCanvas(id);
          VIEWS_CANVAS.addNode(prompt.split('\n')[0].slice(0, 60) || '创作指令', 80, 80);
          render(); queueCanvasSave();
          toast('已将指令创建为画布节点并保存');
          go(`#/canvas/project/${id}`);
          break;
        }
        toast('已拆解参考素材与指令，正在创建画布节点（mock）'); go(`#/canvas/project/${VIEWS_CANVAS.defaultCanvasId()}`); break;
      }
      case 'canvas-agent': {
        /* F07-16：自然语言目标先生成待批准提案卡，展示步骤与费用，人工拍板后才执行 */
        ev.preventDefault();
        const form = t as HTMLFormElement;
        const goal = String(new FormData(form).get('msg') || '').trim();
        if (!goal) break;
        if (!API.enabled) { toast('画布 Agent 提案需 LIVE 数据源（mock）'); form.reset(); break; }
        const steps = proposalStepsFromGoal(goal, VIEWS_CANVAS.ensureBoard());
        if (!steps.length) { toast('请输入画布操作，例如「新增分镜节点并连接运行」'); break; }
        await flushCanvasSave();
        const st = VIEWS_CANVAS.ensureBoard();
        const res = await API.createCanvasProposal(VIEWS_CANVAS.activeCanvasId(), Number(st.canvasRevision) || 0, goal, steps);
        if (!res.ok) {
          toast(res.status === 409 ? '画布修订冲突，请先 ↺ 载入最新画布' : API.message(res));
          break;
        }
        form.reset();
        await refreshCanvasRuntime(VIEWS_CANVAS.activeCanvasId());
        render(); toast('已生成画布 Agent 提案，请核对步骤与费用后批准');
        break;
      }
      case 'canvas-run-node':
      case 'canvas-run-workflow': {
        if (!API.enabled) { toast('节点运行需 LIVE 数据源（mock）'); break; }
        await flushCanvasSave();
        const st = VIEWS_CANVAS.ensureBoard();
        const isAll = action === 'canvas-run-workflow';
        const node = isAll ? undefined : value;
        const res = await API.runCanvasNodes(VIEWS_CANVAS.activeCanvasId(), Number(st.canvasRevision) || 0,
          { node, mode: isAll ? 'workflow' : 'node' });
        if (!res.ok) {
          toast(res.status === 409 ? '画布修订冲突，请先 ↺ 载入最新画布' : API.message(res));
          break;
        }
        const notice = `已运行 ${res.data.executed} 节点 · ${res.data.failed} 失败 · 0 积分`;
        if (node) VIEWS_CANVAS.selectNode(node);
        await refreshCanvasRuntime(VIEWS_CANVAS.activeCanvasId(), notice);
        render(); toast(notice);
        break;
      }
      case 'canvas-take-select': {
        if (!API.enabled) break;
        await flushCanvasSave();
        const st = VIEWS_CANVAS.ensureBoard();
        const res = await API.selectCanvasTake(VIEWS_CANVAS.activeCanvasId(), Number(st.canvasRevision) || 0,
          t.dataset.node || '', value);
        if (!res.ok) {
          VIEWS_CANVAS.setCanvasSaveState(res.status === 409 ? 'conflict' : 'error');
          toast(res.status === 409 ? '画布修订冲突，请先 ↺ 载入最新画布' : API.message(res));
          break;
        }
        VIEWS_CANVAS.setCanvasData(st.canvasKey || '', res.data?.canvas || res.data);
        await refreshCanvasRuntime(VIEWS_CANVAS.activeCanvasId(), `已采用 Take #${res.data?.take?.take_no || ''}`);
        render(); toast('已采用该 Take 并写入节点（0 积分）');
        break;
      }
      case 'canvas-proposal-decision': {
        if (!API.enabled) break;
        await flushCanvasSave();
        const decision = t.dataset.decision === 'approved' ? 'approved' : 'rejected';
        const res = await API.decideCanvasProposal(VIEWS_CANVAS.activeCanvasId(), value, decision);
        if (!res.ok) {
          toast(res.status === 409 && res.data?.revision
            ? '画布修订冲突，请先 ↺ 载入最新画布' : API.message(res));
          break;
        }
        const st = VIEWS_CANVAS.ensureBoard();
        if (res.data?.canvas) VIEWS_CANVAS.setCanvasData(st.canvasKey || '', res.data.canvas);
        const notice = decision === 'approved' ? '提案已执行并回传工具结果' : '提案已拒绝';
        await refreshCanvasRuntime(VIEWS_CANVAS.activeCanvasId(), notice);
        render(); toast(notice);
        break;
      }
      case 'canvas-proposals-refresh': {
        await refreshCanvasRuntime(VIEWS_CANVAS.activeCanvasId());
        render(); toast('已刷新 Agent 提案与运行历史'); break;
      }
      case 'canvas-shuffle': S.shuffleSeed = ((S.shuffleSeed || 0) + 1) % 97; render(); toast('已换一批数据库推荐技能'); break;
      case 'canvas-skill': {
        const C = VIEWS_CANVAS, s = C.ensureBoard();
        const len = s.boardNodes.length;
        C.addNode(String(value).slice(0, 40), 120 + (len % 4) * 190, 60 + Math.floor(len / 4) * 150);
        render(); queueCanvasSave(); toast(`已把技能「${value}」载入为画布节点`);
        break;
      }
      case 'canvas-node': VIEWS_CANVAS.selectNode(value); render(); break;
      case 'canvas-node-deselect': VIEWS_CANVAS.selectNode(null); render(); break;
      case 'canvas-node-delete':
        if (VIEWS_CANVAS.deleteSelected()) { render(); queueCanvasSave(); toast(`已删除节点与关联连线${API.enabled ? '' : '（mock）'}`); }
        break;
      case 'canvas-bind': {
        /* F13-09：结构化实体「发送到画布」建立绑定引用节点 */
        if (API.enabled) {
          const st = VIEWS_CANVAS.ensureBoard();
          const res = await API.bindToCanvas(VIEWS_CANVAS.activeCanvasId(), Number(st.canvasRevision) || 0, value);
          if (!res.ok) {
            VIEWS_CANVAS.setCanvasSaveState(res.status === 409 ? 'conflict' : 'error');
            toast(res.status === 409 ? '画布已被其他会话更新，请先 ↺ 重新载入画布再绑定' : API.message(res));
            break;
          }
          VIEWS_CANVAS.setCanvasData(st.canvasKey || '', res.data);
          render(); toast(`已把项目元素发送到画布（${VIEWS_CANVAS.refLabel(value)}）`);
        } else {
          VIEWS_CANVAS.addNode('来自项目 · ' + value.slice(0, 40), 60, 60);
          render(); toast('已创建绑定节点（mock）');
        }
        break;
      }
      case 'canvas-adopt': openModal('canvas-adopt', { node: value }); break;
      case 'canvas-adopt-submit': {
        /* F13-09：画布结果「采纳回项目」，必须绑定到实体或镜头 */
        ev.preventDefault();
        const data = new FormData(t as HTMLFormElement);
        const adoptNode = String(data.get('node') || '');
        const adoptTarget = String(data.get('target') || '');
        if (!adoptTarget) { toast('请选择绑定目标'); break; }
        if (API.enabled) {
          const st = VIEWS_CANVAS.ensureBoard();
          const res = await API.adoptCanvasNode(VIEWS_CANVAS.activeCanvasId(), Number(st.canvasRevision) || 0, adoptNode, adoptTarget);
          if (!res.ok) {
            VIEWS_CANVAS.setCanvasSaveState(res.status === 409 ? 'conflict' : 'error');
            toast(res.status === 409 ? '画布已被其他会话更新，请先 ↺ 重新载入画布再采纳' : API.message(res));
            break;
          }
          VIEWS_CANVAS.setCanvasData(st.canvasKey || '', res.data);
          closeModal(); render(); toast(`画布结果已采纳回项目，绑定到 ${VIEWS_CANVAS.refLabel(adoptTarget)}`);
        } else {
          const s2 = VIEWS_CANVAS.ensureBoard();
          const n2 = s2.boardNodes.find((x) => x.id === adoptNode);
          if (n2) { n2.adopt = adoptTarget; n2.status = '已采纳'; }
          closeModal(); render(); toast('已标记采纳目标（mock）');
        }
        break;
      }
      case 'canvas-tab': {
        if (!API.enabled) break;
        await flushCanvasSave();
        await loadLiveCanvas(API.projectId, value || 'main');
        render(); break;
      }
      case 'canvas-tab-new': {
        if (!API.enabled) break;
        await flushCanvasSave();
        const name = `画布 ${(S.live.canvases || []).length + 1}`;
        const res = await API.createCanvas(name);
        if (!res.ok) { toast(API.message(res, '新建画布失败')); break; }
        await loadLiveCanvas(API.projectId, res.data.id);
        render(); toast(`已新建画布「${name}」`); break;
      }
      case 'canvas-tab-rename': openModal('canvas-rename', { id: value }); break;
      case 'canvas-rename-submit': {
        ev.preventDefault();
        const form = t as HTMLFormElement;
        const data = new FormData(form);
        const res = await API.renameCanvas(String(data.get('id') || ''), String(data.get('name') || ''));
        if (!res.ok) { toast(API.message(res, '重命名失败')); break; }
        closeModal(); await API.refreshCanvases(); render(); toast('画布已重命名'); break;
      }
      case 'canvas-tab-delete': openModal('canvas-delete', { id: value }); break;
      case 'canvas-delete-confirm': {
        const res = await API.deleteCanvas(value || 'main');
        if (!res.ok) { toast(API.message(res, '删除画布失败')); break; }
        closeModal();
        const list = await API.refreshCanvases();
        const next = (list.data?.items || [])[0]?.id || 'main';
        await loadLiveCanvas(API.projectId, next);
        render(); toast('画布已删除'); break;
      }
      case 'canvas-chip': {
        const input = document.querySelector('.cv-agent-bar input, .cv-composer textarea') as HTMLInputElement | HTMLTextAreaElement | null;
        if (input) { input.value = (input.value || '') + String(value); input.focus(); }
        toast(`已填入「${value}」到画布指令`);
        break;
      }
      case 'canvas-sidebar': document.body.classList.toggle('canvas-side-collapsed'); break;
      case 'canvas-grid': document.querySelector('.cv-world')?.classList.toggle('grid-on'); break;
      case 'canvas-layout': {
        const s = VIEWS_CANVAS.ensureBoard();
        s.boardNodes.forEach((n, i) => { n.x = 40 + (i % 3) * 240; n.y = 40 + Math.floor(i / 3) * 180; });
        render(); queueCanvasSave(); toast('已按网格自动布局并保存');
        break;
      }
      case 'canvas-collab': openModal('collab'); break;
      case 'canvas-share': {
        try { await navigator.clipboard.writeText(location.href); toast('分享链接已复制到剪贴板'); }
        catch { toast('复制失败：请手动复制地址栏链接'); }
        break;
      }
      case 'copy-text': {
        try { await navigator.clipboard.writeText(value); toast('已复制到剪贴板'); }
        catch { toast('复制失败，请手动复制'); }
        break;
      }
      case 'canvas-reload': {
        await loadLiveCanvas(API.projectId, VIEWS_CANVAS.activeCanvasId());
        render(); toast('已载入服务端最新画布'); break;
      }
      case 'canvas-public': {
        const next = !t.classList.contains('on');
        if (!API.enabled) { t.classList.toggle('on', next); toast(next ? '画布已设为公开（mock）' : '画布已设为私密（mock）'); break; }
        if (!API.projectId) { toast('请先从无限画布选择一个项目，再设置公开状态'); break; }
        let res = await API.updateCanvasMeta(VIEWS_CANVAS.activeCanvasId(), { isPublic: next });
        if (!res.ok) {
          /* 项目尚未落盘画布（例如只发布过空白画布）：先初始化主画布再设置公开状态 */
          const created = await API.saveCanvas(VIEWS_CANVAS.activeCanvasId(), 0, [], []);
          if (!created.ok) { toast(API.message(created, '画布尚未初始化，无法设置公开状态')); break; }
          res = await API.updateCanvasMeta(VIEWS_CANVAS.activeCanvasId(), { isPublic: next });
        }
        if (!res.ok) { toast(API.message(res, '公开状态保存失败')); break; }
        render();
        toast(next ? '画布已设为公开（已写入数据库）' : '画布已设为私密（已写入数据库）');
        break;
      }
      case 'canvas-publish-submit': {
        if (!API.enabled) { toast('作品已提交发布，等待审核（mock）'); go('#/my-work'); break; }
        const scope = (t as HTMLElement).closest('.cv-publish') || document;
        const title = (scope.querySelector('.cv-field input') as HTMLInputElement)?.value?.trim();
        const textareas = scope.querySelectorAll('.cv-field textarea');
        await liveAction(() => API.submitShowcase({
          workTitle: title || '未命名作品',
          episode: (scope.querySelector('select') as HTMLSelectElement)?.value || '',
          synopsis: (textareas[0] as HTMLTextAreaElement)?.value?.trim() || '',
          scriptDescription: (textareas[1] as HTMLTextAreaElement)?.value?.trim() || '',
          publish: true,
        }), () => '作品已投稿到社区作品库（写入数据库）');
        go('#/my-work');
        break;
      }
      case 'assistant-open': {
        S.showStudioRight = true;
        const panel = byId('studioRight');
        if (panel) panel.hidden = false;
        document.body.classList.add('assistant-open');
        break;
      }
      case 'toggle-sync': S.autoSync = !S.autoSync; render(); toast(S.autoSync ? 'Auto Sync 已开启' : 'Auto Sync 已关闭'); break;
      case 'skill-cat': S.skillCategory = value; render(); break;
      case 'skill-scope': S.skillScope = value; render(); break;
      case 'skill-search': {
        const q = String((t as HTMLInputElement).value || '').trim().toLowerCase();
        document.querySelectorAll('.skill-card[data-search]').forEach((card) => {
          (card as HTMLElement).hidden = Boolean(q && !String(card.getAttribute('data-search') || '').includes(q));
        });
        break;
      }
      case 'skill-favorite': {
        if (API.enabled) {
          await liveAction(() => API.toggleSkillFavorite(value), (res) =>
            res.data.favorite ? '技能已加入收藏（写入数据库）' : '已取消技能收藏（写入数据库）');
          break;
        }
        const skill = M.skills.find((x) => x.id === value);
        if (skill) { skill.favorite = !skill.favorite; render(); toast(skill.favorite ? '已收藏技能（mock）' : '已取消收藏（mock）'); }
        break;
      }
      case 'skill-review-submit':
        if (API.enabled) {
          await liveAction(() => API.submitSkill(value || '自定义创意技能'), () => '已提交至服务端待审技能列表');
          break;
        }
        toast('已提交至待审草稿（mock）'); break;
      case 'skill-detail': openModal('skill', value); break;
      case 'catalog-skill-decision': {
        const decision = t.getAttribute('data-decision');
        if (decision === 'approved' || decision === 'rejected') {
          await liveAction(() => API.decideCatalogSkill(value, decision), () => translate('审核完成'));
        }
        break;
      }
      case 'skill-page': go('#/skills/' + value); break;
      case 'new-skill': go('#/skills/new'); break;
      case 'inspiration-sort': S.inspirationSort = value; render(); break;
      case 'inspiration-cat': S.inspirationCat = value; render(); break;
      case 'show-media': S.showMedia = value; render(); break;
      case 'show-hot-cat': S.showHotCat = value; render(); break;
      case 'tool-open': go('#/mode/freeform'); break;
      case 'playlet-tab': S.playletTab = value; render(); break;
      case 'sd-asset-cat': S.sdAssetCat = value; render(); break;
      case 'playlet-open': go('#/playlet/' + value + '/outline'); break;
      case 'credit-page': go('#/' + value); break;
      case 'sub-tab': S.subTab = value; render(); break;
      case 'upgrade-cycle': S.upgradeCycle = value; render(); break;
      case 'watermark-toggle': S.watermarkExport = S.watermarkExport === false; render(); toast(S.watermarkExport === false ? '成片水印已关闭' : '成片水印已开启'); break;
      case 'credit-tab': S.creditStoreTab = value; render(); break;
      case 'banner-close': localStorage.setItem('manju-banner-closed', '1'); render(); break;
      case 'show-search': {
        const q = String((t as HTMLInputElement).value || '').trim().toLowerCase();
        document.querySelectorAll('.show-card[data-search]').forEach((card) => {
          (card as HTMLElement).hidden = Boolean(q && !String(card.getAttribute('data-search') || '').includes(q));
        });
        break;
      }
      case 'upload-script': {
        /* 上传剧本：读取文本内容并预填到粘贴输入框（TXT / MD；DOCX 请改用粘贴） */
        const input = t as HTMLInputElement;
        const file = input.files && input.files[0];
        if (!file) break;
        if (!/\.(txt|md|markdown)$/i.test(file.name)) { toast('请上传 TXT / Markdown 文件；DOCX 内容请改用粘贴输入'); break; }
        if (file.size > 200_000) { toast('文件过大（上限 20 万字符），请拆分后上传'); break; }
        try {
          const text = await file.text();
          if (!text.trim()) { toast('文件内容为空'); break; }
          S.uploadedScript = text.slice(0, 100_000);
          S.pasteMode = true;
          render();
          toast(`已读取 ${file.name}（${text.length} 字符），请核对后点 Start Creating`);
        } catch { toast('文件读取失败，请改用粘贴输入'); }
        break;
      }
      case 'skill-create-submit': {
        /* 新建技能：提交名称与描述到服务端待审技能列表（story_skills status=pending） */
        ev.preventDefault();
        const fdSkill = new FormData(t as HTMLFormElement);
        const skillName = String(fdSkill.get('skillName') || '').trim().slice(0, 120);
        const skillDesc = String(fdSkill.get('skillDesc') || '').trim().slice(0, 500);
        if (!skillName) { toast('请填写技能名称'); break; }
        if (!API.enabled) { toast(`技能「${skillName}」已进入待审列表（mock）`); break; }
        await liveAction(() => API.submitSkill(skillName + (skillDesc ? `：${skillDesc}` : '')), () => `技能「${skillName}」已提交待审（写入数据库）`);
        break;
      }
      case 'prompt-style-submit': {
        ev.preventDefault();
        const fd = new FormData(t as HTMLFormElement);
        const visualStyle = String(fd.get('visualStyle') || '').trim();
        const aspectRatio = String(fd.get('aspectRatio') || '').trim();
        const plannedEpisodes = Number(fd.get('plannedEpisodes') || 0) || undefined;
        if (!API.enabled) { toast('风格设定已保存至草稿（mock）'); break; }
        const res = await API.updateProjectSettings(API.projectId, { visualStyle, aspectRatio, plannedEpisodes });
        if (!res.ok) { toast(API.message(res, '风格设定保存失败')); break; }
        await API.refresh();
        render();
        toast('风格设定已保存到项目（写入数据库）');
        break;
      }
      case 'model-create-submit': {
        ev.preventDefault();
        const fd = new FormData(t as HTMLFormElement);
        const res = await API.createMediaModel({
          key: String(fd.get('displayName') || '').trim(),
          displayName: String(fd.get('displayName') || '').trim(),
          modality: String(fd.get('modality') || 'video'),
          providerModelId: String(fd.get('providerModelId') || '').trim(),
          isDefault: fd.get('isDefault') === 'on',
        });
        if (!res.ok) { toast(API.message(res, '模型登记失败')); break; }
        await API.refreshMediaModels();
        render();
        toast('模型已登记进注册表');
        break;
      }
      case 'model-patch': {
        const op = value;
        const id = t.getAttribute('data-value') || '';
        const patch = op === 'default' ? { isDefault: true }
          : op === 'toggle' ? { status: t.textContent?.trim() === '停用' ? 'disabled' : 'enabled' }
          : op === 'archive' ? { status: 'archived' } : {};
        const res = await API.patchMediaModel(id, patch);
        if (!res.ok) { toast(API.message(res, '模型更新失败')); break; }
        await API.refreshMediaModels();
        render();
        toast(op === 'default' ? '已设为该类型的默认模型' : op === 'archive' ? '模型已归档下线' : '模型状态已更新');
        break;
      }
      case 'ref-file': {
        const input = t as HTMLInputElement;
        const file = input.files && input.files[0];
        if (!file) break;
        if (!API.enabled) { toast('参考上传需 LIVE 数据源（mock 环境仅演示）'); break; }
        await liveAction(() => API.uploadFile(file), (res) => `参考文件已上传到项目文件：${String(res.data?.name || file.name)}`);
        break;
      }
      case 'history-modal': openModal('revisions'); break;
      case 'scene-edit': openModal('scene-edit', { episode: value }); break;
      case 'scene-edit-submit': {
        ev.preventDefault();
        const data = new FormData(t as HTMLFormElement);
        const episode = String(data.get('episode') || '');
        const body = String(data.get('body') || '').trim();
        if (!API.enabled) { closeModal(); toast('已保存场次草稿（mock）'); break; }
        await liveAction(() => API.saveSceneDraft(episode, 'script', body), () => '场次草稿已保存为新的剧本草稿（不继承已采用素材）');
        closeModal();
        break;
      }
      case 'sync-assets': {
        if (!API.enabled) { toast('已同步未生成镜头（mock）'); break; }
        const ep = M.episodes.find((e) => e.id === (S.episodeId || '')) || M.episodes[0];
        const board = M.shots[0] && M.shots[0].board;
        if (!ep || !board) { toast('暂无已采用的分镜版本可同步'); break; }
        await liveAction(() => API.shotStructure(ep.id, board, 'add', 0), () =>
          '已提交镜头结构同步：服务端将基于当前分镜创建新草稿版本');
        break;
      }
      case 'episode-new': {
        if (!API.enabled) { toast('已新建剧集草稿（mock）'); break; }
        const title = `第 ${M.episodes.length + 1} 集`;
        await liveAction(() => API.createEpisode(title), () => `已创建剧集草稿「${title}」（写入数据库）`);
        break;
      }
      case 'bulk-select': S.bulkMode = !S.bulkMode; if (!S.bulkMode) S.bulkSelection = []; render(); break;
      case 'bulk-toggle': {
        const sel = S.bulkSelection || [];
        S.bulkSelection = sel.includes(value) ? sel.filter((x) => x !== value) : [...sel, value];
        render();
        break;
      }
      case 'bulk-generate': {
        const sel = S.bulkSelection || [];
        if (!sel.length) break;
        const first = M.episodes.find((e) => e.id === sel[0]);
        S.quoteScope = first ? `批量 ${sel.length} 集 · 起始 第 ${first.number} 集` : `批量 ${sel.length} 集`;
        S.quoteCount = sel.length;
        openModal('quote');
        break;
      }
      case 'shot-edit': openModal('shot-edit', { index: Number(value) }); break;
      case 'shot-edit-submit': {
        ev.preventDefault();
        const data = new FormData(t as HTMLFormElement);
        const index = Number(data.get('index'));
        const description = String(data.get('description') || '').trim();
        const shot = M.shots.find((x) => x.index === index);
        if (!API.enabled || !shot) { closeModal(); toast('已保存新分镜草稿（mock）'); break; }
        const episodeId = (M.episodes.find((e) => e.id === (S.episodeId || '')) || M.episodes[0] || {}).id || '';
        await liveAction(() => API.call('POST', API.projectPath(`/production/episodes/${encodeURIComponent(episodeId)}/shot-edit`),
          { parent: shot.board, shot: index, description, prompt: description, seconds: shot.seconds, framing: shot.framing }), () =>
          '镜头描述已保存为新的分镜草稿（不继承已采用素材）');
        closeModal();
        break;
      }
      case 'shot-move': {
        if (!API.enabled) { toast('已生成重排草稿（mock）'); break; }
        const [idx, dir] = String(value).split(':');
        const shot = M.shots.find((x) => x.index === Number(idx));
        const episodeId = (M.episodes.find((e) => e.id === (S.episodeId || '')) || M.episodes[0] || {}).id || '';
        const boardId = shot ? shot.board || '' : '';
        if (!shot || !episodeId || !boardId) break;
        await liveAction(() => API.shotStructure(episodeId, boardId, dir as 'up' | 'down', Number(idx)), () =>
          `已${dir === 'up' ? '上移' : '下移'}镜头并创建新的分镜草稿版本`);
        break;
      }
      case 'task-retry': {
        if (!API.enabled) { toast('已按供应商任务 ID 重试（mock）'); break; }
        await liveAction(() => API.mediaJobAction(value, 'retry'), () => '已提交任务重试（服务端按供应商任务 ID 处理）');
        break;
      }
      case 'task-reconcile': {
        if (!API.enabled) { toast('已标记为待核对（mock）'); break; }
        await liveAction(() => API.mediaJobAction(value, 'reconcile'), () => '已提交对账请求（服务端核对供应商任务状态）');
        break;
      }
      case 'add-entity': openModal('entity-new'); break;
      case 'entity-new-submit': {
        ev.preventDefault();
        const data = new FormData(t as HTMLFormElement);
        const kind = String(data.get('kind') || 'character');
        const name = String(data.get('name') || '').trim();
        if (!name) { toast('请填写实体名称'); break; }
        if (!API.enabled) { closeModal(); toast('已打开新增资产表单（mock）'); break; }
        await liveAction(() => API.addEntity(kind, name, String(data.get('description') || '').trim()), () =>
          `已创建实体「${name}」（写入数据库）`);
        closeModal();
        break;
      }
      case 'credit-buy': {
        if (!API.enabled) { toast('mock 环境不执行真实购买'); break; }
        await liveAction(() => API.purchaseCredits(value), (res) =>
          `购买成功：+${res.data?.granted} 积分入账，余额 ${res.data?.balance}`);
        renderTopNav();
        break;
      }
      case 'credit-subscribe': {
        if (!API.enabled) { toast('mock 环境不执行真实订阅'); break; }
        await liveAction(() => API.subscribePlan(value), (res) =>
          `订阅成功：本月 +${res.data?.granted} 积分入账，余额 ${res.data?.balance}`);
        renderTopNav();
        break;
      }
      case 'account-email': openModal('account-email'); break;
      case 'account-email-submit': {
        ev.preventDefault();
        const data = new FormData(t as HTMLFormElement);
        const res = await API.changeEmail(String(data.get('currentPassword') || ''), String(data.get('email') || ''));
        if (!res.ok) { toast(API.message(res, '邮箱修改失败')); break; }
        closeModal(); render(); toast(`邮箱已更新为 ${res.data?.email}`);
        break;
      }
      case 'team-invite': openModal('team-invite'); break;
      case 'team-invite-submit': {
        ev.preventDefault();
        const data = new FormData(t as HTMLFormElement);
        const email = String(data.get('email') || '').trim();
        const role = String(data.get('role') || 'viewer');
        if (!email) { toast('请填写成员邮箱'); break; }
        if (!API.enabled) { closeModal(); toast('已复制邀请链接（mock）'); break; }
        await liveAction(() => API.teamInvite(email, role), () => `成员 ${email} 已加入工作区（角色 ${role}）`);
        closeModal(); render();
        break;
      }
      case 'import-book':
        toast(API && API.enabled ? '导入原文请前往业务页 /books/new（原型只读书库接口）' : '已打开书籍导入（mock）'); break;
      case 'book-detail': {
        if (API && API.enabled) {
          const r = await API.openBook(value);
          render();
          const book = r.ok && r.data && r.data.book;
          toast(r.ok ? `已读取服务端书稿：${book ? book.title : value} · ${(r.data.chapters || []).length} 章` : API.message(r, '书稿读取失败'));
        } else toast('已定位到书籍章节列表');
        break;
      }
      case 'open-chapter': toast(`第 ${value} 章已冻结改编快照（mock）`); break;
      case 'quote-modal': openModal('quote', { count: Number(t.dataset.count || 4), scope: t.dataset.scope, kind: t.dataset.kind }); break;
      case 'api-panel': openModal('api'); break;
      case 'api-refresh':
        if (API.enabled) { await API.refresh(); render(); toast('已刷新服务端只读数据'); }
        else toast('当前为 MOCK 模式，无需刷新');
        break;
      case 'api-toggle': {
        const next = !API.enabled;
        localStorage.setItem('manju-api', next ? 'live' : 'mock');
        const url = new URL(location.href);
        url.searchParams.set('api', next ? '1' : '0');
        location.href = url.toString();
        break;
      }
      case 'confirm-quote': {
        const count = Number(value || 4), cost = count * 16;
        const scope = t.dataset.scope || '第 1 集 · 镜头 1–4', kind = t.dataset.kind || 'image';
        /* 报价弹窗内的模型选择：先读取再关弹窗；空 = 项目设置/注册表默认 */
        const modelSelect = document.querySelector('select[name="quoteModel"]') as HTMLSelectElement | null;
        const chosenModel = modelSelect ? modelSelect.value : '';
        if (API.enabled) {
          closeModal();
          await liveAction(() => API.confirmQuote({ count, scope, kind, model: chosenModel || undefined }), (res) => {
            const d = res.data || {}, id = String((res.batch && res.batch.id) || '').slice(0, 8);
            const model = String((res.preview && res.preview.model) || chosenModel || '默认模型');
            return d.created
              ? `服务端已创建批次 ${id}（模型 ${model}）：扣费 ${res.batch.credits} 积分，创建 ${d.jobsCreated} 个任务`
              : `重复确认返回原批次 ${id}（模型 ${model}），未重复扣费`;
          });
          break;
        }
        S.quoteBatches = S.quoteBatches || {};
        const key = [scope, kind, count].join('|');
        if (S.quoteBatches[key]) {
          closeModal(); toast(`重复确认返回同一批次 ${S.quoteBatches[key]}，未重复扣费`); break;
        }
        if (M.credits < cost) {
          closeModal(); toast(`余额不足（需 ${cost} 积分），未创建任务`); break;
        }
        const batch = 'batch-' + String(Object.keys(S.quoteBatches).length + 1).padStart(3, '0');
        M.credits -= cost;
        M.tasks.unshift({ id: 'job-' + Math.random().toString(16).slice(2, 6), label: '批量生成 · ' + batch, episode: 1, shot: 1, status: 'running', percent: 12, time: '刚刚', model: chosenModel ? '所选模型' : '默认模型' });
        S.quoteBatches[key] = batch;
        closeModal(); toast(`已确认 ${count} 次生成，批次 ${batch}，消耗 ${cost} 积分（mock）`); render(); break;
      }
      case 'impact-modal': openModal('impact'); break;
      case 'impact-item': {
        const i = Number(value);
        if (API.enabled) {
          const item = ((S.live && S.live.impacts) || [])[i];
          if (!item) { toast(`服务端暂无第 ${i + 1} 项待更新影响`); break; }
          await liveAction(() => API.decideImpact(item.id, 'defer'), (res) =>
            `服务端已记录暂缓（${res.data.state}）：媒体不变、任务 ${res.data.jobsCreated}、未扣费`);
          openModal('impact');
          break;
        }
        S.localUpdates = S.localUpdates || [];
        if (!S.localUpdates.includes(i)) S.localUpdates.push(i);
        render(); openModal('impact');
        toast(`已标记第 ${i + 1} 项 needsUpdate，未创建任务、未扣费`);
        break;
      }
      case 'sync-all-modal': openModal('syncAll'); break;
      case 'confirm-sync-all':
        S.autoSyncAll = true; closeModal(); render(); toast('自动同步全部已开启：仅标记 needsUpdate，未创建任务、未扣费（mock）'); break;
      case 'conflict-modal': openModal('conflict'); break;
      case 'conflict-merge':
        if (API.enabled) {
          closeModal();
          await liveAction(() => API.conflictMerge(), (res) =>
            `已刷新为最新基线 ${res.data.configBaseline || ''}：结构草稿不继承已采用素材，无部分写入`);
          break;
        }
        S.conflictResolved = true;
        closeModal(); render(); toast('已刷新为最新基线并重新拆分：结构草稿不继承已采用素材，无部分写入（mock）'); break;
      case 'conflict-save-draft':
        if (API.enabled) {
          closeModal();
          await liveAction(() => API.conflictDraft(), (res) =>
            `已另存冲突草稿 ${String(res.data.id || '').slice(0, 8)}：原采用仍返回 409，无部分写入`);
          break;
        }
        S.savedDrafts = S.savedDrafts || [];
        S.savedDrafts.push({ base: 'rev-2026-12-23-11', time: '刚刚' });
        closeModal(); render(); toast('已另存为草稿：原采用仍返回 409，未产生部分写入'); break;
      case 'revision-read': openModal('history', value); break;
      case 'publish-modal': openModal('publish'); break;
      case 'publish-submit': {
        ev.preventDefault();
        const form = t as HTMLFormElement;
        const fd = new FormData(form);
        const [episodeId, exportId] = (String(fd.get('sourceExport') || '')).split(':');
        const payload = {
          workTitle: String(fd.get('workTitle') || '').trim(),
          episode: String(fd.get('episode') || '').trim(),
          synopsis: String(fd.get('synopsis') || '').trim(),
          scriptDescription: String(fd.get('scriptDescription') || '').trim(),
          publish: true,
          projectId: API.projectId || undefined,
          episodeId: episodeId || undefined,
          exportId: exportId || undefined,
        };
        if (API.enabled) {
          if (!(await liveAction(() => API.submitShowcase(payload), () => '投稿已提交')).ok) break;
          closeModal(); go('#/my-work');
          break;
        }
        closeModal(); toast('投稿表单已提交（mock）'); go('#/my-work'); break;
      }
      case 'take-modal': { const [i, k] = value.split(':'); openModal('take', { index: Number(i), kind: k }); break; }
      case 'adopt-take': {
        const [i, k, asset, version] = value.split(':');
        if (API.enabled) {
          await liveAction(() => API.adoptTake(Number(i), k, asset, Number(version)), () => '已采用该 Take');
          break;
        }
        const id = asset;
        const kind = k as TakeKind;
        const shot = M.shots.find((x) => x.index === Number(i));
        if (shot && shot.takes[kind]) shot.takes[kind].forEach((x) => { x.adopted = x.id === id; });
        closeModal(); render(); toast('已采用该 Take，输入版本已固定'); break;
      }
      case 'file-upload': {
        ev.preventDefault();
        const file = new FormData(t as HTMLFormElement).get('file');
        if (!(file instanceof File) || !file.size || file.size > 40 * 1024 * 1024) { toast('请选择 40 MiB 以内的非空文件'); break; }
        const button = t.querySelector<HTMLButtonElement>('button[type="submit"]');
        if (button) button.disabled = true;
        try { await liveAction(() => API.uploadFile(file), () => '文件已上传'); }
        finally { if (button) button.disabled = false; }
        break;
      }
      case 'file-delete':
        if (window.confirm(translate('删除此项目文件？'))) await liveAction(() => API.deleteFile(decodeURIComponent(value)), () => '文件已删除');
        break;
      case 'timeline-sync':
        await liveAction(() => API.syncTimeline(), () => '时间线已同步');
        break;
      case 'adopt-asset': { const [id, v] = value.split(':'); const e = M.entities.find((x) => x.id === id); if (e) e.adopted = Number(v); render(); toast('已将新版本设为后续默认，既有镜头引用不变'); break; }
      case 'export-final': {
        if (API.enabled) {
          closeModal();
          await liveAction(() => API.submitExport(), (res) =>
            `交付检查通过：服务端提交导出 ${String(res.data.exportId || '').slice(0, 8)}，固定输入快照 ${(res.data.inputSnapshot && res.data.inputSnapshot.assets) || 0} 项`);
          break;
        }
        const checks = PAGES_LIBRARY.readinessChecks(M);
        const blocked = checks.filter((x: any) => x.st === '缺失');
        if (blocked.length) { toast(`导出被阻止：${blocked.map((x: any) => x.t).join('、')}；只读检查不自动补写`); break; }
        M.exports.unshift({ id: 'x-' + (M.exports.length + 1), episode: 1, title: '心魔誓写与官方模板', width: 720, height: 1280, time: '刚刚', version: M.activeProject.scriptRevision });
        closeModal(); render(); toast('交付检查通过，已按固定输入版本导出并生成可追溯记录（mock）'); break;
      }
      /* ===== 批次 B / C：创作效率与 Agent 生态 ===== */
      case 'wf-bible-tab': S.bibleTab = value; S.bibleItem = null; render(); break;
      case 'wf-bible-item': S.bibleItem = value; render(); break;
      case 'wf-evidence': openModal('evidence', value); break;
      case 'wf-block': {
        S.promptBlocks = S.promptBlocks || ['subject', 'framing', 'light', 'style'];
        const i = S.promptBlocks.indexOf(value);
        if (i >= 0) S.promptBlocks.splice(i, 1); else S.promptBlocks.push(value);
        render(); break;
      }
      case 'wf-mention': S.promptMention = value; render(); break;
      case 'wf-prompt-shot': S.promptShot = Number(value); render(); break;
      case 'wf-prompt-submit': toast('已生成提示词预览（待审草稿），未创建任务、未扣费'); break;
      case 'wf-prompt-save': {
        if (API.enabled) {
          await liveAction(() => API.savePrompt({
            shotKey: 'shot-' + (S.promptShot || 0),
            blocks: S.promptBlocks || ['subject', 'framing', 'light', 'style'],
            mentions: [S.promptMention || '林歌'],
          }), (res) => `服务端已保存不可变提示词版本 v${res.data.version}，输入快照固定`);
          break;
        }
        const key = 'pv-' + String(((S.promptVersions || []).length) + 1).padStart(2, '0');
        const name = `${key} · @${S.promptMention || '林歌'} · ${(S.promptBlocks || []).length} 块`;
        S.promptLibrary = S.promptLibrary || [];
        S.promptLibrary.unshift({ name, text: `${M.activeProject.configBaseline} · ${M.shots[S.promptShot || 0].prompt}` });
        S.promptVersions = S.promptVersions || [];
        S.promptVersions.push(name);
        render(); toast(`已保存不可变版本 ${key}，输入快照固定`); break;
      }
      case 'wf-voice-bind':
        if (API.enabled) {
          const pool = ((S.live && S.live.locks) || []).concat((S.live && S.live.voices) || []) as any[];
          const slot = pool.find((x: any) => x.name === value) || pool[0];
          if (!slot) { toast('服务端暂无角色实体，请先在资产库创建'); break; }
          await liveAction(() => API.bindVoice(slot.entity_id, 'Voice Clone v2'), (res) =>
            `服务端已绑定「${value || slot.name}」声线槽（${res.data.state}）`);
          break;
        }
        S.voiceSlots = S.voiceSlots || {};
        S.voiceSlots[value] = S.voiceSlots[value] ? null : 'Voice Clone v2 · 已绑定';
        if (!S.voiceSlots[value]) delete S.voiceSlots[value];
        render(); toast(`已更新「${value}」声线槽绑定`); break;
      case 'wf-line-redo': toast(`第 ${value} 句已进入待审候选，未覆盖已采用音轨`); break;
      case 'wf-local-sync':
        if (API.enabled) {
          const slot = ((S.live && S.live.voices) || [])[0];
          if (!slot) { toast('服务端暂无声线槽，请先绑定角色声线'); break; }
          await liveAction(() => API.localVoiceSync(slot.entity_id, 'adopt'), (res) =>
            `服务端局部同步「${slot.name}」→ ${res.data.state}，其他轨未改动：${res.data.otherTracksChanged === false ? '是' : '否'}`);
          break;
        }
        toast('已局部同步选中镜头：其他剪辑、音频与字幕保留（mock）'); break;
      case 'wf-remix':
        if (API.enabled) {
          const list = ((S.live && S.live.templates) || []);
          const tpl = list.find((x: any) => x.id === value) || list[0];
          if (!tpl) { toast('服务端暂无制作模板，需先导入模板后再 Remix'); break; }
          await liveAction(() => API.remixTemplate(tpl.id), (res) =>
            `服务端 Remix 成功：模板 ${String(res.data.id).slice(0, 8)} 复用计数 +1`);
          break;
        }
        S.remixCount = (S.remixCount || 0) + 1; render(); toast('已 Remix 到本项目，候选写回原项目并进入待审（mock）'); break;
      case 'wf-skill-review': {
        const [id, d] = value.split(':');
        if (API.enabled) {
          let review = ((S.live && S.live.reviews) || []).find((x: any) => x.state === 'pending');
          if (!review) {
            const created = await API.submitSkill('原型导入技能 · ' + (id || 'new'));
            if (!created.ok) { toast(API.message(created, '技能提交失败')); break; }
            review = { id: created.data.id };
          }
          await liveAction(() => API.decideReview(review.id, d === 'approve' ? 'approved' : 'rejected'), (res) =>
            `服务端审核结果 ${res.data.state}：技能状态由服务端维护`);
          break;
        }
        S.skillReviews = S.skillReviews || {}; S.skillReviews[id] = d;
        render(); toast(d === 'approve' ? '审核通过，技能已出现在技能墙（mock）' : '已驳回，技能停留在待审列表'); break;
      }
      case 'wf-lock':
        if (API.enabled) {
          const item = ((S.live && S.live.locks) || []).find((x: any) => x.name === value) || ((S.live && S.live.locks) || [])[0];
          if (!item) { toast('服务端暂无角色实体，请先在资产库创建'); break; }
          const locked = !item.locked;
          await liveAction(() => API.toggleLock(item.entity_id, locked, S.styleWall), (res) =>
            `服务端${locked ? '已锁定' : '已解锁'}实体「${item.name}」，仅写配置基线`);
          break;
        }
        S.entityLocks = S.entityLocks || {};
        S.entityLocks[value] = !S.entityLocks[value];
        render(); toast(S.entityLocks[value] ? '已锁定实体，镜头输入版本固定' : '已解锁实体'); break;
      case 'wf-style': S.styleWall = value; render(); toast(`风格墙已切换为 ${value}（仅写入配置基线草稿）`); break;
      case 'wf-agent-step': S.agentStep = Number(value); render(); toast(`导演 Agent 已推进到第 ${Number(value) + 1} 步（待审规划）`); break;
      case 'wf-agent-approve':
        if (API.enabled) {
          let plan = ((S.live && S.live.agent) || []).find((x: any) => x.state === 'awaiting_approval');
          if (!plan) {
            const created = await API.createAgentPlan('一键出集：拆镜 → 生成 → 交付检查', ['拆镜', '生成确认', '交付检查']);
            if (!created.ok) { toast(API.message(created, '规划创建失败')); break; }
            plan = { id: created.data.id };
          }
          await liveAction(() => API.approvePlan(plan.id, 'approved'), (res) =>
            `人类拍板完成：服务端规划 ${res.data.state}，不调用供应商、不改动已采用剧本`);
          break;
        }
        toast('人类拍板完成：规划写入待审草稿，不调用供应商、不改动已采用剧本'); break;
      case 'wf-one-click': openModal('quote', { count: 4, scope: '第 1 集 · 镜头 1–4', kind: 'video' }); break;
      case 'wf-mcp-tool':
        if (API.enabled) {
          const tool = ((S.live && S.live.mcp) || []).find((x: any) => x.name === value);
          const methods = tool && Array.isArray(tool.methods_json) ? tool.methods_json : [];
          await liveAction(() => API.callMcp(value, methods[0] || 'read'), (res) =>
            `${value} → 服务端只读试调用成功（剧集 ${res.data.result ? res.data.result.episodes : 0} 个），写操作 ${res.data.writes}`);
          break;
        }
        toast(`${value} → 只读返回成功（mock），写操作需进入报价或人工确认`); break;
      case 'assistant': ev.preventDefault(); toast('已生成待审草稿（mock）'); (t as HTMLFormElement).reset(); break;
      case 'task-drawer': drawer.hidden = false; break;
      case 'close-drawer': drawer.hidden = true; break;
      case 'close-modal': closeModal(); break;
      case 'backdrop': if (t === target) closeModal(); break;
      case 'theme': S.theme = S.theme === 'dark' ? 'light' : 'dark'; applyTheme(); render(); break;
      case 'reset': location.reload(); break;
      case 'toast': toast(value || '操作完成（mock）'); break;
      case 'backdrop-close': closeModal(); break;
      default: break;
    }
    if (action === 'nav') go('#/' + value);
  }
  document.addEventListener('click', handleAction);
  document.addEventListener('click', (event) => {
    if (event.target instanceof Element) selectLocale(event.target.closest<HTMLElement>('[data-locale]')?.dataset.locale);
  });
  document.addEventListener('change', (event) => {
    if (event.target instanceof HTMLSelectElement && event.target.hasAttribute('data-locale-select')) { selectLocale(event.target.value); return; }
    /* 文件选择等 change 事件同样走统一 action 分发（ref-file / upload-script 等，仅限目标自带 action） */
    if (event.target instanceof HTMLElement && event.target.matches('[data-action]')) void handleAction(event);
  });
  document.addEventListener('submit', handleAction);
  document.addEventListener('input', (ev) => {
    const el = ev.target as HTMLInputElement;
    const id = el.id;
    if (id === 'skillSearch' || id === 'assetSearch' || id === 'playletSearch') {
      const q = el.value.trim().toLowerCase();
      const sel = id === 'skillSearch' ? '.skill-card' : id === 'assetSearch' ? '.media-card' : '.creator-project-card';
      document.querySelectorAll<HTMLElement>(sel).forEach((card) => {
        card.hidden = !!(q && !card.textContent.toLowerCase().includes(q));
      });
    }
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { closeModal(); drawer.hidden = true; }
    const r = parseRoute();
    if (r.page !== 'canvas' || r.sub !== 'project') return;
    const el = ev.target as HTMLElement;
    const tag = (el.tagName || '').toLowerCase();
    if (['input', 'textarea', 'select'].includes(tag) || el.isContentEditable) return;
    const C = VIEWS_CANVAS, s = C.ensureBoard();
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault(); C.selectNode(s.boardSelection || (s.boardNodes[0] && s.boardNodes[0].id)); render(); return;
    }
    if (ev.key === 'Escape') { C.selectNode(null); render(); return; }
    const step = ev.shiftKey ? 40 : 10;
    const moves: Record<string, [number, number]> = { ArrowUp: [0, -step], ArrowDown: [0, step], ArrowLeft: [-step, 0], ArrowRight: [step, 0] };
    if (moves[ev.key]) {
      if (!s.boardSelection) return;
      ev.preventDefault(); C.moveSelected(moves[ev.key][0], moves[ev.key][1]); render(); queueCanvasSave(); return;
    }
    if (ev.key === 'Delete' || ev.key === 'Backspace') {
      if (!s.boardSelection) return;
      ev.preventDefault();
      if (C.deleteSelected()) { render(); queueCanvasSave(); toast(`已删除节点与关联连线${API.enabled ? '' : '（mock）'}`); }
    }
  });
  byId('closeDrawer').addEventListener('click', () => { drawer.hidden = true; });
  byId('themeBtn').addEventListener('click', () => { S.theme = S.theme === 'dark' ? 'light' : 'dark'; applyTheme(); render(); });
  byId('railHelp').addEventListener('click', () => openModal('help'));
  byId('creditBtn').addEventListener('click', () => go('#/credits'));
  document.addEventListener('dblclick', (ev) => {
    const target = ev.target as Element | null;
    const surface = target?.closest('#canvasSurface');
    if (!surface || target?.closest('.canvas-node,.canvas-quick,.cv-node,.cv-agent-bar,.canvas-tool-left,.canvas-tool-center')) return;
    const C = VIEWS_CANVAS, s = C.ensureBoard();
    const rect = (surface.querySelector('.cv-world') || surface).getBoundingClientRect();
    C.addNode(`新节点 ${s.boardNodes.length + 1}`, Math.max(20, ev.clientX - rect.left - 90), Math.max(20, ev.clientY - rect.top - 55));
    render(); queueCanvasSave(); toast(`已在画布创建节点${API.enabled ? '' : '（mock）'}`);
  });
  function routeEpisode() {
    const route = parseRoute();
    return route.page === 'studio' && ['board', 'timeline'].includes(route.sub) ? route.id || '' : '';
  }
  window.addEventListener('hashchange', async () => {
    const episode = routeEpisode();
    const route = parseRoute();
    if (API.enabled && route.page === 'canvas' && route.sub === 'project' && route.id) {
      if (episode !== API.episode) { API.episode = episode; API.board = ''; }
      const key = (S as { canvasKey?: string }).canvasKey || '';
      const canvasId = key.startsWith(`${route.id}:`) ? VIEWS_CANVAS.activeCanvasId() : 'main';
      await loadLiveCanvas(route.id, canvasId);
      render();
      return;
    }
    if (API.enabled && episode !== API.episode) {
      API.episode = episode;
      API.board = '';
      app.innerHTML = html`<p class="empty-state" role="status">正在加载剧集…</p>`;
      await API.refresh();
      if (episode !== routeEpisode()) return;
    }
    render();
  });

  applyTheme();
  if (!location.hash) history.replaceState(null, '', `${location.pathname}${location.search}#/home`);
  if (API.enabled) { API.episode = routeEpisode() || API.episode; API.apply(); }
  render();
  if (API.enabled) {
    const initial = parseRoute();
    if (initial.page === 'canvas' && initial.sub === 'project' && initial.id) {
      void loadLiveCanvas(initial.id).then(render);
    }
  }
  if (API && API.enabled) {
    API.connect().then((ok) => {
      render();
      if (ok) toast('已连接真实 API');
      else toast('API 连接失败');
    });
  }
