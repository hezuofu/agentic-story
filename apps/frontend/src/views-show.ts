import { html, t } from './i18n.js';
/* Pavo.Show 发现、灵感、创作模式与移动端界面（mock 驱动） */
import { M, S } from './store.js';
import { art, badge, esc } from './format.js';
import { API } from './api.js';
import type { ShowWork } from './types.js';

  function pt(title: string, sub = '', actions = '') {
    return html`<div class="panel-title"><div><h2>${title}</h2>${sub ? html`<p>${sub}</p>` : ''}</div><div class="panel-actions">${actions || ''}</div></div>`;
  }
  function masonry(works: ShowWork[]) {
    return html`<div class="show-masonry">${works.map((w) => `<article class="show-card${w.span ? ' span-2' : ''}" data-action="show-detail" data-value="${w.id}"><div class="show-cover" style="height:${w.h}px"><div class="art">${art(w.seed, 'wide')}</div><div class="scrim"></div><span class="show-tag">${esc(w.tab)}</span></div><div class="show-title">${esc(w.title)}</div></article>`).join('')}</div>`;
  }

  /* ============ Inspiration 灵感视图（对应 nav-inspiration / show-discovery） ============ */
  function renderInspiration() {
    const m = M(), s = S();
    const hot = ['Explore', 'Fun Clips', 'Creative Images', 'Sci-Fi FX', 'Pets', 'Magic', 'Dance', 'Ad Creatives'];
    const cat = s.inspirationCat || 'Explore';
    const works = cat === 'Explore' ? m.showWorks.slice(0, 12) : m.showWorks.filter((_, i) => (i + cat.length) % 3 !== 0).slice(0, 9);
    const featured = m.skills.find((x) => x.featured) || m.skills[0];
    return html`<div class="show-page">
      <div class="show-hero"><div class="show-hero-copy"><span class="eyebrow">✦ INSPIRATION</span><h1>从灵感出发，直接开拍</h1><p>浏览社区高赞作品、热点创意与可复用技能，一键把参考变成自己的待审草稿。</p>
        <div class="row wrap"><a class="btn btn-primary btn-sm" href="#/home">返回创作首页</a><a class="btn btn-ghost btn-sm" href="#/skills/${featured.id}">查看今日推荐技能</a></div></div>
        <div class="show-hero-art"><div class="art">${art('inspiration-hero', 'wide')}</div><div class="scrim"></div><span class="badge badge-accent">Featured Skill · ${esc(featured.tag)}</span></div></div>
      <div class="show-toolbar"><div class="show-tabs">${['Discovery', 'Hot'].map((t) => `<button class="show-tab${s.inspirationSort === t ? ' data-active' : ''}" data-action="inspiration-sort" data-value="${t}">${t}</button>`).join('')}</div>
        <div class="show-chips">${hot.map((c) => `<button class="filter-chip${cat === c ? ' active' : ''}" data-action="inspiration-cat" data-value="${esc(c)}">${esc(c)}</button>`).join('')}</div>
        <button class="icon-btn" disabled title="灵感搜索随批次 D 检索能力开放" aria-label="搜索灵感">⌕</button></div>
      ${masonry(works)}
    </div>`;
  }

  /* ============ Pavo.Show 四栏：Discovery / Canvas / Short Drama / Marketing ============ */
  const showTabs = [
    ['discovery', 'Discovery', '发现社区精彩作品与热门模板'],
    ['canvas', 'Canvas', '无限画布上的实验影像与概念短片'],
    ['short-drama', 'Short Drama', '竖屏短剧与漫剧分集作品展示'],
    ['marketing', 'Creative Marketing', '品牌广告、创意营销与高能转场'],
  ];

  function renderShow(sub: string) {
    const m = M(), s = S();
    const current = showTabs.find((x) => x[0] === (sub || 'discovery')) || showTabs[0];
    const tabName = { discovery: 'Discovery', canvas: 'Canvas', 'short-drama': 'Short Drama', marketing: 'Marketing' }[current[0]];
    const works = current[0] === 'discovery' ? m.showWorks : m.showWorks.filter((w) => w.tab === tabName);
    const media = s.showMedia || 'All';
    const filtered = media === 'All' ? works : works.filter((_, i) => (media === 'Images' ? i % 2 === 0 : i % 2 === 1));
    const hotCats = ['Hot', 'Explore', 'Fun Clips', 'Creative Images', 'Sci-Fi FX', 'Pets', 'Magic', 'Dance', 'Ad Creatives'];
    return html`<div class="show-page">
      <div class="show-nav"><div class="show-tabs">${showTabs.map(([k, label]) => `<a class="show-tab${current[0] === k ? ' data-active' : ''}" href="#/show/${k}">${esc(label)}</a>`).join('')}</div>
        <div class="row"><button class="icon-btn" disabled title="作品搜索随批次 D 检索能力开放" aria-label="搜索作品">⌕</button><button class="btn btn-ghost btn-sm" data-action="publish-modal">投稿作品</button></div></div>
      <div class="show-subhead"><div><h1>${esc(current[1])}</h1><p class="muted small">${esc(current[2])} · 展示 ${filtered.length} 个作品</p></div>
        <div class="row wrap"><div class="seg">${['All', 'Images', 'Videos'].map((t) => `<button class="seg-item${media === t ? ' data-active' : ''}" data-action="show-media" data-value="${t}">${t}</button>`).join('')}</div></div></div>
      ${current[0] === 'discovery' ? html`<div class="show-chips">${hotCats.map((c) => `<button class="filter-chip${(s.showHotCat || 'Hot') === c ? ' active' : ''}" data-action="show-hot-cat" data-value="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
      ${masonry(filtered)}
      <div class="show-foot"><span class="muted small">1 · 2 · 3 · …</span><button class="btn btn-quiet btn-sm" disabled title="分页加载随社区作品库扩容开放">加载更多</button></div>
    </div>`;
  }

  /* ============ Freedom creation 自由创作（对应 mode-freeform / nav-canvas /chat） ============ */
  function renderFreeform() {
    const s = S();
    const chats = [
      { role: 'user', text: '把「修仙界投诉客服中心」第 1 集开场做成 3 秒钩子，冷白屏幕反光，紧张静默。' },
      { role: 'ai', text: '已拆解为 3 个待审核节点：① 开场画面提示词 ② 角色输入版本（林歌 v1 / 工位 v1）③ 报价 4 次 × 16 积分。确认后再创建生成任务。' },
    ];
    return html`<div class="page freeform-page">
      ${pt(t('Freedom creation'), t('Just give instructions or upload references, Pavo will handle everything for you'), html`<span class="chip">✦ Agent</span><a class="btn btn-ghost btn-sm" href="#/canvas/project/p-canvas-1">打开画布项目</a>`)}
      <div class="freeform-layout">
        <aside class="freeform-side"><div class="side-group"><div class="side-label">RECENT CHATS</div>
          ${['修仙界开场钩子', '长安夜巡录 · 分镜调整', '书库章节快照', '3D 机位预演'].map((x, i) => `<button class="side-item${i === 0 ? ' active' : ''}" disabled title="历史会话将随 Agent 会话记录开放">${esc(x)}</button>`).join('')}</div>
          <div class="side-group"><div class="side-label">NEW CHAT</div><p class="muted small">Each Skill starts a new chat</p>
            <button class="btn btn-quiet btn-sm" style="width:100%;margin-top:8px" disabled title="多会话管理随批次 D 开放">+ 新建对话</button></div></aside>
        <section class="freeform-main"><div class="chat-stream">
          ${chats.map((c) => `<div class="turn ${c.role}"><span class="turn-av">${c.role === 'user' ? '墨' : '✦'}</span><div class="turn-body">${esc(c.text)}</div></div>`).join('')}
          <div class="turn ai"><span class="turn-av">✦</span><div class="turn-body"><div class="notice-bar info">当前为纯前端 mock 对话：确认生成前不会创建任务、不扣积分。</div>
            <div class="row wrap" style="margin-top:12px"><button class="btn btn-primary btn-sm" data-action="quote-modal" data-count="4" data-scope="自由创作 · 第 1 集开场 1–4">确认报价并生成</button><button class="btn btn-ghost btn-sm" disabled title="待审草稿聚合随批次 D 开放">加入待审草稿</button><button class="btn btn-quiet btn-sm" disabled title="画布节点转换随画布 Agent 开放">转为画布节点</button></div></div></div>
        </div>
        <form class="free-composer" data-action="assistant"><textarea name="prompt" rows="3" placeholder="Start creating, or use “@” and “/” to reference assets, skills and versions"></textarea>
          <div class="free-composer-bar"><div class="row"><span class="pill-sm">@ 引用资产</span><span class="pill-sm">/ 调用技能</span><span class="pill-sm">${s.homeMode === '3d' ? '3D previs workspace' : 'Freedom creation'} ▾</span><span class="pill-sm">DeepSeek V4.1 Flash ▾</span><span class="pill-sm num">16:9 ▾</span><label class="pill-sm">Auto <input type="checkbox"${s.autoSync ? ' checked' : ''} data-action="toggle-sync"></label></div>
            <button class="btn btn-primary btn-sm" type="submit">Send</button></div></form></section>
      </div>
    </div>`;
  }

  /* ============ 3D previs workspace 专页（对应 mode-3d-previs） ============ */
  function render3dPrevis() {
    const videoProfiles = (API.mediaModels?.profiles || []).filter((p) => p.modality === 'video' && p.status === 'enabled');
    const modelField = html`<select aria-label="预演模型" style="width:100%;font-weight:600">
        ${videoProfiles.length
          ? html`<option value="">默认（项目设置 / 注册表）</option>
              ${videoProfiles.map((p) => html`<option value="${esc(p.id)}">${esc(p.display_name)}</option>`).join('')}`
          : html`<option value="">暂无视频模型（提示词页可登记）</option>`}
      </select>`;
    return html`<div class="page">
      ${pt(t('3D previs workspace'), t('Describe the scene, character actions, and camera moves. AI will generate a 3D animation previs.'), html`<button class="btn btn-primary btn-sm" data-action="quote-modal" data-count="2" data-scope="3D 预演 · 机位 A 走位" data-kind="video">生成预演</button>`)}
      <div class="previs-layout">
        <div class="previs-stage"><div class="art">${art('3d-previs-stage', 'wide')}</div><div class="scrim"></div>
          <div class="previs-hud"><span class="badge badge-accent">实时 3D 预演</span><span class="chip">机位 A · 35mm</span><span class="chip">俯角 8°</span><span class="chip">角色 3 · 道具 2</span></div>
          <div class="previs-axis"><span>X 轴</span><span>Y 轴</span><span>Z 轴</span><button class="btn btn-quiet btn-sm" disabled title="F08 预演引擎接入后开放">↺ 重置视角</button></div></div>
        <aside class="previs-side"><div class="field-block"><label>场景描述</label><textarea rows="4" placeholder="Describe the scene, character actions, and camera moves.">天庭客服中心底层工位，林歌盯着红色「违约 300 年」屏幕，敖光推来盖章文件，缓慢推镜至玉简特写。</textarea></div>
          <div class="field-block"><label>模型</label>${modelField}</div>
          <div class="row wrap"><label class="pill-sm num">1017 ▾</label><label class="pill-sm num">16:9 ▾</label><label class="pill-sm">Auto ▾</label></div>
          <div class="field-block"><label>机位与走位</label><div class="list">${['机位 A · 过肩近景', '机位 B · 双人中景', '机位 C · 叫号屏全景'].map((x, i) => html`<div class="list-item"><div class="grow"><div class="t">${esc(x)}</div><div class="d">${i === 0 ? '当前机位' : '待预演'}</div></div><span class="chip">${i + 1}</span></div>`).join('')}</div></div>
          <button class="btn btn-primary btn-sm" style="width:100%" disabled title="F08 预演引擎接入后开放">导出参考帧（F08 开发中）</button>
          <a class="btn btn-ghost btn-sm" style="width:100%;margin-top:8px" href="#/3dbox">进入 3D-BOX 舞台 →</a></aside>
      </div>
    </div>`;
  }

  /* ============ Discovery · Explore New Creative Tools（对应 entry-infinite-canvas） ============ */
  function renderDiscoveryTools() {
    const tools = [
      ['01', 'E-commerce Visual Director', 'Oversee the full e-commerce visual chain, control visual style', 'visual-director'],
      ['02', '3D Preview Stage', 'Intelligently build scenes, precisely arrange shots', 'preview-stage'],
      ['03', 'Ghibli-style Animation', 'Turn stories into heartwarming animated films', 'ghibli'],
      ['04', 'Brand Identity Design', 'Build brand visual identity system, shape brand image', 'brand-id'],
      ['05', 'Jewelry E-commerce Content Kit', 'One-stop jewelry e-commerce content production solution', 'jewelry'],
      ['06', 'Video Editing', 'One-stop video creative orchestration', 'video-edit'],
    ];
    const m = M();
    return html`<div class="discovery-tools-page">
      <div class="discovery-head"><h1>Discovery<span>Explore New Creative Tools</span></h1><p class="muted small">Unlock more creative features to create faster and easier</p></div>
      <div class="tools-rail">${tools.map(([no, name, desc, seed], i) => `<article class="tool-slide tool-slide-${i + 1}" data-action="tool-open" data-value="${esc(name)}">
        <div class="art">${art(seed, 'wide')}</div><div class="scrim"></div><span class="tool-slide-no num">${no}</span>
        <div class="tool-slide-body"><h3>${esc(name)}</h3><p>${esc(desc)}</p><span class="tool-slide-go">→</span></div></article>`).join('')}</div>
      <div class="discovery-skill-strip">${['Path-Guided FPV F...', 'AI Comic Drama O...', 'Casting Director & ...', 'Builds or refreshes ...', 'Wes Anderson Sty...'].map((s, i) => `<a class="discovery-skill-chip" href="#/skills/${m.skills[i % m.skills.length].id}"><span class="discovery-skill-thumb">${art('skill-' + String(i + 1).padStart(2, '0'), 'wide')}</span>${esc(s)}</a>`).join('')}
        <a class="discovery-skill-chip more" href="#/skills">More Skills →</a></div>
      <div class="discovery-projects"><h2>My Projects</h2><div class="discovery-proj-grid">
        <a class="discovery-proj-card start" href="#/playlet/generate"><span class="discovery-plus">+</span><b>Start Creating</b></a>
        <a class="discovery-proj-card" href="#/playlet/p-xianxia/outline"><div class="art">${art('xianxia-main', 'wide')}</div><div class="scrim"></div><span class="discovery-proj-name">${esc(m.activeProject.name)}</span><span class="discovery-proj-time">2026-12-19 16:36</span></a>
      </div></div>
      <div class="skills-composer"><span class="skill-plus">+</span><span>Upload reference materials and enter text to freely combine images, text, videos, and more for dynamic creations.</span><span class="pill-sm">Skill</span><button class="btn btn-primary btn-sm" data-action="skill-review-submit" data-value="Discovery 创作工具组合">Send</button></div>
    </div>`;
  }

  /* ============ Mobile App 下载页（对应 nav-mobile） ============ */
  function renderMobile() {
    return html`<div class="page">${pt(t('Pavo App'), t('Download the Pavo App and start creating next-generation AI videos and images today'))}
      <div class="mobile-layout"><div class="mobile-copy"><h3>随时随地审片与采用</h3><p class="muted small">在手机上查看生成任务、比较多 Take 候选、确认采用与交付状态；采用操作与桌面共享同一修订基线。</p>
        <div class="check-list" style="margin:16px 0">${['任务进度实时同步与推送', '多 Take 候选对比与单版本采用', '报价确认后才创建任务并扣积分', '只读基线提示，冲突不覆盖'].map((x) => html`<div class="check-row"><span class="check">✓</span><span>${esc(x)}</span></div>`).join('')}</div>
        <div class="row wrap"><button class="btn btn-primary btn-sm" disabled title="应用商店上架后开放">App Store</button><button class="btn btn-ghost btn-sm" disabled title="应用商店上架后开放">Google Play</button></div>
        <div class="notice-bar" style="margin-top:18px">纯前端 mock 演示，不提供真实二维码与安装包。</div></div>
        <div class="phone-frame"><div class="phone-notch"></div><div class="phone-screen"><div class="art">${art('mobile-app', 'portrait')}</div><div class="scrim"></div><div class="phone-ui"><span class="badge badge-accent">Pavo App</span><h4>审核 · 采用 · 导出</h4><p class="small">第 1 集 · 4 个镜头待审</p><button class="btn btn-primary btn-sm" disabled title="随移动端 App 上架开放">开始审片</button></div></div></div></div></div>`;
  }

  export const PAGES_SHOW = { renderInspiration, renderShow, renderFreeform, render3dPrevis, renderDiscoveryTools, renderMobile };
