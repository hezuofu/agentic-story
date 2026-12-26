import { html, t } from './i18n.js';
/* 短剧创作全链路界面：AI Script Creator → 三段式 → 发布与作品管理（mock 驱动） */
import { M, S } from './store.js';
import { art, badge, esc } from './format.js';
import { API } from './api.js';

  function pt(title: string, sub = '', actions = '') {
    return html`<div class="panel-title"><div><h2>${title}</h2>${sub ? html`<p>${sub}</p>` : ''}</div><div class="panel-actions">${actions || ''}</div></div>`;
  }

  /* ============ 短剧首页（对应 sd-sidebar-short-drama） ============ */
  function renderShortDramaHome() {
    const m = M();
    return html`<div class="page">
      <div class="creator-hero"><div><span class="eyebrow">✦ SHORT DRAMA</span><h1>把故事拍成短剧</h1><p class="muted small">Spatial storytelling, a new paradigm for short drama · 从剧本到分集视频的三段式流水线</p></div>
        <div class="row wrap"><a class="btn btn-primary btn-sm" href="#/playlet/generate">Generate Script with AI</a><a class="btn btn-ghost btn-sm" href="#/playlet/upload">Upload My Script</a></div></div>
      ${pt(t('创作入口'), t('选择起点，所有生成均需先确认报价与输入版本'), html`<a class="btn btn-quiet btn-sm" href="#/playlet">我的短剧项目 →</a>`)}
      <div class="grid-3">
        <a class="entry-card" href="#/playlet/generate"><div class="art">${art('entry-ai-script', 'wide')}</div><div class="scrim"></div><div class="entry-body"><span class="badge badge-accent">01 · 起点</span><h3>Generate Script with AI</h3><p>输入故事设定、主角特质、剧情与结局，生成可审核的剧本大纲。</p></div></a>
        <a class="entry-card" href="#/playlet/upload"><div class="art">${art('entry-upload', 'wide')}</div><div class="scrim"></div><div class="entry-body"><span class="badge">02 · 已有剧本</span><h3>Upload My Script</h3><p>支持 TXT / DOCX / Markdown，最多 100,000 字符，可粘贴导入。</p></div></a>
        <a class="entry-card" href="#/skills/category/Short%20Dramas%20%26%20Comics"><div class="art">${art('entry-skill', 'wide')}</div><div class="scrim"></div><div class="entry-body"><span class="badge">03 · 技能</span><h3>Short Dramas &amp; Comics Skills</h3><p>开场钩子、角色服装、场景设定、剧本拆镜等 6 个专用技能。</p></div></a>
      </div>
      ${pt(t('最近项目'), t('继续三段式流水线'))}
      <div class="grid-3">${m.projects.map((p) => html`<article class="card card-pad"><div class="row"><h3 style="font-size:15px">${esc(p.name)}</h3>${badge(p.status, p.status === '已成片' ? 'success' : 'accent')}</div>
        <p class="muted small" style="margin:6px 0 12px">${p.episodes} Episodes · ${esc(p.ratio)} · ${esc(p.updated)}</p>
        <div class="progress"><i style="width:${p.progress}%"></i></div>
        <div class="row" style="margin-top:12px"><span class="small muted">${p.progress}%</span><a class="btn btn-ghost btn-sm" href="#/playlet/${p.id}/outline">进入三段式 →</a></div></article>`).join('')}</div>
    </div>`;
  }

  /* ============ 短剧项目列表（对应 /playlet/list My Projects / Featured / Manage） ============ */
  function renderPlayletList() {
    const m = M(), s = S();
    const tab = s.playletTab || 'mine';
    const list = tab === 'featured' ? m.projects.filter((p) => p.featured) : m.projects;
    return html`<div class="page">
      ${pt(t('AI Script Creator'), t('Create Your Next Hit Short Drama with AI'), html`<div class="row"><a class="btn btn-primary btn-sm" href="#/playlet/upload">↑ Upload My Script</a><a class="btn btn-ghost btn-sm" href="#/playlet/generate">▤ Generate Script with AI</a></div>`)}
      <div class="tabs-bar"><div class="seg">${[['mine', 'My Projects'], ['featured', 'Featured Projects'], ['manage', 'Manage']].map(([k, label]) => `<button class="seg-item${tab === k ? ' data-active' : ''}" data-action="playlet-tab" data-value="${k}">${label}</button>`).join('')}</div>
        <input class="search" id="playletSearch" placeholder="搜索短剧项目…"></div>
      ${tab === 'manage' ? html`<div class="notice-bar info">管理视图：批量归档、复制项目与权限分配（mock 演示，不改动后端数据）。</div>` : ''}
      <div class="grid-3">${list.map((p) => `<article class="card creator-project-card" data-action="playlet-open" data-value="${p.id}">
        <div class="creator-cover"><div class="art">${art(p.seed, 'wide')}</div><div class="scrim"></div><span style="position:absolute;right:10px;top:10px">${badge(p.status, p.status === '已成片' ? 'success' : 'accent')}</span></div>
        <div class="card-pad"><h3 style="font-size:15px">${esc(p.name)}</h3><p class="muted small" style="margin:6px 0 10px">${p.episodes} Episodes · ${esc(p.updated)}</p>
          <div class="row"><span class="chip">${esc(p.ratio)}</span><span class="chip">${p.progress}%</span><span class="accent small" style="margin-left:auto">进入工作台 →</span></div></div></article>`).join('')}</div>
      <div class="show-foot"><a class="btn btn-ghost btn-sm" href="#/creator">+ 新建项目</a></div>
    </div>`;
  }

  /* ============ Generate Script with AI（对应 sd-generate-script） ============ */
  function renderPlayletGenerate() {
    return html`<div class="page creator-page">
      <div class="row"><a class="back" href="#/playlet">←</a><h1>AI Script Creator</h1><span class="badge badge-accent">Generate Script with AI</span></div>
      <p class="creator-sub">Create Your Next Hit Short Drama with AI</p>
      <div class="creator-box"><div class="creator-tabs">
        <a class="creator-tab" href="#/playlet/upload">↑ Upload My Script</a>
        <a class="creator-tab active" href="#/playlet/generate">▤ Generate Script with AI</a></div>
        <form class="creator-inner" data-action="composer-submit">
          <div class="creator-drop"><div class="row" style="margin-bottom:10px"><span class="small muted">Script prompt</span><span class="creator-count num">0 / 100000</span></div>
            <textarea name="idea" rows="8" placeholder="Enter your story ideas here. You can include story setting, protagonist traits, plot, ending, etc..."></textarea></div>
          <div class="creator-footer"><div class="row wrap"><span class="creator-pill">✧ Style Library ▾</span><span class="creator-pill">▯ 9:16 ▾</span><span class="creator-pill num">05 Episodes ▾</span><span class="creator-pill">✦ 待审草稿</span></div>
            <button class="btn btn-primary btn-sm" type="submit">Start Creating</button></div>
        </form></div>
      <div class="notice-bar" style="margin-top:16px">生成脚本只写入待审草稿；采用成为当前稿件前不继承已采用素材，并发采用以双修订基线校验（409 冲突提示）。</div>
      <div class="row" style="margin-top:16px"><a class="btn btn-ghost btn-sm" href="#/playlet/${M().activeProject.id}/outline">查看示例三段式工作台 →</a></div>
    </div>`;
  }

  /* ============ Upload / Paste Script（对应 sd-entry-card） ============ */
  function renderPlayletUpload() {
    const s = S();
    return html`<div class="page creator-page">
      <div class="row"><a class="back" href="#/playlet">←</a><h1>AI Script Creator</h1><span class="badge badge-accent">Upload My Script</span></div>
      <p class="creator-sub">Create Your Next Hit Short Drama with AI</p>
      <div class="creator-box"><div class="creator-tabs">
        <a class="creator-tab active" href="#/playlet/upload">↑ Upload My Script</a>
        <a class="creator-tab" href="#/playlet/generate">▤ Generate Script with AI</a></div>
        <form class="creator-inner" data-action="composer-submit">
          <div class="creator-drop"><div class="row" style="justify-content:center;margin-bottom:14px"><label class="creator-pill${s.pasteMode ? '' : ' active'}">↑ Upload My Script<input type="file" accept=".txt,.md,.markdown,.docx" data-action="upload-script" hidden></label>
            <button type="button" class="creator-pill${s.pasteMode ? ' active' : ''}" data-action="paste-mode" data-value="paste">Paste Script</button></div>
            ${s.pasteMode ? html`<textarea name="script" rows="8" placeholder="Paste your script here. Supports TXT/DOCX/Markdown formats; up to 100,000 characters">${esc(s.uploadedScript || '')}</textarea><div class="creator-count num">0 / 100000</div>`
              : html`<div class="drop-hint"><p>Supports TXT/DOCX/Markdown formats; script length up to 100,000 characters.</p><p class="muted small">Drag and drop here to upload</p><button type="button" class="btn btn-ghost btn-sm" data-action="paste-mode" data-value="paste">改用粘贴输入</button></div>`}</div>
          <div class="creator-footer"><div class="row wrap"><span class="creator-pill">✧ Style Library ▾</span><span class="creator-pill">▯ 9:16 ▾</span><span class="creator-pill num">05 Episodes ▾</span></div>
            <button class="btn btn-primary btn-sm" type="submit">Start Creating</button></div></form></div>
      <div class="notice-bar" style="margin-top:16px">原文证据可追溯；改编前冻结章节快照，上游变更只标记 needsUpdate，不自动覆盖已采用剧本。</div>
    </div>`;
  }

  /* ============ 三段式短剧工作台（对应 sd-project-detail / asset-library / episode-videos） ============ */
  const sdSteps = [
    ['outline', '1. Script Outline', '剧本大纲与分集'],
    ['assets', '2. Asset Library', '角色 / 场景 / 道具'],
    ['videos', '3. Episode Videos', '分集视频与采用'],
  ];

  function renderPlayletStep(id: string, step: string) {
    const m = M(), a = m.activeProject;
    const order = sdSteps.findIndex((x) => x[0] === step);
    const current = sdSteps[order] || sdSteps[0];
    const nav = html`<div class="sd-pipeline">${sdSteps.map(([k, en], i) =>
      `<a class="sd-pipe${current[0] === k ? ' active' : ''}${i < order ? ' done' : ''}" href="#/playlet/${id}/${k}">${i < order ? '✓' : ''} ${en}</a>${i < 2 ? html`<span class="pipeline-arrow" aria-hidden="true">›</span>` : ''}`).join('')}</div>`;
    const head = html`<div class="sd-head"><div class="row"><a class="back" href="#/playlet">←</a><div><h1>${esc(a.name)}</h1>
      <p class="muted small">Video Style: ${esc(a.style)} &nbsp;·&nbsp; Aspect Ratio: ${esc(a.ratio)}</p></div></div>
      <div class="row wrap"><a class="btn btn-ghost btn-sm" href="#/playlet/${id}/publish">Publish Short Drama</a><a class="btn btn-ghost btn-sm" href="#/studio/outline">完整制作台 →</a></div></div>`;

    let body = '';
    if (current[0] === 'outline') {
      body = html`<div class="sd-narrow">
        <div class="sd-fields"><label>Synopsis</label><p>${esc(a.synopsis)}</p>
          <label>Episodes</label><p>${m.episodes.length}</p><label>Story Type</label><p>${esc(a.storyType)}</p>
          <label>Target Audience</label><p>${esc(a.audience)}</p><label>Synopsis Outline</label><p>${esc(a.outline)}</p></div>
        <div class="sd-script-card"><div class="row"><span class="small muted">Script Content</span><span class="spacer"></span><button class="icon-btn-sm" data-action="conflict-modal" title="演示 409 冲突">···</button></div>
          ${m.episodes.map((e, i) => `<div class="sd-episode-block"${i ? ' hidden' : ''}><div class="row"><b>▾ Episode ${e.number} ${esc(e.title)}</b>${badge(e.status, e.adopted ? 'success' : 'warn')}<span class="spacer"></span><span class="small muted">${e.characters} Characters | ${e.scenes} Scene</span></div>
            ${m.scriptScenes.map((sc) => html`<div class="sd-scene"><p>${esc(sc.text)}</p></div>`).join('')}</div>`).join('')}</div>
        <div class="sd-float-bar"><span class="dot-accent"></span><span class="small">Script organized. Assets are ready to be generated.</span><span class="spacer"></span>
          <button class="btn btn-quiet btn-sm" data-action="conflict-modal">409 冲突</button><a class="btn btn-white btn-sm" href="#/playlet/${id}/assets">Next</a></div>
      </div>`;
    } else if (current[0] === 'assets') {
      const cats: Array<[string, string, string]> = [['Characters List', 'character', 'Background Props'], ['Scenes List', 'location', 'Scene Consistency'], ['Props List', 'prop', 'Props Continuity']];
      const sdCat = S().sdAssetCat || 'character';
      const catLabel = cats.find(([, k]) => k === sdCat)?.[0] || 'Characters List';
      const kindNames: Record<string, string> = { character: 'Character', location: 'Scene', prop: 'Prop' };
      const list = m.entities.filter((e) => e.kind === sdCat);
      body = html`<div class="sd-assets-page">
        <div class="sd-assets-bar"><div class="sd-asset-cats">${cats.map(([label, kind, tip]) => `<button class="sd-asset-cat${sdCat === kind ? ' active' : ''}" data-action="sd-asset-cat" data-value="${kind}"><span class="sd-asset-tip">${tip}</span>${label}</button>`).join('')}</div>
          <div class="row"><button class="btn btn-quiet btn-sm" data-action="sync-assets">↻ Sync Assets</button><span class="small muted">Auto Sync</span><button class="switch${S().autoSync ? ' on' : ''}" data-action="toggle-sync" aria-label="Auto Sync"><i></i></button></div></div>
        <div class="sd-add-bar"><div><b>Add New ${kindNames[sdCat] || 'Item'}</b><p class="small muted">Create a Blank ${kindNames[sdCat] || 'Item'} or Add from Library.</p></div>
          <button class="btn btn-white btn-sm" data-action="add-entity">+ Add</button></div>
        <div class="sd-char-grid">${list.map((e, i) => `<article class="sd-char-card" data-action="asset-detail" data-value="${e.id}">
          <div class="sd-char-head"><span class="sd-char-avatar"><div class="art">${art('asset-' + (i + 1), 'portrait')}</div></span><div class="grow"><h3>${esc(e.name)}</h3><span class="small muted">Variant Added <b class="num">${e.adopted}/${e.variants}</b></span></div>
            <button class="icon-btn-sm" data-action="asset-detail" data-value="${e.id}" title="查看版本与引用">···</button></div>
          <div class="sd-char-foot"><button class="btn btn-primary btn-sm" data-action="quote-modal" data-count="1" data-scope="${esc(e.name)} · 生成角色变体">✦ Generate</button>
            <div class="sd-char-variants">${e.variantsList.map((v, k) => html`<div class="sd-char-var"><div class="art">${art('asset-' + (i + 1 + k), 'portrait')}</div><span>${esc(v)}</span></div>`).join('')}</div><span class="sd-char-plus">+</span></div>
        </article>`).join('')}
        ${list.length ? '' : html`<div class="empty-state"><p>当前项目暂无「${esc(catLabel)}」类资产，可点上方 + Add 创建</p></div>`}</div>
        <div class="sd-float-bar"><span class="dot-accent"></span><span class="small">The assets on this page will be used throughout ...</span><span class="spacer"></span>
          <button class="btn btn-quiet btn-sm" data-action="quote-modal" data-count="${list.length}">Generate All Character Images</button><a class="btn btn-white btn-sm" href="#/playlet/${id}/videos">Next</a></div>
      </div>`;
    } else {
      body = html`<div class="sd-episodes-page">
        <div class="row"><h2 style="font-size:15px">${m.episodes.length} Episodes</h2><span class="spacer"></span>
          <button class="btn btn-quiet btn-sm" data-action="episode-new">+ New Episode</button><button class="btn btn-white btn-sm" data-action="quote-modal" data-count="5">Bulk Select</button></div>
        <div class="sd-episode-grid">${m.episodes.map((e, i) => html`<article class="sd-episode-wide"><span class="sd-ep-num num">${e.number}</span>
          <div class="sd-ep-thumb"><div class="art">${art('asset-' + (i + 1), 'wide')}</div><div class="scrim"></div><span class="sd-ep-play">▣</span></div>
          <div class="sd-ep-body"><h3>${esc(e.title)}</h3><p class="small muted">${e.characters} Characters | ${e.scenes} Scene</p>
            <button class="btn btn-white btn-sm" data-action="quote-modal" data-count="4" data-scope="第 ${e.number} 集 · 分镜脚本">Generate Storyboard Script</button></div>
          <button class="icon-btn-sm sd-ep-more" data-action="take-modal" data-value="0:image" title="比较多 Take">···</button></article>`).join('')}</div>
      </div>`;
    }
    return html`<div class="page sd-page">${nav}${head}${body}</div>`;
  }

  /* ============ Publish Short Drama 表单（对应 sd-publish-form） ============ */
  function renderPublish() {
    const m = M();
    const firstEpisode = (m.episodes[0] && m.episodes[0].title) || '';
    return html`<div class="page">
      ${pt(t('My Work · Publish Short Drama'), t('Publish your work, and outstanding creations will receive exclusive exposure on the homepage.'), html`<a class="btn btn-ghost btn-sm" href="#/my-work">返回 My Work</a>`)}
      <div class="publish-layout"><div class="card card-pad"><form class="fields" data-action="publish-submit">
        <label>Select Works *<select name="episode"><option>${esc(firstEpisode || '第 1 集')}</option>${m.episodes.slice(1).map((e) => html`<option>${esc(e.title)}</option>`).join('')}</select></label>
        <p class="muted small">Supports resolutions of 720p and higher only</p>
        <label>Artwork: Cover<input type="file" accept="image/*"></label>
        <p class="muted small">The first frame image is used by default; upload is supported</p>
        <label>Title of the work * <span class="muted">0/30</span><input name="workTitle" value="${esc(m.activeProject.name)}" maxlength="30" required></label>
        <label>Synopsis * <span class="muted">0/500</span><textarea name="synopsis" rows="4" maxlength="500" required>${esc(m.activeProject.synopsis || m.activeProject.name)}</textarea></label>
        <label>Script Description<textarea name="scriptDescription" rows="2">${esc(m.activeProject.outline || '')}</textarea></label>
        <div class="row"><button class="btn btn-primary btn-sm" type="submit">Publish Short Drama</button><a class="btn btn-ghost btn-sm" href="#/my-work">返回 My Work</a></div>
      </form></div>
      <aside class="publish-preview"><span class="small muted">封面预览</span><div class="publish-cover"><div class="art">${art('publish-cover', 'portrait')}</div><div class="scrim"></div><div class="publish-cover-text"><b>${esc(m.activeProject.name)}</b><span>720 × 1280 · 第 1 集</span></div></div>
        <div class="notice-bar info" style="margin-top:14px">投稿展示与母版渠道发行互不干扰；${API.enabled ? '提交后写入数据库 story_showcase_submissions，记录可在 My Work 查看。' : '投稿记录可在 My Work 查看审核状态。'}</div></aside></div>
    </div>`;
  }

  /* ============ My Work 作品与投稿管理 ============ */
  function renderMyWork() {
    const m = M();
    return html`<div class="page">${pt(t('My Work'), t('已发布作品、待审投稿与成片母版'), html`<a class="btn btn-primary btn-sm" href="#/playlet/publish">Publish Short Drama</a>`)}
      <div class="grid-3">${m.exports.map((x, i) => html`<article class="card card-pad"><div class="row"><h3 style="font-size:15px">第 ${x.episode} 集 · ${esc(x.title)}</h3>${badge(i === 0 ? '已发布' : '审核中', i === 0 ? 'success' : 'warn')}</div>
        <p class="muted small" style="margin:8px 0 12px">${x.width} × ${x.height} · ${esc(x.version)} · ${esc(x.time)}</p>
        <div class="row"><span class="chip">720p+</span><button class="btn btn-ghost btn-sm" style="margin-left:auto" data-action="copy-text" data-value="${esc(location.origin + location.pathname + '#/show')}">分享</button></div></article>`).join('')}</div>
      ${pt(t('成片母版'), t('按固定输入版本导出，交付前自动执行检查'))}
      <div class="list">${m.exports.map((x) => html`<div class="list-item"><span class="rev num">EP${x.episode}</span><div class="grow"><div class="t">${esc(x.title)} · ${x.width}×${x.height} MP4</div><div class="d">${esc(x.version)} · ${esc(x.time)}</div></div>${badge('母版就绪', 'success')}<button class="btn btn-quiet btn-sm" data-action="export-final">交付检查</button></div>`).join('')}</div></div>`;
  }

  /* ============ Short Dramas & Comics 技能分类（对应 sd-skill-category） ============ */
  function renderSkillCategory() {
    const m = M(), list = m.skills.filter((x) => x.category === 'Short Dramas & Comics');
    return html`<div class="page">${pt(t('Short Dramas & Comics'), t('短剧与漫剧专用技能：从开场钩子、角色服装到剧本拆镜'), html`<a class="btn btn-ghost btn-sm" href="#/skills">全部技能 →</a>`)}
      <div class="grid-3">${list.map((x) => `<article class="skill-card" data-action="skill-page" data-value="${x.id}" style="cursor:pointer"><div class="skill-cover"><div class="art">${art(x.id, 'wide')}</div><div class="scrim"></div><span class="badge badge-accent" style="position:absolute;right:12px;top:12px">${esc(x.tag)}</span></div>
        <div class="skill-body"><h3>${esc(x.name)}</h3><p>${esc(x.desc)}</p><div class="row"><span class="version-chip">${esc(x.category)}</span>${x.featured ? badge('精选', 'accent') : ''}</div></div></article>`).join('')}</div></div>`;
  }

  export const PAGES_PLAYLET = {
    renderShortDramaHome, renderPlayletList, renderPlayletGenerate, renderPlayletUpload,
    renderPlayletStep, renderPublish, renderMyWork, renderSkillCategory,
  };
