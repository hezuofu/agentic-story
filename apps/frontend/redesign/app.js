/* 漫剧工坊 · 纯前端 SPA 路由与交互（mock 驱动，不连接后端） */
(function () {
  const M = window.MOCK, S = window.STATE, E = window.EXTRA;
  const app = document.getElementById('app');
  const modalRoot = document.getElementById('modalRoot');
  const drawer = document.getElementById('taskDrawer');
  const drawerBody = document.getElementById('taskDrawerBody');
  const toastEl = document.getElementById('toast');
  const toastText = document.getElementById('toastText');
  let toastTimer = null;

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const badge = (label, tone = '') => `<span class="badge${tone ? ` badge-${tone}` : ''}">${esc(label)}</span>`;
  const art = (seed, variant) => M.art(seed, variant);
  const go = (hash) => { location.hash = hash; };
  const credits = () => M.credits;

  function toast(msg) {
    toastText.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
  }
  function openModal(kind, payload) {
    const spec = E.modal(kind, payload);
    if (!spec) return;
    modalRoot.innerHTML = `<div class="modal-backdrop" data-action="backdrop"><div class="modal${spec.wide ? ' wide' : ''}" role="dialog" aria-modal="true">
      <header><h2>${esc(spec.title)}</h2><button class="icon-btn" data-action="close-modal" aria-label="关闭">✕</button></header>
      <div class="modal-body">${spec.body}</div><footer>${spec.footer}</footer></div></div>`;
  }
  function closeModal() { modalRoot.innerHTML = ''; }

  window.UI = { esc, badge, art, go, toast, openModal, closeModal, credits };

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

  function renderRail(route) {
    const nav = document.getElementById('railNav');
    nav.innerHTML = railItems.map(([key, label, icon, href], i) =>
      `${i === 6 ? '<div class="rail-sep"></div>' : ''}<button class="rail-btn" data-action="rail" data-value="${key}" data-href="${href}" title="${label}" aria-label="${label}"${route === key ? ' data-active' : ''}>${M.icon(icon)}</button>`
    ).join('');
  }
  function renderTopNav() {
    document.getElementById('topNav').innerHTML = '';
    document.getElementById('creditNum').textContent = credits().toLocaleString();
  }
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', S.theme);
    localStorage.setItem('manju-theme', S.theme);
  }

  /* ============ 登录 ============ */
  function renderLogin() {
    document.body.classList.add('login-mode');
    return `<div class="login-shell"><div class="login-art"><div class="art-glow"></div><div class="art-lines"></div><div class="login-wordmark"><span class="brand-mark">漫</span>漫剧工坊 <small>MANJU STUDIO</small></div></div>
      <div class="login-side"><section class="login-panel"><span class="brand-mark">${M.icon('film')}</span><h1>登录剧场工作台</h1><p class="sub">把一句创意，拍成一部完整的漫剧</p>
      <form class="fields" data-action="login-submit"><label>邮箱<input type="email" value="maker@manju.studio" required></label><label>密码<input type="password" value="demo1234" required></label>
      <button class="btn btn-primary btn-lg">登录 ${M.icon('arrow')}</button></form>
      <p class="muted small" style="margin-top:16px;text-align:center">纯前端 mock 演示 · 任意账号可直接进入</p></section></div></div>`;
  }

  /* ============ 首页（对齐 Pavo 实测首页） ============ */
  function renderHome() {
    const mode = S.homeMode;
    const tabs = ['Pavo.Show', 'Discovery', 'Canvas', 'Short Drama', 'Marketing'];
    const works = S.showTab === 'Pavo.Show' ? M.showWorks : M.showWorks.filter((w) => w.tab === S.showTab);
    return `<div class="hero-glow" aria-hidden="true"><div class="glow-a"></div><div class="glow-b"></div></div>
      <div class="home-banner"><span class="banner-spark">✦</span><b>Heyyyan series models newly launched</b><span class="sep-dot">·</span><span>Up to 18% off</span><button data-action="toast" data-value="活动提示已关闭" aria-label="关闭">✕</button></div>
      <section class="page home-top">
        <h1>What do you want to create today?</h1>
        <div class="seg creation-modes"><button class="seg-item" data-action="home-mode" data-value="freedom"${mode === 'freedom' ? ' data-active' : ''}>Freedom creation</button>
          <button class="seg-item" data-action="home-mode" data-value="3d"${mode === '3d' ? ' data-active' : ''}>3D previs workspace</button></div>
        <form class="free-composer" data-action="free-submit">
          <textarea name="prompt" rows="3" placeholder="Just give instructions or upload references, Pavo will handle everything for you"></textarea>
          <div class="free-composer-bar"><div class="row"><button type="button" class="round-btn" data-action="toast" data-value="已打开参考上传（mock）" title="添加参考">+</button>
            <button type="button" class="pill-sm" data-action="toast" data-value="已选择 Agent 模式">✦ Agent ▾</button>
            <button type="button" class="round-btn" data-action="toast" data-value="已打开工具设置">⚙</button>
            <button type="button" class="round-btn" data-action="toast" data-value="已打开高级设置">◎</button></div>
            <button class="btn btn-primary btn-sm" type="submit">Send</button></div>
        </form>
        <nav class="bento home-bento">
          <a class="bento-card" href="#/creator"><div class="art">${art('bento-short-drama', 'tile')}</div><div class="scrim"></div><div class="content"><h3>Short Drama</h3><p>Spatial storytelling, a new paradigm for short drama</p></div></a>
          <a class="bento-card" href="#/canvas"><div class="art">${art('bento-infinite-canvas', 'tile')}</div><div class="scrim"></div><div class="content"><h3>Infinite Canvas</h3><p>Boundless canvas, limitless ideas</p></div></a>
          <a class="bento-card" href="#/skills"><div class="art">${art('bento-skills', 'tile')}</div><div class="scrim"></div><span class="corner">${M.icon('arrow')}</span><div class="content"><h3>Path-Guided FPV Flythrough</h3><p>100+ Skills <span class="more-link">More →</span></p></div></a>
        </nav>
      </section>
      <section class="show-section">
        <div class="show-head"><div class="show-tabs">${tabs.map((t) => `<button class="show-tab" data-action="show-tab" data-value="${esc(t)}"${S.showTab === t ? ' data-active' : ''}>${esc(t)}</button>`).join('')}</div>
          <button class="icon-btn" data-action="toast" data-value="作品搜索（mock）" aria-label="搜索作品">⌕</button></div>
        <div class="show-masonry">${works.map((w) => `<article class="show-card${w.span ? ' span-2' : ''}" data-action="show-detail" data-value="${w.id}"><div class="show-cover" style="height:${w.h}px"><div class="art">${art(w.seed, 'wide')}</div><div class="scrim"></div></div><div class="show-title">${esc(w.title)}</div></article>`).join('')}</div>
      </section>`;
  }

  /* ============ AI Script Creator（对应实测 /playlet/list） ============ */
  function renderCreator() {
    const mode = S.composerMode;
    const listed = S.projectTab === 'featured' ? M.projects.filter((x) => x.featured) : M.projects;
    return `<section class="creator-page">
      <h1>AI Script Creator</h1><p class="creator-sub">Create Your Next Hit Short Drama with AI</p>
      <div class="creator-box">
        <div class="creator-tabs"><button class="creator-tab${mode === 'upload' ? ' active' : ''}" data-action="composer-mode" data-value="upload">↑ Upload My Script</button>
          <button class="creator-tab${mode === 'ai' ? ' active' : ''}" data-action="composer-mode" data-value="ai">▤ Generate Script with AI</button></div>
        <form class="creator-inner" data-action="composer-submit">
          <div class="creator-drop">
            ${mode === 'upload' ? `<div class="row" style="justify-content:center;margin-bottom:14px"><label class="creator-pill${S.pasteMode ? '' : ' active'}">↑ Upload My Script<input type="file" accept=".txt,.md,.markdown,.docx" data-action="upload-script" hidden></label>
                <button type="button" class="creator-pill${S.pasteMode ? ' active' : ''}" data-action="paste-mode" data-value="paste">Paste Script</button></div>
              ${S.pasteMode ? `<textarea name="script" rows="7" placeholder="Paste your script here. Supports TXT/DOCX/Markdown formats; up to 100,000 characters"></textarea><div class="creator-count num">0 / 100000</div>`
                : `<div class="drop-hint"><p>Supports TXT/DOCX/Markdown formats; script length up to 100,000 characters. Drag and drop here to upload</p></div>`}`
              : `<textarea name="idea" rows="7" placeholder="Enter your story ideas here. You can include story setting, protagonist traits, plot, ending, etc..."></textarea><div class="creator-count num">0 / 100000</div>`}
          </div>
          <div class="creator-footer"><div class="row wrap"><span class="creator-pill">✧ Style ▾</span><span class="creator-pill">▯ 9:16 ▾</span><span class="creator-pill num">05 Episodes ▾</span></div>
            <button class="btn btn-primary btn-sm" type="submit">Start Creating</button></div>
        </form>
      </div>
      <div class="creator-projects-head"><div class="row"><span class="creator-tab-label${S.projectTab === 'mine' ? ' active' : ''}" data-action="project-tab" data-value="mine">My Projects</span>
        <span class="creator-tab-label${S.projectTab === 'featured' ? ' active' : ''}" data-action="project-tab" data-value="featured">Featured Projects</span></div>
        <a class="creator-pill" href="#/playlet">Manage</a></div>
      <div class="creator-project-grid">${listed.map((x) => `<article class="creator-project"><a class="creator-cover" href="#/playlet/${x.id}/outline"><div class="art">${art(x.seed, 'wide')}</div><div class="scrim"></div></a>
        <div class="creator-meta"><div class="row"><b>${esc(x.name)}</b><span class="spacer"></span><button class="icon-btn-sm" data-action="toast" data-value="更多操作（mock）">···</button></div>
        <div class="small muted num">${x.episodes} Episodes · ${x.updated}</div></div></article>`).join('')}</div>
    </section>`;
  }

  /* ============ 工作台公共框架（对齐 Pavo 三段胶囊进度条） ============ */
  function studioShell(page, stage, body) {
    const p = M.activeProject;
    const done = { outline: p.scriptCompleted, assets: true, episodes: false };
    const steps = [
      ['outline', 'Script Outline', '#/studio/outline'],
      ['assets', 'Asset Library', '#/studio/assets'],
      ['episodes', 'Episode Videos', '#/studio/episodes'],
    ];
    const pipeline = `<nav class="pipeline" aria-label="制作阶段">${steps.map(([key, en, href], i) => {
      const complete = done[key] && key !== stage;
      return `<a class="pipeline-step${key === stage ? ' current' : ''}${complete ? ' done' : ''}" href="${href}"${key === stage ? ' aria-current="page"' : ''}>${complete ? '✓' : `${i + 1}.`} ${en}</a>${i < 2 ? '<span class="pipeline-arrow" aria-hidden="true">›</span>' : ''}`;
    }).join('')}</nav>`;
    const ext = [
      ['项目概览', '#/studio/overview', 'overview'],
      ['分镜与镜头', '#/studio/board/ep-1', 'board'],
      ['媒体中心', '#/studio/media', 'media'],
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
      `<a class="studio-episode" href="#/studio/board/${e.id}"${S.episodeId === e.id ? ' aria-current="true"' : ''}>第 ${e.number} 集 · ${esc(e.title)}</a>`).join('');
    return `<div class="studio-head"><div class="row"><a class="back" href="#/creator">←</a><span class="pname">${esc(p.name)}</span></div>
      ${pipeline}
      <div class="right">${p.needsUpdate ? badge('3 镜 needsUpdate', 'warn') : ''}<button class="btn btn-ghost btn-sm" data-action="conflict-modal">409 冲突</button>
      <button class="btn btn-ghost btn-sm" data-action="toggle-studio-right">写作助理 / 任务</button></div></div>
      <div class="studio-ext"><span class="small muted">延展制作</span>${ext.map(([label, href, key]) =>
        `<a href="${href}"${page === key ? ' data-active' : ''}>${label}</a>`).join('')}
        <details class="studio-ep-switch"><summary>切换剧集 ▾</summary><div class="studio-ep-pop">${episodeLinks}</div></details></div>
      <div class="studio-body"><div class="studio-main">${body}</div>
      <aside class="studio-right" id="studioRight"${S.showStudioRight ? '' : ' hidden'}><details class="studio-inspector" open><summary>写作助理</summary><div class="studio-chat">
        <div class="turn"><p><strong>你</strong></p><p>把第 1 集开场改得更克制，保留第 5 秒悬念。</p><p><strong>写作助理</strong></p><p>已生成待审草稿，附 3 条原文证据；未改动已采用剧本。</p></div>
        <form class="fields" data-action="assistant"><label>消息<textarea name="message" rows="2" placeholder="从一段创意开始，或调整当前剧本"></textarea></label><button class="btn btn-primary btn-sm">发送</button></form></div></details>
        <details class="studio-inspector" open><summary>项目任务</summary><div class="inspector-body">${taskListHtml()}</div></details></aside></div>`;
  }
  function taskListHtml() {
    return `<div class="task-list">${M.tasks.slice(0, 4).map((t) => `<div class="task-item" data-action="task-drawer"><div class="row"><span>${esc(t.label)} · 第 ${t.episode} 集</span>${badge(t.status === 'succeeded' ? '完成' : t.status === 'running' ? '处理中' : t.status === 'needs_review' ? '待核对' : '失败', t.status === 'succeeded' ? 'success' : t.status === 'failed' ? 'danger' : 'warn')}</div>
      <div class="meta">${esc(t.model)} · ${t.time}</div><div class="task-bar"><i style="width:${t.percent}%"></i></div></div>`).join('')}</div>`;
  }

  /* ============ 阶段 1 · Script Outline（对齐实测窄栏 + 底部浮动条） ============ */
  function outlineView() {
    const p = M.activeProject;
    return `<div class="stage-narrow">
      <h1 class="stage-title">${esc(p.name)}</h1>
      <div class="style-line"><span class="style-tag">▣ Video Style: ${esc(p.style)}</span><span class="style-tag">▯ Aspect Ratio: ${esc(p.ratio)}</span></div>
      <div class="card synopsis-card">
        <div class="syn-row"><label>Synopsis</label><div></div></div>
        <div class="syn-row"><label>Episodes</label><div class="num">${p.episodes}</div></div>
        <div class="syn-row"><label>Story Type</label><div>${esc(p.storyType)}</div></div>
        <div class="syn-row"><label>Target Audience</label><div>${esc(p.audience)}</div></div>
        <div class="syn-row"><label>Synopsis Outline</label><p>${esc(p.outline)}</p></div>
      </div>
      <div class="card script-content"><div class="row"><h3>Script Content</h3><span class="spacer"></span><button class="icon-btn-sm" data-action="toast" data-value="稿件历史与修订基线（mock）">···</button></div>
        ${M.episodes.slice(0, 2).map((ep, i) => `<details class="episode-block"${i === 0 ? ' open' : ''}><summary><span class="caret">▾</span><b>Episode ${ep.number} ${esc(ep.title)}</b>${badge(ep.status, ep.status === 'Completed' ? 'success' : 'warn')}<span class="spacer"></span><span class="small muted">${ep.characters} Characters | ${ep.scenes} Scene</span></summary>
          <div class="episode-body">${M.scriptScenes.map((sc) => `<div class="scene-block"><h4>${sc.code}</h4><div class="scene-meta">时空：${esc(sc.title)}</div><div class="scene-meta">出场角色：${esc(sc.characters)}</div><p>${esc(sc.text).replace(/\n/g, '<br>')}</p></div>`).join('')}
            <div class="actions" style="margin-top:12px"><button class="btn btn-ghost btn-sm" data-action="toast" data-value="已保存场次草稿，不继承已采用素材（mock）">编辑场次</button><a class="btn btn-quiet btn-sm" href="#/studio/board/${ep.id}">查看分镜 →</a></div></div></details>`).join('')}
      </div></div>
      <div class="stage-footer"><span class="footer-orb">✦</span><span class="stage-footer-msg">Script organized. Assets are ready to be generated.</span><span class="spacer"></span>
        <button class="btn btn-quiet btn-sm" data-action="conflict-modal">模拟 409 冲突</button><a class="btn btn-white btn-sm" href="#/studio/assets">Next</a></div>`;
  }

  /* ============ 阶段 2 · Asset Library（对齐实测横排卡与绿色提示条） ============ */
  function assetsView() {
    const tabs = [['all', 'All'], ...Object.entries(M.entityKinds).map(([k, label]) => [k, label === '人物' ? 'Characters List' : label === '地点' ? 'Scenes List' : label === '道具' ? 'Props List' : 'Looks List'])];
    const kind = S.assetCategory;
    const list = M.entities.filter((e) => kind === 'all' || e.kind === kind);
    const label = M.entityKinds[kind] || 'Character';
    return `<div class="assets-page">
      <div class="assets-top"><div class="assets-tabs-wrap"><div class="count-tabs">${tabs.map(([k, name]) =>
        `<button class="count-tab asset-tab" data-action="asset-cat" data-value="${k}"${kind === k ? ' data-active' : ''}>${name}</button>`).join('')}</div>
        <div class="asset-tip-bubble">Before generating assets, please note that generated versions are bound to shots, not names</div></div>
        <div class="assets-sync"><button class="btn btn-quiet btn-sm" data-action="toast" data-value="已同步未生成镜头（mock）">↻ Sync Assets</button>
          <span class="small muted">Auto Sync</span><span class="switch" role="switch" aria-checked="${S.autoSync}" data-action="toggle-sync"></span></div></div>
      <div class="asset-add-bar"><div><b>Add New ${label === '人物' ? 'Character' : label}</b><p>Create a Blank Character or Add from Library.</p></div>
        <button class="btn btn-white btn-sm" data-action="add-entity">+ Add</button></div>
      <div class="asset-row-grid">${list.map((e) => `<article class="asset-mini" id="entity-${e.id}">
        <div class="asset-mini-portrait"><div class="art">${art(e.name + e.id, 'portrait')}</div><div class="scrim"></div>
          ${e.adopted ? '<span class="corner-mark">✓</span>' : ''}</div>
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
    return `<div class="episodes-page">
      <div class="row" style="margin-bottom:20px"><h1 class="stage-title">${M.episodes.length} Episodes</h1><span class="spacer"></span>
        <button class="btn btn-ghost btn-sm" data-action="toast" data-value="已新建剧集草稿（mock）">+ New Episode</button>
        <button class="btn btn-white btn-sm" data-action="toast" data-value="已进入批量选择模式（mock）">Bulk Select</button></div>
      <div class="episode-row-grid">${M.episodes.map((e) => `<article class="episode-wide">
        <div class="episode-wide-num num">${e.number}</div>
        <div class="episode-wide-thumb"><div class="art">${art('ep' + e.number, 'wide')}</div><div class="scrim"></div><span class="thumb-play">▣</span></div>
        <div class="episode-wide-body"><div class="row"><b>${esc(e.title)}</b><span class="spacer"></span>
          <button class="icon-btn-sm" data-action="toast" data-value="第 ${e.number} 集：${esc(e.synopsis)}">···</button></div>
          <div class="small muted num">${e.characters} Characters | ${e.scenes} Scene</div>
          <div class="row" style="margin-top:12px"><button class="btn btn-white btn-sm" data-action="quote-modal" data-count="${e.shots || 4}" data-scope="第 ${e.number} 集 · ${esc(e.title)}">Generate Storyboard Script</button></div></div></article>`).join('')}</div>
      <p class="asset-foot-note small muted">每集先核对角色数与场景数，再生成分镜脚本；提交前展示可取得价格与次数确认，确认前无任务、无扣费。</p></div>
      <div class="stage-footer"><span class="footer-orb">✦</span><span class="stage-footer-msg">分镜采用后可单镜或批量提交生成；导出使用固定输入版本。</span><span class="spacer"></span>
        <a class="btn btn-quiet btn-sm" href="#/studio/timeline">时间线工作台</a><a class="btn btn-white btn-sm" href="#/studio/timeline">Next</a></div>`;
  }

  /* ============ 分镜与多 Take ============ */
  function boardView() {
    const ep = M.episodes.find((e) => e.id === S.episodeId) || M.episodes[0];
    return `<a class="back" href="#/studio/episodes">← 返回分集视频</a>
      <div class="panel-title"><div><h1>第 ${ep.number} 集 · ${esc(ep.title)}</h1><p>${M.shots.length} 个镜头 · 3 个已采用画面 · 双修订基线：${M.activeProject.scriptRevision} / ${M.activeProject.configBaseline}</p></div>
        <div class="panel-actions"><button class="btn btn-ghost btn-sm" data-action="conflict-modal">冲突演示</button>
        <button class="btn btn-primary btn-sm" data-action="quote-modal" data-count="${M.shots.length}" data-scope="第 ${ep.number} 集 · 批量 ${M.shots.length} 镜">批量生成</button></div></div>
      ${M.activeProject.needsUpdate ? `<div class="notice-bar"><span>上游剧本变更：3 个镜头标记为 needsUpdate，既有素材继续引用已固定版本，不自动替换。</span><span class="spacer"></span><button class="btn btn-ghost btn-sm" data-action="quote-modal" data-count="3" data-scope="局部更新 · 3 镜">局部更新</button></div>` : ''}
      ${M.shots.map((shot) => `<article class="shot-row" id="shot-${shot.index}"><div class="shot-head"><h4>${shot.title} · ${shot.seconds} 秒</h4>
        <span class="version-chip">${esc(shot.framing)}</span><span class="version-chip">${shot.entities.map(esc).join(' · ')}</span><span class="spacer"></span>
        <button class="btn btn-quiet btn-sm" data-action="toast" data-value="已保存为新分镜草稿，不继承已采用素材">编辑镜头</button></div>
        <div class="shot-grid"><div class="shot-pane"><h5>画面描述 <span>${shot.seconds}s</span></h5><p>${esc(shot.description)}</p>
          <p class="small muted" style="margin-top:10px">提示词：${esc(shot.prompt)}</p>
          <div class="actions" style="margin-top:12px"><button class="btn btn-ghost btn-sm" data-action="quote-modal" data-count="1" data-scope="${shot.title}">单镜生成</button><button class="btn btn-quiet btn-sm" data-action="toast" data-value="已上移/下移镜头并生成新草稿">↑ ↓ 重排</button></div></div>
        ${['image', 'video', 'audio'].map((kind) => {
          const takes = shot.takes[kind] || [];
          const adopted = takes.find((t) => t.adopted);
          return `<div class="shot-pane"><h5>${kind === 'image' ? '参考图' : kind === 'video' ? '视频' : '音频'} ${adopted ? badge('已采用', 'accent') : badge('未采用', '')}</h5>
            <div class="shot-media">${adopted ? `<div class="art">${art(shot.index + kind + adopted.id, kind === 'audio' ? 'portrait' : 'wide')}</div>` : '未采用'}</div>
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
    const checks = [
      ['ok', '画面轨道完整', '4 / 4 个镜头已采用画面'],
      ['ok', '输入素材版本已固定', '导出记录角色 v1 / 场景 v1'],
      ['warn', '音频越界', '镜头 03 音频超出 0.4 秒，导出前可自动裁切'],
      ['ok', '字幕轨对齐', 'SRT 与 24 帧时间码一致'],
    ];
    return `<a class="back" href="#/studio/board/ep-1">← 返回分镜</a>
      <div class="panel-title"><div><h1>时间线工作台 · 第 1 集</h1><p>360×640 实时预览 · 720×1280 MP4 与独立字幕导出 · 固定输入版本</p></div>
        <div class="panel-actions"><button class="btn btn-ghost btn-sm" data-action="toast" data-value="已更新画面轨，保留音轨与手工剪辑">局部同步画面轨</button><button class="btn btn-primary btn-sm" data-action="export-final">导出前检查并导出</button></div></div>
      <div class="timeline-layout"><aside class="preview-stage"><div class="phone-frame"><div class="art">${art('timeline-preview', 'portrait')}</div><div class="overlay">[1-1] 林歌：这份模板，上个月刚被改过。</div></div>
        <div class="row small muted"><span>00:08 / 00:24</span><span class="spacer"></span><span>9:16 · 360×640</span></div></aside>
        <div style="min-width:0"><div class="timeline-tracks"><div class="track-head"><span>多轨时间线</span><span class="small muted">24 fps · 3 轨</span></div>
          <div class="timeline-lane"><span class="lane-label">画面</span>${M.shots.map((s) => `<span class="clip">${s.title} · ${s.framing}</span>`).join('')}</div>
          <div class="timeline-lane"><span class="lane-label">音频</span><span class="clip audio">对白 · 敖光</span><span class="clip audio">对白 · 阿九</span><span class="clip audio">环境音 · 客服大厅</span></div>
          <div class="timeline-lane"><span class="lane-label">字幕</span><span class="clip caption">[1-1] 按官方模板…</span><span class="clip caption">可这份模板…</span></div></div>
          <div class="export-card" style="margin-top:18px"><div class="section-head"><h3>交付前检查</h3><span>3 项通过 · 1 项提示</span></div>
            <div class="check-list">${checks.map(([state, title, desc]) => `<div class="check-row"><span class="state ${state}"></span><span>${title}</span><span class="desc">${desc}</span></div>`).join('')}</div>
            <div class="notice-bar" style="margin:14px 0 0">缺失或无效轨道阻止提交；历史成片始终从原导出固定版本播放，不受后续改动影响。</div></div></div></div>`;
  }

  /* ============ 媒体中心 ============ */
  function mediaView() {
    const statusTone = (s) => s === 'succeeded' ? 'success' : s === 'failed' ? 'danger' : 'warn';
    const statusText = (s) => ({ queued: '排队中', submitting: '提交中', running: '生成中', succeeded: '可采用', failed: '失败', needs_review: '待核对' }[s] || s);
    return `<div class="panel-title"><div><h1>媒体中心</h1><p>任务租约恢复 · 供应商任务 ID 对账 · 预算原子性校验</p></div>
      <div class="panel-actions"><button class="btn btn-ghost btn-sm" data-action="task-drawer">任务中心</button><button class="btn btn-primary btn-sm" data-action="quote-modal" data-count="4">新建生成批次</button></div></div>
      <div class="meta-grid">${[['本月已生成', '128 次'], ['成功 / 失败', '121 / 3'], ['剩余积分', credits().toLocaleString()], ['待核对', '1 项']].map(([k, v]) => `<div class="meta-cell"><label>${k}</label><div class="num">${v}</div></div>`).join('')}</div>
      <div class="list">${M.tasks.map((t) => `<div class="list-item"><span class="rev num">${t.id.slice(0, 8)}</span><div class="grow"><div class="t">${esc(t.label)} · 第 ${t.episode} 集 · ${esc(t.model)}</div><div class="d">${t.time} · ${t.percent}%</div></div>
        ${badge(statusText(t.status), statusTone(t.status))}
        ${t.status === 'failed' ? `<button class="btn btn-ghost btn-sm" data-action="toast" data-value="已按供应商任务 ID 重试">重试</button>` : ''}
        ${t.status === 'needs_review' ? `<button class="btn btn-primary btn-sm" data-action="toast" data-value="已标记为待核对">核对</button>` : ''}</div>`).join('')}</div>`;
  }

  /* ============ 项目概览 / 发行 ============ */
  function overviewView() {
    const steps = [
      ['采用剧本', true, '故事、分集大纲与剧本', '#/studio/outline'],
      ['建立剧集', true, `${M.episodes.length} 集`, '#/studio/episodes'],
      ['确认分镜', true, '2 集已采用', '#/studio/board/ep-1'],
      ['准备素材', true, `${M.entities.length} 个实体`, '#/studio/assets'],
      ['导出成片', true, `${M.exports.length} 个成片交付版本`, '#/studio/release'],
    ];
    return `<div class="panel-title"><div><h1>制作进度</h1><p>单一数据源 · 继续制作不会自动拆镜或触发付费生成</p></div><a class="btn btn-primary btn-sm" href="#/studio/outline">继续制作 →</a></div>
      <div class="check-list">${steps.map(([name, done, info, href]) => `<a class="check-row" href="${href}"><span class="state ${done ? 'ok' : 'miss'}"></span><span>${name}</span><span class="desc">${info}</span>${badge(done ? '已完成' : '待完成', done ? 'success' : 'muted')}</a>`).join('')}</div>`;
  }
  function releaseView() {
    return `<div class="panel-title"><div><h1>发行与本地化</h1><p>一次母版，多语种字幕与配音，输出各渠道规格</p></div>
      <div class="panel-actions"><button class="btn btn-ghost btn-sm" data-action="publish-modal">Publish Short Drama</button><a class="btn btn-primary btn-sm" href="#/studio/timeline">前往时间线</a></div></div>
      <div class="list">${M.exports.map((x) => `<div class="list-item"><span class="rev num">${x.width}×${x.height}</span><div class="grow"><div class="t">第 ${x.episode} 集 · ${esc(x.title)}</div><div class="d">${x.time} · ${x.version}</div></div>
        ${badge('已成片', 'success')}<button class="btn btn-ghost btn-sm" data-action="toast" data-value="已下载独立字幕">字幕</button><button class="btn btn-primary btn-sm" data-action="toast" data-value="已下载 MP4（mock）">下载 MP4</button></div>`).join('')}</div>`;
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
    const P = window.PAGES_SHOW, L = window.PAGES_PLAYLET, A = window.PAGES_ACCOUNT, B = window.PAGES_LIBRARY, C = window.VIEWS_CANVAS;
    document.body.classList.toggle('login-mode', r.page === 'login');
    if (r.page === 'login') { app.innerHTML = renderLogin(); return; }
    let railKey = r.page, body = '';
    switch (r.page) {
      case 'home': body = renderHome(); railKey = 'home'; break;
      case 'inspiration': body = P.renderInspiration(); railKey = 'home'; break;
      case 'show': body = P.renderShow(r.sub); railKey = 'home'; break;
      case 'mode': body = r.sub === '3d-previs' ? P.render3dPrevis() : P.renderFreeform(); railKey = 'home'; break;
      case 'discovery': body = P.renderDiscoveryTools(); railKey = 'home'; break;
      case 'short-drama': body = L.renderShortDramaHome(); railKey = 'short'; break;
      case 'creator': body = renderCreator(); railKey = 'short'; break;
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
        S.episodeId = r.id && r.id.startsWith('ep-') ? r.id : S.episodeId;
        switch (r.sub) {
          case 'outline': S.stage = 'outline'; body = studioShell('outline', 'outline', outlineView()); railKey = 'project'; break;
          case 'assets': S.stage = 'assets'; body = studioShell('assets', 'assets', assetsView()); railKey = 'project'; break;
          case 'episodes': S.stage = 'episodes'; body = studioShell('episodes', 'episodes', episodesView()); railKey = 'project'; break;
          case 'board': S.stage = 'episodes'; body = studioShell('board', 'episodes', boardView()); railKey = 'project'; break;
          case 'timeline': S.stage = 'episodes'; body = studioShell('timeline', 'episodes', timelineView()); railKey = 'project'; break;
          case 'media': S.stage = 'episodes'; body = studioShell('media', 'episodes', mediaView()); railKey = 'project'; break;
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
      case 'help': body = B.projectSubPage('help'); break;
      default: body = renderHome();
    }
    app.innerHTML = body;
    document.body.classList.toggle('assistant-open', !!S.showStudioRight && r.page === 'studio');
    renderRail(railKey);
    renderTopNav();
    document.getElementById('taskDrawerBody').innerHTML = taskListHtml();
  }

  /* ============ 事件委托 ============ */
  document.addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-action],[data-nav]');
    if (!t) return;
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
      case 'free-submit': ev.preventDefault(); toast('已拆解需求卡，确认后再进入生产（mock）'); go('#/creator'); break;
      case 'toggle-studio-right': {
        S.showStudioRight = !S.showStudioRight;
        const panel = document.getElementById('studioRight');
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
      case 'composer-submit':
        ev.preventDefault(); toast('已创建项目草稿并进入三段式流水线（mock）'); go('#/studio/outline'); break;
      case 'login-submit':
        ev.preventDefault(); toast('登录成功（mock）'); go('#/home'); break;
      case 'asset-cat': S.assetCategory = value; render(); break;
      case 'global-asset-cat': S.globalAssetCategory = value; render(); break;
      case 'quick-node': {
        const C = window.VIEWS_CANVAS, s = C.ensureBoard();
        const len = s.boardNodes.length;
        C.addNode(value || 'New Node', 120 + (len % 4) * 190, 470 - Math.floor(len / 4) * 120);
        render(); toast(`已创建节点「${value}」（mock）`); break;
      }
      case 'canvas-new-work': toast('已新建画布项目（mock）'); go('#/canvas/project/p-canvas-1'); break;
      case 'canvas-submit': ev.preventDefault(); toast('已拆解参考素材与指令，正在创建画布节点（mock）'); go('#/canvas/project/p-canvas-1'); break;
      case 'canvas-agent': ev.preventDefault(); toast('已发送给 Agent，生成结果将作为新节点（mock）'); t.reset(); break;
      case 'canvas-shuffle': toast('已换一批推荐技能（mock）'); break;
      case 'canvas-skill': toast('已把技能载入当前画布对话（mock）'); break;
      case 'canvas-node': window.VIEWS_CANVAS.selectNode(value); render(); break;
      case 'canvas-node-deselect': window.VIEWS_CANVAS.selectNode(null); render(); break;
      case 'canvas-node-delete':
        if (window.VIEWS_CANVAS.deleteSelected()) { render(); toast('已删除节点与关联连线（mock）'); }
        break;
      case 'canvas-public': t.classList.toggle('on'); toast(t.classList.contains('on') ? '画布已设为公开' : '画布已设为私密'); break;
      case 'canvas-publish-submit': toast('作品已提交发布，等待审核（mock）'); go('#/my-work'); break;
      case 'assistant-open': {
        S.showStudioRight = true;
        const panel = document.getElementById('studioRight');
        if (panel) panel.hidden = false;
        document.body.classList.add('assistant-open');
        break;
      }
      case 'toggle-sync': S.autoSync = !S.autoSync; render(); toast(S.autoSync ? 'Auto Sync 已开启' : 'Auto Sync 已关闭'); break;
      case 'skill-cat': S.skillCategory = value; render(); break;
      case 'skill-scope': toast(`已切换 ${value}（mock）`); break;
      case 'skill-detail': openModal('skill', value); break;
      case 'skill-page': go('#/skills/' + value); break;
      case 'new-skill': go('#/skills/new'); break;
      case 'inspiration-sort': S.inspirationSort = value; render(); break;
      case 'inspiration-cat': S.inspirationCat = value; render(); break;
      case 'show-media': S.showMedia = value; render(); break;
      case 'show-hot-cat': S.showHotCat = value; render(); break;
      case 'tool-open': toast(`已打开创意工具「${value}」（mock）`); go('#/mode/freeform'); break;
      case 'playlet-tab': S.playletTab = value; render(); break;
      case 'playlet-open': go('#/playlet/' + value + '/outline'); break;
      case 'credit-page': go('#/' + value); break;
      case 'sub-tab': S.subTab = value; render(); break;
      case 'upgrade-cycle': S.upgradeCycle = value; render(); break;
      case 'watermark-toggle': S.watermarkExport = S.watermarkExport === false; render(); toast(S.watermarkExport === false ? '成片水印已关闭' : '成片水印已开启'); break;
      case 'credit-tab': S.creditStoreTab = value; render(); break;
      case 'add-entity': toast('已打开新增资产表单（mock）'); go('#/studio/assets'); break;
      case 'import-book': toast('已打开书籍导入（mock）'); break;
      case 'book-detail': toast('已定位到书籍章节列表'); break;
      case 'open-chapter': toast(`第 ${value} 章已冻结改编快照（mock）`); break;
      case 'quote-modal': openModal('quote', { count: Number(t.dataset.count || 4), scope: t.dataset.scope, kind: t.dataset.kind }); break;
      case 'confirm-quote': {
        const count = Number(value || 4), cost = count * 16;
        const scope = t.dataset.scope || '第 1 集 · 镜头 1–4', kind = t.dataset.kind || 'image';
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
        M.tasks.unshift({ id: 'job-' + Math.random().toString(16).slice(2, 6), label: '批量生成 · ' + batch, episode: 1, shot: 1, status: 'running', percent: 12, time: '刚刚', model: 'Seedance 2.5' });
        S.quoteBatches[key] = batch;
        closeModal(); toast(`已确认 ${count} 次生成，批次 ${batch}，消耗 ${cost} 积分（mock）`); render(); break;
      }
      case 'impact-modal': openModal('impact'); break;
      case 'sync-all-modal': openModal('syncAll'); break;
      case 'confirm-sync-all':
        S.autoSyncAll = true; closeModal(); render(); toast('自动同步全部已开启：仅标记 needsUpdate，未创建任务、未扣费（mock）'); break;
      case 'conflict-modal': openModal('conflict'); break;
      case 'publish-modal': openModal('publish'); break;
      case 'take-modal': { const [i, k] = value.split(':'); openModal('take', { index: Number(i), kind: k }); break; }
      case 'adopt-take': {
        const [i, k, id] = value.split(':');
        const shot = M.shots.find((x) => x.index === Number(i));
        if (shot?.takes[k]) shot.takes[k].forEach((x) => { x.adopted = x.id === id; });
        closeModal(); render(); toast('已采用该 Take，输入版本已固定'); break;
      }
      case 'adopt-asset': { const [id, v] = value.split(':'); const e = M.entities.find((x) => x.id === id); if (e) e.adopted = Number(v); render(); toast('已将新版本设为后续默认，既有镜头引用不变'); break; }
      case 'export-final': toast('交付前检查通过，已按固定输入版本导出（mock）'); break;
      case 'assistant': ev.preventDefault(); toast('已生成待审草稿（mock）'); t.reset(); break;
      case 'task-drawer': drawer.hidden = false; break;
      case 'close-drawer': drawer.hidden = true; break;
      case 'close-modal': closeModal(); break;
      case 'backdrop': if (t === ev.target) closeModal(); break;
      case 'theme': S.theme = S.theme === 'dark' ? 'light' : 'dark'; applyTheme(); render(); break;
      case 'reset': location.reload(); break;
      case 'toast': toast(value || '操作完成（mock）'); break;
      case 'backdrop-close': closeModal(); break;
      default: break;
    }
    if (action === 'nav') go('#/' + value);
  });
  document.addEventListener('input', (ev) => {
    const id = ev.target.id;
    if (id === 'skillSearch' || id === 'assetSearch' || id === 'playletSearch') {
      const q = ev.target.value.trim().toLowerCase();
      const sel = id === 'skillSearch' ? '.skill-card' : id === 'assetSearch' ? '.media-card' : '.creator-project-card';
      document.querySelectorAll(sel).forEach((card) => {
        card.hidden = !!(q && !card.textContent.toLowerCase().includes(q));
      });
    }
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { closeModal(); drawer.hidden = true; }
    const r = parseRoute();
    if (r.page !== 'canvas' || r.sub !== 'project') return;
    const tag = (ev.target.tagName || '').toLowerCase();
    if (['input', 'textarea', 'select'].includes(tag) || ev.target.isContentEditable) return;
    const C = window.VIEWS_CANVAS, s = C.ensureBoard();
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault(); C.selectNode(s.boardSelection || (s.boardNodes[0] && s.boardNodes[0].id)); render(); return;
    }
    if (ev.key === 'Escape') { C.selectNode(null); render(); return; }
    const step = ev.shiftKey ? 40 : 10;
    const moves = { ArrowUp: [0, -step], ArrowDown: [0, step], ArrowLeft: [-step, 0], ArrowRight: [step, 0] };
    if (moves[ev.key]) {
      if (!s.boardSelection) return;
      ev.preventDefault(); C.moveSelected(moves[ev.key][0], moves[ev.key][1]); render(); return;
    }
    if (ev.key === 'Delete' || ev.key === 'Backspace') {
      if (!s.boardSelection) return;
      ev.preventDefault();
      if (C.deleteSelected()) { render(); toast('已删除节点与关联连线（mock）'); }
    }
  });
  document.getElementById('closeDrawer').addEventListener('click', () => { drawer.hidden = true; });
  document.getElementById('themeBtn').addEventListener('click', () => { S.theme = S.theme === 'dark' ? 'light' : 'dark'; applyTheme(); render(); });
  document.getElementById('railHelp').addEventListener('click', () => openModal('help'));
  document.getElementById('creditBtn').addEventListener('click', () => go('#/credits'));
  document.addEventListener('dblclick', (ev) => {
    const surface = ev.target.closest('#canvasSurface');
    if (!surface || ev.target.closest('.canvas-node,.canvas-quick,.cv-node,.cv-agent-bar,.canvas-tool-left,.canvas-tool-center')) return;
    const C = window.VIEWS_CANVAS, s = C.ensureBoard();
    const rect = (surface.querySelector('.cv-world') || surface).getBoundingClientRect();
    C.addNode(`新节点 ${s.boardNodes.length + 1}`, Math.max(20, ev.clientX - rect.left - 90), Math.max(20, ev.clientY - rect.top - 55));
    render(); toast('已在画布创建节点（mock）');
  });
  window.addEventListener('hashchange', render);

  applyTheme();
  if (!location.hash) location.hash = '#/home';
  render();
})();
