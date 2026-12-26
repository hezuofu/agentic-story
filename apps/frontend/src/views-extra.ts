import { html, languagePicker, t } from './i18n.js';
/* 次级页面与全局弹窗的渲染函数，由 app.js 调度 */
import { M, S } from './store.js';
import { esc, badge, art, credits } from './format.js';
import { API } from './api.js';

  function panelTitle(title: string, sub = '', actions = '') {
    return html`<div class="panel-title"><div><h2>${title}</h2>${sub ? html`<p>${sub}</p>` : ''}</div><div class="panel-actions">${actions || ''}</div></div>`;
  }

  const helpers = { esc, badge, art, credits };

  /* ============ 模板与技能（LIVE 下来自 /api/catalog 数据库记录） ============ */
  function renderSkills() {
    const m = M(), s = S(), u = helpers;
    const live = s.live || {}, catalog = live.catalog;
    const cats = m.skillCategories;
    const scope = s.skillScope || 'Featured Skills';
    const myNames = new Set((live.reviews || []).map((r: any) => String(r.name || '')));
    const list = m.skills.filter((x) => {
      if (s.skillCategory !== 'All' && x.category !== s.skillCategory) return false;
      if (scope === 'Favorite') return Boolean(x.favorite);
      if (scope === 'My') return myNames.has(x.name);
      return true;
    });
    return html`<div class="skills-page">
      <div class="skills-top">
        <div class="seg skills-scope">${['Featured Skills', 'Favorite', 'My'].map((t) => `<button class="seg-item" data-action="skill-scope" data-value="${t}"${scope === t ? ' data-active' : ''}>${t}</button>`).join('')}</div>
        <div class="row"><a class="btn btn-ghost btn-sm" href="#/skills/new">+ New Skill</a></div>
      </div>
      <div class="skills-cats">${cats.map((c) => `<button class="skills-cat" data-action="skill-cat" data-value="${u.esc(c)}"${s.skillCategory === c ? ' data-active' : ''}>${u.esc(c)}</button>`).join('')}
        <input class="search" id="skillSearch" data-action="skill-search" placeholder="搜索技能…"></div>
      <div class="grid-4 skills-grid">${list.map((x) => `<article class="skill-card" data-action="skill-detail" data-value="${x.id}" data-search="${u.esc((x.name + ' ' + x.desc + ' ' + x.tag).toLowerCase())}">
        <div class="skill-cover"><div class="art">${art(x.id, 'wide')}</div><div class="scrim"></div><button class="skill-star" data-action="skill-favorite" data-value="${u.esc(x.id)}" aria-label="收藏技能">${x.favorite ? '★' : '☆'}</button></div>
        <div class="skill-body"><div class="row"><h3>${u.esc(x.name)}</h3><button class="skill-star-sm" data-action="skill-favorite" data-value="${u.esc(x.id)}" aria-label="收藏技能">${x.favorite ? '★' : '☆'}</button></div>
          <p class="skill-intro">Introduction ${u.esc(x.desc)}</p></div></article>`).join('')}</div>
      ${list.length ? '' : html`<div class="empty-state"><p>当前筛选条件下暂无技能记录</p></div>`}
      ${(catalog?.skillReviews || []).filter((r: any) => r.state === 'pending').map((r: any) => html`<div class="list-item"><div class="grow"><b>${u.esc(r.name)}</b><div class="d">${t('待审核')}</div></div>
        <button class="btn btn-ghost btn-sm" data-action="catalog-skill-decision" data-value="${u.esc(r.id)}" data-decision="rejected">${t('驳回')}</button>
        <button class="btn btn-primary btn-sm" data-action="catalog-skill-decision" data-value="${u.esc(r.id)}" data-decision="approved">${t('通过')}</button></div>`).join('')}
      <div class="skills-composer"><span class="skill-plus">+</span><span>Upload reference materials and enter text to freely combine images, text, videos, and more for dynamic creations.</span>
        <span class="pill-sm">Skill</span><button class="btn btn-primary btn-sm" data-action="skill-review-submit" data-value="自定义创意技能">Send</button></div>
      ${catalog ? html`<p class="muted small" style="margin:10px 0 0">技能目录：${list.length} / ${m.skills.length} 项 · 来自数据库 story_skills · 收藏与提交审核写入服务端</p>` : ''}
    </div>`;
  }

  /* ============ 全局资产库 ============ */
  function renderAssets() {
    const m = M(), s = S(), u = helpers;
    const tabs = [['all', '全部'], ...Object.entries(m.entityKinds)];
    const cat = s.globalAssetCategory;
    return html`<div class="page"><div style="margin-top:24px">${panelTitle(t('资产库'), t('跨项目复用人物、场景、道具与造型，版本与引用关系一目了然'), html`<button class="btn btn-primary btn-sm" data-action="add-entity">+ 新增资产</button>`)}</div>
      <div class="tabs-bar">${tabs.map(([k, label]) => `<button class="count-tab" data-action="global-asset-cat" data-value="${k}"${cat === k ? ' data-active' : ''}>${label}<span class="count-chip num">${k === 'all' ? m.entities.length : m.entities.filter((e) => e.kind === k).length}</span></button>`).join('')}</div>
      <div class="grid-4">${m.entities.filter((e) => cat === 'all' || e.kind === cat).map((e) => `<article class="asset-card" data-action="asset-detail" data-value="${e.id}" style="cursor:pointer"><div class="asset-cover"><div class="art">${art(e.name + e.id, 'portrait')}</div><div class="scrim"></div><div class="ver">${badge(e.adopted ? `v${e.adopted} · 已采用` : '待采用', e.adopted ? 'accent' : 'warn')}</div><div class="name">${u.esc(e.name)}</div></div>
        <div class="asset-body"><p>${u.esc(e.desc)}</p><div class="row"><span class="variant-chip">Variant Added <b class="num">${e.adopted}/${e.variants}</b></span><span style="margin-left:auto">${e.affectedShots} 处引用</span></div>
        <div class="asset-thumbs">${e.variantsList.map((v, i) => `<span${i < e.adopted ? ' data-current' : ''}>${u.esc(v)}</span>`).join('')}</div>
        <div class="row"><span class="version-chip">${u.esc(m.entityKinds[e.kind])}</span><span style="margin-left:auto">${u.esc(e.usedBy)}</span></div></div></article>`).join('')}</div></div>`;
  }

  /* ============ 书库 ============ */
  function renderBooks() {
    const m = M(), u = helpers, live = S().live || {}, on = Boolean(API && API.enabled);
    const bookName = on && live.book ? live.book.title : '修仙界客服手册';
    const apiBar = on ? html`<div class="notice-bar api-source">数据源：GET /api/books · GET /api/books/&lt;id&gt;；书库 ${live.books.length} 本 · 当前查看 ${u.esc(on && live.book ? live.book.title : '无')} · ${live.bookChapters.length} 章已确认 · ${live.bookVersions.length} 个版本${live.bookReport ? ` · ${u.esc(live.bookReport.summary || '')}` : ''}。只读读取，不写库、不创建任务、不扣费。</div>` : '';
    const cards = m.books.length
      ? html`<div class="grid-3" style="margin-bottom:24px">${m.books.map((b) => `<article class="card card-pad" data-action="book-detail" data-value="${u.esc(b.id)}" style="cursor:pointer"><div class="row"><h3 style="font-size:15px">${u.esc(b.title)}</h3>${b.locked ? badge('快照已冻结', 'warn') : badge('可改编', 'success')}</div>
        <p class="muted small" style="margin:6px 0 12px">${u.esc(b.author)} · ${b.chapters} 章 · ${u.esc(String(b.words))}</p>
        <div class="progress"><i style="width:${b.progress.includes('已改编') ? 70 : 10}%"></i></div>
        <div class="row small muted" style="margin-top:10px"><span>${u.esc(b.progress)}</span><span class="accent">查看章节 →</span></div></article>`).join('')}</div>`
      : html`<div class="empty-state"><p>服务端书库暂无书籍，可在业务页 /books/new 导入原文</p></div>`;
    const chapterRows = m.chapters.length
      ? m.chapters.map((c) => html`<div class="list-item"><span class="rev num">${String(c.number).padStart(2, '0')}</span><div class="grow"><div class="t">${u.esc(c.title)}</div><div class="d">${c.words} 字 · ${c.evidence} 条原文证据${on && c.content ? ` · ${u.esc(c.content.slice(0, 36))}…` : ''}</div></div>
        ${badge(c.status, c.status === '已采用' ? 'success' : c.status === '待审核' ? 'warn' : 'muted')}
        <button class="btn btn-ghost btn-sm" data-action="open-chapter" data-value="${c.number}">改编</button></div>`).join('')
      : html`<div class="list-item"><div class="grow"><div class="t">当前书籍版本尚无已确认章节</div><div class="d">在业务页导入原文并完成结构分析后回读</div></div></div>`;
    return html`<div class="page">${panelTitle(t('书库'), t('原文证据可追溯，上游变更只标记不覆盖；改编前冻结章节快照'), html`<a class="btn btn-ghost btn-sm" href="#/bible">Story Bible</a><button class="btn btn-ghost btn-sm" data-action="import-book">导入书籍</button>`)}
      ${apiBar}${cards}
      ${panelTitle('章节 · ' + u.esc(bookName), on ? t('正文来自服务端已确认章节版本；章节乐观锁并发编辑返回 409，不覆盖他人修改') : t('章节乐观锁：并发编辑返回 409，不覆盖他人修改'))}
      <div class="list">${chapterRows}</div></div>`;
  }

  /* ============ 无限画布（对齐实测空白画布 + 中央快捷节点 + 双工具栏） ============ */
  function renderCanvas() {
    const u = helpers;
    const nodes = S().canvasNodes || [];
    return html`<div class="canvas-page">
      <div class="canvas-side">
        <div class="canvas-side-head"><a class="back" href="#/creator">←</a><span class="pname">${u.esc(M().activeProject.name)}</span></div>
        <button class="canvas-create-btn" data-action="canvas-new-work">+ Create New Project</button>
        <div class="canvas-elements-head"><span>Canvas Elements ▾</span><span>All ▾</span><span>⌕</span></div>
        <div class="canvas-elements-list">${['Character Fo…', 'Reference to …', 'Voice clone', 'Image', 'Video', 'Audio'].map((x) =>
          html`<div class="canvas-elem"><span class="canvas-elem-dot"></span>${u.esc(x)}</div>`).join('')}</div>
      </div>
      <div class="canvas-surface" id="canvasSurface" data-action="canvas-dbl" title="双击空白处创建节点">
        <div class="canvas-center"${nodes.length ? ' hidden' : ''}>
          <p class="small muted">✦ Double-click canvas to freely create nodes</p>
          <div class="canvas-quick">
            <button class="quick-node q-purple" data-action="quick-node" data-value="Character Fo…">◎ Character Fo…</button>
            <button class="quick-node q-blue" data-action="quick-node" data-value="Reference to …">◈ Reference to …</button>
            <button class="quick-node q-orange" data-action="quick-node" data-value="Voice clone">♫ Voice clone</button>
          </div>
        </div>
        ${nodes.map((n) => `<div class="canvas-node" style="left:${n.x}px;top:${n.y}px"><div class="art">${art(n.title, 'wide')}</div><div class="scrim"></div><span>${u.esc(n.title)}</span></div>`).join('')}
        <div class="canvas-tool-left"><button data-action="canvas-grid" title="网格视图">▦</button><button data-action="canvas-layout" title="自动布局">▥</button><span class="num">60%</span></div>
        <div class="canvas-tool-center"><button class="primary" data-action="quick-node" data-value="新节点">+</button><button data-action="reset">↺</button><button data-action="assistant-open">▭</button><button data-action="canvas-collab">◎</button></div>
      </div>
      <div class="canvas-top-right"><button class="btn btn-ghost btn-sm" data-action="canvas-share">↗</button><button class="btn btn-primary btn-sm" data-action="quote-modal">✦ Agent</button></div>
    </div>`;
  }

  /* ============ 3D 预演 ============ */
  function render3dbox() {
    const u = helpers;
    return html`<div class="page">${panelTitle(t('3D-BOX 预演舞台'), t('F08 规划能力：机位、景别与走位预演当前为静态预览，导出与导演模式待接入预演引擎'), html`<span class="badge badge-warn">F08 开发中</span>`)}
      <div class="grid-3"><div class="card" style="grid-column:span 2;min-height:420px;position:relative"><div class="art">${art('3d-stage', 'wide')}</div><div class="scrim"></div>
        <div style="position:absolute;left:20px;bottom:20px;color:#fff"><h3 style="font-size:18px">天庭客服中心 · 机位 A</h3><p class="small" style="opacity:.8">焦距 35mm · 俯角 8° · 角色 3 · 道具 2</p></div>
        <span class="badge badge-accent" style="position:absolute;right:16px;top:16px">实时预演</span></div>
        <div class="card card-pad"><h3 style="font-size:14px;margin-bottom:12px">机位列表</h3><div class="list">
        ${['机位 A · 过肩近景', '机位 B · 双人中景', '机位 C · 叫号屏全景', '机位 D · 玉简特写'].map((x, i) => html`<div class="list-item"><div class="grow"><div class="t">${x}</div><div class="d">${i === 0 ? '当前选中' : '未选中'}</div></div><span class="chip">${i + 1}</span></div>`).join('')}</div>
        <button class="btn btn-ghost btn-sm" style="margin-top:14px;width:100%" disabled title="F08 预演引擎接入后开放">导出参考帧（F08 开发中）</button></div></div></div>`;
  }

  /* ============ Pavo CLI ============ */
  function renderCli() {
    return html`<div class="page">${panelTitle(t('漫剧 CLI'), t('把剧本、资产与分镜操作接入命令行与自动化流程'), html`<a class="btn btn-ghost btn-sm" href="#/agent">导演 Agent 与 MCP 注册表 →</a>`)}
      <div class="card card-pad"><div class="row" style="margin-bottom:12px"><span class="dot-accent"></span><b>terminal</b><span class="muted small">只读示例 · mock 环境</span></div>
      <pre style="font-size:12px;color:var(--text-secondary);line-height:1.9;white-space:pre-wrap">$ manju project list
  p-xianxia   修仙界投诉客服中心    5 集    制作中
  p-changan   长安夜巡录            8 集    已成片

$ manju pipeline status --project p-xianxia
  1. Script Outline    ✓ Completed
  2. Asset Library     ✓ 14 项资产 · Auto Sync on
  3. Episode Videos    2/5 集已采用分镜

$ manju shot generate --episode 1 --shots 1-4 --model seedance-2.5
  → 进入报价确认，确认前不创建任务</pre>
      <div class="actions" style="margin-top:16px"><button class="btn btn-ghost btn-sm" data-action="copy-text" data-value="npm install -g @agentic-box/manju-cli && manju login">复制安装命令</button><button class="btn btn-primary btn-sm" data-action="quote-modal">试跑一次报价</button></div></div></div>`;
  }

  /* ============ 积分与订阅（目录与流水均读取数据库记录） ============ */
  function renderCredits() {
    const s = S(), u = helpers;
    const tabs = [['general', '通用积分包'], ['model', 'Agnes 模型专属积分'], ['subscription', '订阅管理']];
    const catalog = (s.live || {}).catalog;
    const packages: any[] = (catalog && catalog.packages) || [];
    const byKind = (kind: string) => packages.filter((p) => p.kind === kind);
    const ledger: any[] = (catalog && catalog.ledger) || [];
    const rows = ledger.length ? ledger.map((r) => [r.title, `${r.delta >= 0 ? '+' : ''}${r.delta}`, r.created_at ? String(r.created_at).slice(5, 16).replace('T', ' ') : ''])
      : [['视频生成', '-120', '12-24 21:40'], ['图片生成', '-16', '12-24 20:12'], ['成片导出 · 720×1280', '-40', '12-24 19:03'], ['注册赠送', '+2,480', '12-20 09:00']];
    return html`<div class="page">${panelTitle(t('积分与订阅'), `当前余额 ${M().credits.toLocaleString()} 积分 · 生成前展示可取得价格与次数确认`)}
      <div class="tabs-bar">${tabs.map(([k, label]) => `<button class="count-tab" data-action="credit-tab" data-value="${k}"${s.creditStoreTab === k ? ' data-active' : ''}>${label}</button>`).join('')}</div>
      ${s.creditStoreTab === 'subscription' ? html`<div class="grid-3">${(byKind('subscription').length ? byKind('subscription') : [
        { name: '基础版', price: '¥ 99 / 月', description: '每月 2,000 积分 · 单人' },
        { name: '专业版', price: '¥ 299 / 月', description: '每月 8,000 积分 · 3 人协作' },
        { name: '团队版', price: '¥ 899 / 月', description: '每月 30,000 积分 · 无限成员' },
      ]).map((p: any) => html`<div class="card card-pad"><h3 style="font-size:16px">${u.esc(p.name)}</h3><div style="font-size:22px;font-weight:600;margin:8px 0">${u.esc(p.price)}</div><p class="muted small">${u.esc(p.description)}</p><button class="btn btn-ghost btn-sm" style="margin-top:16px" data-action="credit-subscribe" data-value="${u.esc(p.id || '')}">选择方案</button></div>`).join('')}</div>`
        : html`<div class="grid-3">${(byKind(s.creditStoreTab === 'model' ? 'agnes' : 'general').length ? byKind(s.creditStoreTab === 'model' ? 'agnes' : 'general') : [
          { id: 'mock-g-1', name: 'Starter', credits: '1,000 积分', price: '¥ 68', description: '适合试做单集分镜' },
          { id: 'mock-g-2', name: 'Creator', credits: '5,000 积分', price: '¥ 298', description: '最适合短剧全流程' },
          { id: 'mock-g-3', name: 'Studio', credits: '20,000 积分', price: '¥ 998', description: '团队批量生产' },
        ]).map((p: any) => html`<div class="card card-pad"><div class="row"><h3 style="font-size:16px">${u.esc(p.name)}</h3><span class="badge badge-accent">${u.esc(p.credits)}</span></div><div style="font-size:22px;font-weight:600;margin:8px 0">${u.esc(p.price)}</div><p class="muted small">${u.esc(p.description)}</p><button class="btn btn-primary btn-sm" style="margin-top:16px" data-action="credit-buy" data-value="${u.esc(p.id || '')}">模拟购买</button></div>`).join('')}</div>`}
      ${panelTitle(t('积分明细'), catalog ? '来自数据库 story_credit_ledger（余额变更事务写入）' : t('最近 30 天'))}
      <div class="list">${rows.map(([title, delta, date]) => html`<div class="list-item"><div class="grow"><div class="t">${u.esc(String(title))}</div><div class="d">${u.esc(String(date))}</div></div><b class="num" style="color:${String(delta).startsWith('+') ? 'var(--success)' : 'var(--text-primary)'}">${u.esc(String(delta))}</b></div>`).join('')}</div></div>`;
  }

  /* ============ 工作区 / 团队 ============ */
  function renderTeam() {
    const m = M(), u = helpers;
    const live = S().live || {}, isLive = !!(API && API.enabled);
    return html`<div class="page">${panelTitle(t('工作区'), t('四角色权限：所有者 / 编辑 / 审核员 / 查看者；采用与生成确认需编辑或审核权限'), html`<button class="btn btn-primary btn-sm" data-action="team-invite">邀请成员</button>`)}
      <div class="grid-4" style="margin-bottom:24px">${[['项目总数', m.projects.length], ['团队成员', m.team.length], ['已生成资产', m.entities.length], ['成片母版', m.exports.length]].map(([k, v]) => html`<div class="card card-pad"><div class="small muted">${k}</div><div class="num" style="font-size:26px;font-weight:600;margin-top:4px">${v}</div></div>`).join('')}</div>
      ${panelTitle(t('成员与权限'))}
      <div class="list">${m.team.map((t) => html`<div class="list-item"><span class="avatar">${u.esc(t.name[0])}</span><div class="grow"><div class="t">${u.esc(t.name)}</div><div class="d">${u.esc(t.email)}</div></div>
        ${badge(t.role, t.role === '所有者' ? 'accent' : 'muted')}<span class="small muted">${t.status}</span></div>`).join('')}</div>
      ${panelTitle(t('最近活动'), isLive ? '来自工作区通知与审计记录（/api/workspace/activity）' : '')}
      <div class="list">${isLive ? (live.activity.length ? live.activity.map((a: any) => html`<div class="list-item"><div class="grow"><div class="t">${u.esc(a.event)} · ${u.esc(a.name)}</div><div class="d">${a.unread ? '未读' : '已读'} · 项目 ${u.esc(a.project_id)}</div></div></div>`).join('') : html`<div class="list-item"><div class="grow"><div class="t">暂无活动记录</div><div class="d">项目写操作与通知将在此显示</div></div></div>`)
        : [['墨白', '采用第 1 集分镜版本', '12 分钟前'], ['林舟', '更新角色「林歌」基础形象', '38 分钟前'], ['苏禾', '审核通过 2 个视频候选', '1 小时前'], ['系统', '检测到上游剧本变更，标记 3 个镜头 needsUpdate', '2 小时前']].map(([who, what, when]) => html`<div class="list-item"><div class="grow"><div class="t">${who} · ${what}</div><div class="d">${when}</div></div></div>`).join('')}</div></div>`;
  }

  /* ============ 设置 ============ */
  function renderSettings() {
    return html`<div class="page">${panelTitle(t('设置'), t('外观、语言与本地原型说明'))}
      <div class="card card-pad" style="max-width:620px"><div class="list">
        <div class="list-item"><div class="grow"><div class="t">外观主题</div><div class="d">深色 / 浅色，切换后立即生效并记住选择</div></div><button class="btn btn-ghost btn-sm" data-action="theme">${t(S().theme === 'dark' ? '切换浅色' : '切换深色')}</button></div>
        <div class="list-item"><div class="grow"><div class="t">界面语言</div></div>${languagePicker()}</div>
        <div class="list-item"><div class="grow"><div class="t">数据来源</div></div>${badge(API.enabled ? (API.connected ? '真实 API' : 'API 未连接') : '离线', API.connected ? 'success' : 'warn')}</div>
        <div class="list-item"><div class="grow"><div class="t">重置演示状态</div><div class="d">恢复初始采用版本、积分与任务列表</div></div><button class="btn btn-ghost btn-sm" data-action="reset">重置</button></div>
      </div></div></div>`;
  }

  /* ============ 弹窗内容 ============ */
  function modal(kind: string, payload: any) {
    const m = M(), s = S(), u = helpers;
    const isLive = !!(API && API.enabled), live = s.live || {};
    if (kind === 'api') {
      const api = API || {}, live = s.live || {};
      const rows = [
        ['数据源', api.connected ? '真实 API（LIVE）' : api.enabled ? '真实 API（连接失败）' : '本地 MOCK'],
        ['项目 ID', api.projectId || '—'],
        ['剧集 / 分镜', `${live.context && live.context.episode || '—'} / ${live.context && live.context.board || '—'}`],
        ['准备度', live.readiness ? `${live.readiness.summary.ready} 已具备 / ${live.readiness.summary.suggested} 建议补充 / ${live.readiness.summary.missing} 缺失` : '—'],
        ['积分 / 任务', live.readiness ? `${Number(live.readiness.credits).toLocaleString()} / ${live.readiness.tasks}` : '—'],
        ['已确认批次', String(live.batches ? live.batches.length : 0)],
        ['变更影响 / 导出', `${live.impactOpen || 0} / ${live.exports ? live.exports.length : 0}`],
        ['业务目录（技能/作品）', live.catalog ? `${(live.catalog.skills || []).length} / ${(live.catalog.showWorks || []).length}` : '—'],
        ['积分流水 / 订单', live.catalog ? `${(live.catalog.ledger || []).length} / ${(live.catalog.orders || []).length}` : '—'],
      ];
      const logs = (api.log || []).slice(0, 10).map((x) => html`<div class="list-item"><span class="rev num">${x.status || 'ERR'}</span><div class="grow"><div class="t">${esc(x.method)} ${esc(x.path.split('/workflow/')[1] || x.path)}</div><div class="d">${esc(x.at)} · ${x.ok ? '成功' : '失败'}</div></div></div>`).join('');
      return { title: '数据源与 API 连接', wide: true,
        body: html`<p class="muted small">默认由服务端同源加载并连接真实 API（LIVE），共享登录态并满足 CSP / Origin 校验；<code>?api=0</code> 可切回离线 MOCK。所有写操作由服务端判定 409 冲突、402 余额与幂等批次。</p>
        ${api.error ? html`<div class="notice-bar" style="margin-bottom:12px">连接提示：${esc(api.error)}</div>` : ''}
        <div class="quote-grid">${rows.map(([k, v]) => html`<div class="quote-cell"><label>${esc(k)}</label><b>${esc(v)}</b></div>`).join('')}</div>
        <h4 style="font-size:13px;margin:16px 0 8px">最近 API 调用</h4><div class="list">${logs || html`<div class="list-item"><div class="grow"><div class="t">暂无调用</div></div></div>`}</div>`,
        footer: html`<button class="btn btn-ghost" data-action="close-modal">关闭</button><button class="btn btn-ghost" data-action="api-refresh">刷新只读数据</button><button class="btn btn-primary" data-action="api-toggle">切换到${api.enabled ? ' MOCK' : ' LIVE'}</button>` };
    }
    if (kind === 'quote') {
      const qKind: 'video' | 'audio' | 'image' = payload.kind === 'video' ? 'video' : payload.kind === 'audio' ? 'audio' : 'image';
      const kindLabel = qKind === 'video' ? '视频生成' : qKind === 'audio' ? '音频生成' : '图片生成';
      const profiles = isLive ? (API.mediaModels?.profiles || []).filter((p) => p.modality === qKind && p.status === 'enabled') : [];
      const defaultId = isLive ? (API.mediaModels?.defaults?.[qKind] || '') : '';
      const modelCell = !isLive
        ? html`<b>默认模型（mock）</b>`
        : html`<select name="quoteModel" aria-label="生成模型" style="max-width:220px;font-weight:600">
              ${profiles.length
                ? html`<option value="">默认（项目设置 / 注册表）</option>
                    ${profiles.map((p) => html`<option value="${esc(p.id)}">${esc(p.display_name)}${p.provider_model_id === defaultId ? ' · 默认' : ''}</option>`).join('')}`
                : html`<option value="">暂无可用模型（提交时将提示登记）</option>`}
            </select>${profiles.length ? '' : html`<a href="#/studio/prompt" class="small" style="margin-left:6px;text-decoration:underline">去登记</a>`}`;
      return { title: '确认生成与费用', wide: false, body: html`<p class="muted small">确认前不创建任务，也不会扣费；重复确认返回同一批次。</p>
        <div class="quote-grid"><div class="quote-cell"><label>镜头范围</label><b>${payload.scope || '第 1 集 · 镜头 1–4'}</b></div>
        <div class="quote-cell"><label>生成类型</label><b>${kindLabel}</b></div>
        <div class="quote-cell"><label>模型</label>${modelCell}</div>
        <div class="quote-cell"><label>参考版本</label><b>${isLive ? esc((live.context && live.context.configBaseline) || '服务端配置基线') : '角色 v1 / 场景 v1'}</b></div>
        <div class="quote-cell"><label>单价</label><b class="num">16 积分 / 次</b></div>
        <div class="quote-cell"><label>预计次数</label><b class="num">${payload.count || 4} 次</b></div>
        <div class="quote-cell"><label>总价</label><b class="num" style="color:var(--warning)">${(payload.count || 4) * 16} 积分</b></div>
        <div class="quote-cell"><label>剩余额度</label><b class="num">${u.credits().toLocaleString()} 积分</b></div>
        <div class="quote-cell"><label>可取得价格</label><b class="num">${isLive ? '确认时由服务端估价' : '¥ 0.00（mock）'}</b></div>
        <div class="quote-cell"><label>当前任务数</label><b class="num">${m.tasks.length}</b></div>
        <div class="quote-cell"><label>已确认批次</label><b class="num">${Object.keys(s.quoteBatches || {}).length}</b></div></div>
        <div class="notice-bar">模型解析顺序：此处选择 → 项目设置 → 注册表默认；一次生成只请求一个模型。预算原子性：并发用尽预算时只允许一个成功，余额不足时不创建任务。</div>`,
      footer: html`<button class="btn btn-ghost" data-action="close-modal">取消</button><button class="btn btn-primary" data-action="confirm-quote" data-value="${payload.count || 4}" data-scope="${u.esc(payload.scope || '第 1 集 · 镜头 1–4')}" data-kind="${payload.kind || 'image'}">确认并生成</button>` };
    }
    if (kind === 'conflict') {
      const p = m.activeProject, drafts = s.savedDrafts || [], resolved = !!s.conflictResolved;
      return { title: '采用冲突 (409)', body: html`<div class="notice-bar">双修订基线已变化：当前指针与草稿基线不一致，本次采用已中止，未产生部分写入。</div>
        <div class="quote-grid"><div class="quote-cell"><label>当前剧本修订</label><b>${esc(p.scriptRevision)}</b></div><div class="quote-cell"><label>草稿基于修订</label><b style="color:var(--warning)">rev-2026-12-23-11</b></div>
        <div class="quote-cell"><label>制作配置基线</label><b>${esc(p.configBaseline)}</b></div><div class="quote-cell"><label>受影响镜头</label><b class="num">3 镜</b></div>
        <div class="quote-cell"><label>另存草稿</label><b class="num">${drafts.length} 份</b></div><div class="quote-cell"><label>基线状态</label><b style="color:${resolved ? 'var(--success)' : 'var(--warning)'}">${resolved ? '已刷新合并' : '待处理冲突'}</b></div></div>
        <p class="muted small">刷新合并后基于最新基线重新拆分，结构草稿不继承已采用素材；另存草稿保留原基线，采用仍返回 409。</p>
        <div class="notice-bar" style="margin-top:12px">当前任务 ${m.tasks.length} 个 · 积分 ${u.credits().toLocaleString()}，冲突处理不改变二者。</div>`,
      footer: html`<button class="btn btn-ghost" data-action="close-modal">稍后处理</button><button class="btn btn-ghost" data-action="conflict-save-draft">另存为草稿</button><button class="btn btn-primary" data-action="conflict-merge">${resolved ? '重新刷新合并' : '刷新并合并'}</button>` };
    }
    if (kind === 'impact') {
      const impacts = isLive ? (live.impacts || []) : [];
      const rows: string[][] = impacts.length
        ? impacts.map((x: any) => [String(x.source || x.kind || x.id), String(x.summary || x.detail || ''), `${x.shots || x.count || 0} 镜`, `${x.credits || 0} 积分`])
        : [
          ['剧本修订 rev-2026-12-24-03', '第 1 集 镜头 01 / 03、第 2 集 镜头 02', '3 镜', '48 积分'],
          ['角色「林歌」新增 v2 候选', '12 处镜头引用 · 既有镜头引用 v1 不变', '12 镜', '192 积分'],
          ['制作配置基线 cfg-16x9-seedance25', '仅影响后续生成，历史成片仍可回读', '—', '0 积分'],
        ];
      const done = s.localUpdates || [];
      return { title: '变更影响列表', wide: true, body: html`<p class="muted small">只列变化来源、影响范围与预估费用；局部更新逐项确认，只标记 needsUpdate，不自动重生成、不创建任务、不扣费。</p>
        <div class="list">${rows.map(([src, range, n, cost], i) => html`<div class="list-item"><div class="grow"><div class="t">${u.esc(String(src))}</div><div class="d">${u.esc(String(range))}</div></div><span class="chip">${u.esc(String(n))}</span><span class="chip num">${u.esc(String(cost))}</span>
          <button class="btn ${done.includes(i) ? 'btn-quiet' : 'btn-ghost'} btn-sm" data-action="impact-item" data-value="${i}">${done.includes(i) ? '✓ 已标记' : '局部更新'}</button></div>`).join('')}</div>
        <div class="notice-bar" style="margin-top:12px">${impacts.length ? `服务端记录 ${impacts.length} 项变更影响` : ''} · 当前任务 ${m.tasks.length} 个 · 积分 ${u.credits().toLocaleString()}，均无变化。上游变更只标记不覆盖，全部下游结果保留。</div>`,
      footer: html`<button class="btn btn-ghost" data-action="close-modal">关闭</button>` };
    }
    if (kind === 'evidence') {
      const chapters = (live.bookChapters || []) as any[];
      const chapter = chapters.find((c) => String(c.title || '').includes(String(payload))) || chapters[0];
      const evidence = isLive
        ? (chapter ? String(chapter.content_text || chapter.content || '').slice(0, 240) : '')
        : '「按官方模板，一个字都不能改。」敖光把盖章文件推过来，玉简上的朱印还没干透。林歌盯着屏幕上红色的「违约 300 年」，手指悬在确认键上。';
      return { title: `原文证据 · ${esc(payload)}`, wide: true,
        body: html`<p class="muted small">只读回读冻结快照：不改写原文、不创建任务、不扣费。</p>
          <div class="quote-grid"><div class="quote-cell"><label>来源章节</label><b>${u.esc(chapter ? chapter.title : (isLive ? '暂无已确认章节' : '第 1–3 章'))}</b></div>
            <div class="quote-cell"><label>冻结修订</label><b>${u.esc(chapter ? (chapter.revision_id || '已确认') : (isLive ? '—' : 'rev-2026-12-24-03'))}</b></div>
            <div class="quote-cell"><label>证据条数</label><b class="num">${isLive ? (chapter && Array.isArray(chapter.source_section_ids) ? chapter.source_section_ids.length : 0) : 6}</b></div>
            <div class="quote-cell"><label>人工确认</label><b>受保护</b></div></div>
          <h4 style="font-size:13px;margin:16px 0 8px">原文片段</h4>
          <div class="card card-pad"><p class="muted small">${u.esc(evidence || '当前工作区尚无已冻结的原文证据，可在书库导入原文并完成结构分析后回读。')}</p></div>
          <div class="notice-bar" style="margin-top:12px">原文修订只追加新版本；并发编辑返回 409，不覆盖他人修改。人工确认内容在重排与复用中受保护。</div>`,
        footer: html`<button class="btn btn-ghost" data-action="close-modal">关闭</button>` };
    }
    if (kind === 'history') {
      const r = m.revisions.find((x) => x.id === payload);
      if (!r) return null; /* LIVE 下修订可能尚未回填：无有效修订时不渲染弹窗 */
      return { title: `历史回读 · ${esc(r.id)}`, wide: true,
        body: html`<p class="muted small">只读回读历史版本：不改写当前稿件、不创建任务、不扣费。</p>
          <div class="quote-grid"><div class="quote-cell"><label>修订号</label><b>${esc(r.id)}</b></div><div class="quote-cell"><label>状态</label><b>${esc(r.label)}</b></div>
          <div class="quote-cell"><label>制作配置基线</label><b>${esc(m.activeProject.configBaseline)}</b></div><div class="quote-cell"><label>时间</label><b>${esc(r.time)}</b></div></div>
          <h4 style="font-size:13px;margin:16px 0 8px">稿件内容快照</h4><div class="card card-pad"><p class="muted small">${esc(r.text)}</p></div>
          <h4 style="font-size:13px;margin:16px 0 8px">镜头输入版本快照（不可变）</h4>
          <div class="list">${m.shots.map((x) => html`<div class="list-item"><span class="rev num">${String(x.index + 1).padStart(2, '0')}</span><div class="grow"><div class="t">${esc(x.title)} · ${esc(x.framing)}</div><div class="d">${esc(x.prompt)}</div></div><span class="chip">角色 v1 / 场景 v1</span></div>`).join('')}</div>
          <div class="notice-bar" style="margin-top:12px">旧时间线与成片仍可播放；输入快照不可变，历史导出可定位到本修订。</div>`,
        footer: html`<button class="btn btn-ghost" data-action="close-modal">关闭</button>` };
    }
    if (kind === 'syncAll') {
      return { title: '自动同步全部 · 二次确认', body: html`<div class="notice-bar">自动同步默认关闭；开启后仍只标记 needsUpdate，不覆盖既有结果、不触发供应商调用、不扣费。</div>
        <div class="quote-grid"><div class="quote-cell"><label>受影响镜头</label><b class="num">3 镜</b></div>
        <div class="quote-cell"><label>预估费用</label><b class="num">0 积分（仅标记）</b></div>
        <div class="quote-cell"><label>当前任务数</label><b class="num">${m.tasks.length}</b></div>
        <div class="quote-cell"><label>当前积分</label><b class="num">${u.credits().toLocaleString()}</b></div></div>
        <p class="muted small">局部更新需逐项确认；历史时间线与成片保持可回读。</p>`,
      footer: html`<button class="btn btn-ghost" data-action="close-modal">取消</button><button class="btn btn-primary" data-action="confirm-sync-all">确认开启自动同步</button>` };
    }
    if (kind === 'skill') {
      const x = m.skills.find((k) => k.id === payload);
      if (!x) return null;
      return { title: x.name, wide: true, body: html`<div style="height:220px;position:relative;border-radius:12px;overflow:hidden"><div class="art">${art(x.id, 'wide')}</div><div class="scrim"></div><span class="badge badge-accent" style="position:absolute;left:14px;bottom:14px">${u.esc(x.tag)}</span></div>
        <div class="row wrap">${[x.category, x.tag].filter((v, i, a) => v && a.indexOf(v) === i).map((s) => html`<span class="chip">${u.esc(s)}</span>`).join('')}</div>
        <div class="quote-grid"><div><h4 style="font-size:13px;margin-bottom:6px">Use Cases</h4><p class="muted small">${u.esc(x.desc)}</p></div><div><h4 style="font-size:13px;margin-bottom:6px">How to Use</h4><p class="muted small">作用于待审草稿，附原文证据与人工确认后采用。</p></div></div>
        <div><h4 style="font-size:13px;margin-bottom:6px">Outputs</h4><p class="muted small">可制作镜头表 / 设定卡 / 分集草稿，不直接改动已采用剧本与已生成镜头。</p></div>`,
      footer: html`<button class="btn btn-ghost" data-action="close-modal">关闭</button><button class="btn btn-ghost" data-action="skill-favorite" data-value="${u.esc(x.id)}">${x.favorite ? '★ 已收藏' : '☆ 收藏技能'}</button><button class="btn btn-primary" data-action="skill-review-submit" data-value="${u.esc(x.name)}">生成待审草稿</button>` };
    }
    if (kind === 'take') {
      const shot = m.shots.find((x) => x.index === payload.index) || m.shots[0];
      const takes = shot.takes[payload.kind as 'image' | 'video' | 'audio'] || [];
      return { title: `多 Take 比较 · ${shot.title} · ${payload.kind.toUpperCase()}`, wide: true,
        body: html`<p class="muted small">对比输入版本、模型与参数；每镜每类型仅有一个采用版本。</p>
          <div class="take-compare">${takes.length ? takes.map((t: { id: string; adopted: boolean; name: string; model: string; params: string }) => `<div class="take-card"${t.adopted ? ' data-adopted' : ''}><div class="cover"><div class="art">${art(t.id + shot.index, 'wide')}</div><div class="scrim"></div><span class="badge ${t.adopted ? 'badge-accent' : ''}" style="position:absolute;right:10px;top:10px">${t.adopted ? '已采用' : '候选'}</span></div>
            <div class="meta"><b style="color:var(--text-primary);font-size:12px">${u.esc(t.name)}</b><span>${u.esc(t.model)} · ${u.esc(t.params)}</span><span>输入：角色 v1 / 场景 v1</span>
            ${t.adopted ? '' : `<button class="btn btn-primary btn-sm" style="margin-top:6px" data-action="adopt-take" data-value="${shot.index}:${payload.kind}:${t.id}">采用此版本</button>`}</div></div>`).join('') : html`<div class="empty-state"><p>该类型暂无候选 Take</p></div>`}</div>`,
        footer: html`<button class="btn btn-ghost" data-action="close-modal">关闭</button>` };
    }
    if (kind === 'publish') {
      const firstEpisode = (m.episodes[0] && m.episodes[0].title) || '';
      const finals = (API.snapshot?.exports?.items || []).filter((x: any) => x.mode === 'final' && x.status === 'succeeded');
      return { title: 'My Work · Publish Short Drama', wide: true, body: html`<p class="muted small">Publish your work, and outstanding creations will receive exclusive exposure on the homepage.</p>
        <form data-action="publish-submit" class="fields"><div class="quote-grid"><div><div class="fields"><label>Select Works *<select name="episode"><option>${u.esc(firstEpisode || '第 1 集')}</option>${m.episodes.slice(1).map((e) => html`<option>${u.esc(e.title)}</option>`).join('')}</select></label>
          ${isLive ? html`<label>${t('来源成片')}<select name="sourceExport"><option value="">${t('仅发布作品简介')}</option>${finals.map((x: any) => html`<option value="${u.esc(x.episode_id)}:${u.esc(x.export_id)}">${t('成片')} ${u.esc(x.number)} · ${u.esc(x.export_id)}</option>`).join('')}</select></label>` : ''}</div></div>
          <div class="fields"><label>Title of the work * <span class="muted">0/30</span><input name="workTitle" value="${u.esc(m.activeProject.name)}" maxlength="30" required></label>
          <label>Synopsis * <span class="muted">0/500</span><textarea name="synopsis" rows="4" maxlength="500">${u.esc(m.activeProject.synopsis || m.activeProject.name)}</textarea></label>
          <label>Script Description<textarea name="scriptDescription" rows="2">${u.esc(m.activeProject.outline || '')}</textarea></label></div></div>
        <div class="row" style="margin-top:14px"><button type="button" class="btn btn-ghost" data-action="close-modal">取消</button><button type="submit" class="btn btn-primary" style="margin-left:auto">Publish Short Drama</button></div></form>`,
      footer: '' };
    }
    if (kind === 'asset') {
      const e = m.entities.find((x) => x.id === payload);
      if (!e) return null;
      return { title: `${e.name} · 资产版本与引用`, wide: false,
        body: html`<div style="height:180px;position:relative;border-radius:12px;overflow:hidden"><div class="art">${art(e.name + e.id, 'wide')}</div><div class="scrim"></div><span class="badge badge-accent" style="position:absolute;left:14px;bottom:14px">${u.esc(m.entityKinds[e.kind])} · Variant Added ${e.adopted}/${e.variants}</span></div>
          <p class="muted small" style="margin-top:12px">${u.esc(e.desc)}</p>
          <div class="quote-grid"><div class="quote-cell"><label>受影响镜头</label><b class="num">${e.affectedShots} 镜</b></div><div class="quote-cell"><label>使用范围</label><b>${u.esc(e.usedBy)}</b></div></div>
          <h4 style="font-size:13px;margin:14px 0 8px">候选版本与采用</h4>
          <div class="list">${e.variantsList.map((v, i) => html`<div class="list-item"><div class="grow"><div class="t">${u.esc(v)} · v${i + 1}</div><div class="d">${i < e.adopted ? '后续镜头默认使用此版本' : '候选版本'}</div></div>
            ${i < e.adopted ? badge('已采用', 'accent') : `<button class="btn btn-quiet btn-sm" data-action="adopt-asset" data-value="${e.id}:${i + 1}">采用</button>`}</div>`).join('')}</div>
          <div class="notice-bar" style="margin-top:12px">采用新版本只影响后续镜头，既有镜头继续引用已固定版本。</div>`,
        footer: html`<button class="btn btn-ghost" data-action="close-modal">关闭</button><button class="btn btn-primary" data-action="quote-modal" data-count="1" data-scope="${u.esc(e.name)} · 生成新变体">生成新变体</button>` };
    }
    if (kind === 'show') {
      const w = m.showWorks.find((x) => x.id === payload);
      if (!w) return null;
      return { title: w.title, wide: true, body: html`<div style="height:260px;position:relative;border-radius:12px;overflow:hidden"><div class="art">${art(w.seed, 'wide')}</div><div class="scrim"></div><span class="badge badge-accent" style="position:absolute;left:14px;bottom:14px">${u.esc(w.tab)}</span></div>
          <p class="muted small" style="margin-top:12px">${u.esc(w.synopsis || '社区作品记录')}</p>
          ${isLive ? html`<div class="quote-grid"><div class="quote-cell"><label>作品编号</label><b>${u.esc(w.id)}</b></div><div class="quote-cell"><label>状态</label><b>${u.esc(w.status || 'published')}</b></div><div class="quote-cell"><label>收录时间</label><b>${u.esc(w.created_at ? String(w.created_at).slice(0, 16).replace('T', ' ') : '—')}</b></div></div>` : ''}`,
        footer: html`<button class="btn btn-ghost" data-action="close-modal">关闭</button><button class="btn btn-primary" data-action="toast" data-value="${isLive ? '请从首页「新建项目」以此创意起步' : '已以此作品为灵感创建草稿（mock）'}">以此为灵感创作</button>` };
    }
    if (kind === 'help') {
      return { title: '原型说明', body: html`<p class="muted small">这是纯前端重构原型，全部数据与交互均为本地 mock，不调用任何后端接口。</p>
        <div class="list">${[['三段式主链路', 'Script Outline → Asset Library → Episode Videos'], ['版本与冲突', '草稿不继承已采用素材；采用冲突以 409 弹窗演示'], ['生成确认', '确认前无任务、无扣费，展示报价与预算原子性'], ['设计令牌', '沿用 Pavo 实测色板与圆角胶囊，支持明暗主题']].map(([a, b]) => html`<div class="list-item"><div class="grow"><div class="t">${a}</div><div class="d">${b}</div></div></div>`).join('')}</div>`,
      footer: html`<button class="btn btn-primary" data-action="close-modal">知道了</button>` };
    }
    if (kind === 'mobile') {
      return { title: '漫剧 App', body: html`<p class="muted small">移动端支持随时随地审片与采用候选，扫码下载（mock 演示不提供真实二维码）。</p><div class="empty-state"><p>App 下载入口</p></div>`,
      footer: html`<button class="btn btn-primary" data-action="close-modal">关闭</button>` };
    }
    if (kind === 'revisions') {
      const rows: any[] = isLive ? (m.revisions || []) : [];
      const p = m.activeProject;
      return { title: '稿件历史与修订基线',
        body: rows.length ? html`<div class="list">${rows.map((r) => html`<div class="list-item"><div class="grow"><div class="t">${esc(r.id || r.revision || '修订')}</div><div class="d">${esc(r.status || r.label || '')} · ${esc(String(r.time || r.created_at || ''))}</div></div>
          ${badge(r.adopted ? '已采用' : '草稿', r.adopted ? 'success' : 'muted')}</div>`).join('')}</div>
          <p class="muted small" style="margin-top:10px">当前基线：剧本 ${esc(p.scriptRevision || '—')} / 制作配置 ${esc(p.configBaseline || '—')}。修订只追加新版本；并发采用返回 409。</p>`
        : html`<div class="empty-state"><p>服务端暂无修订记录</p></div>`,
      footer: html`<button class="btn btn-ghost" data-action="close-modal">关闭</button>` };
    }
    if (kind === 'scene-edit') {
      const epId = payload?.episode || m.episodes[0]?.id || '';
      return { title: '编辑场次（保存为剧本草稿）',
        body: html`<form data-action="scene-edit-submit"><input type="hidden" name="episode" value="${esc(epId)}">
          <label class="fields"><span>场次正文（保存为新的剧本草稿，不继承已采用素材）</span><textarea name="body" rows="7" required>${esc(m.scriptScenes[0]?.text || '')}</textarea></label>
          <div class="row" style="margin-top:14px"><button type="button" class="btn btn-ghost" data-action="close-modal">取消</button><button type="submit" class="btn btn-primary" style="margin-left:auto">保存草稿</button></div></form>`,
        footer: '' };
    }
    if (kind === 'shot-edit') {
      const index = Number(payload?.index ?? 0);
      const shot = m.shots.find((x: any) => x.index === index);
      return { title: `编辑镜头 ${String(index + 1).padStart(2, '0')}`,
        body: html`<form data-action="shot-edit-submit"><input type="hidden" name="index" value="${index}">
          <label class="fields"><span>画面描述（保存为新的分镜草稿）</span><textarea name="description" rows="5" required>${esc(shot?.description || '')}</textarea></label>
          <div class="row" style="margin-top:14px"><button type="button" class="btn btn-ghost" data-action="close-modal">取消</button><button type="submit" class="btn btn-primary" style="margin-left:auto">保存草稿</button></div></form>`,
        footer: '' };
    }
    if (kind === 'entity-new') {
      return { title: '新增资产实体',
        body: html`<form data-action="entity-new-submit" class="fields">
          <label>类型<select name="kind"><option value="character">人物</option><option value="location">地点</option><option value="prop">道具</option><option value="look">造型</option></select></label>
          <label>名称<input name="name" maxlength="120" required placeholder="例如：林歌"></label>
          <label>描述<textarea name="description" rows="3" maxlength="2000" placeholder="外观、性格、标志物等设定"></textarea></label>
          <div class="row" style="margin-top:14px"><button type="button" class="btn btn-ghost" data-action="close-modal">取消</button><button type="submit" class="btn btn-primary" style="margin-left:auto">创建实体</button></div></form>`,
        footer: '' };
    }
    if (kind === 'account-email') {
      return { title: '修改登录邮箱',
        body: html`<form data-action="account-email-submit" class="fields">
          <label>当前密码<input name="currentPassword" type="password" required autocomplete="current-password"></label>
          <label>新邮箱<input name="email" type="email" maxlength="254" required></label>
          <p class="muted small">修改需校验当前密码；新邮箱不可与其他账号重复。会话与工作区归属保持不变。</p>
          <div class="row" style="margin-top:14px"><button type="button" class="btn btn-ghost" data-action="close-modal">取消</button><button type="submit" class="btn btn-primary" style="margin-left:auto">确认修改</button></div></form>`,
        footer: '' };
    }
    if (kind === 'team-invite') {
      return { title: '邀请成员',
        body: html`<form data-action="team-invite-submit" class="fields">
          <label>成员邮箱<input name="email" type="email" maxlength="254" required placeholder="对方需已注册本平台账号"></label>
          <label>角色<select name="role"><option value="editor">编辑（可写项目内容）</option><option value="reviewer">审核员（可确认采用）</option><option value="viewer">查看者（只读）</option></select></label>
          <p class="muted small">邀请写入工作区成员表（story_workspace_members）；被邀请账号需已存在。</p>
          <div class="row" style="margin-top:14px"><button type="button" class="btn btn-ghost" data-action="close-modal">取消</button><button type="submit" class="btn btn-primary" style="margin-left:auto">加入工作区</button></div></form>`,
        footer: '' };
    }
    if (kind === 'collab') {
      const rows: any[] = m.team || [];
      return { title: '协作成员',
        body: rows.length ? html`<div class="list">${rows.map((x) => html`<div class="list-item"><span class="avatar">${esc(String(x.name || '?').slice(0, 1))}</span><div class="grow"><div class="t">${esc(x.name)}</div><div class="d">${esc(x.email || '')}</div></div>${badge(x.role || 'viewer', x.role === '所有者' || x.role === 'owner' ? 'accent' : 'muted')}</div>`).join('')}</div>
          <p class="muted small" style="margin-top:10px">成员与角色来自工作区成员表；管理入口见 #/team。</p>`
        : html`<div class="empty-state"><p>暂无成员记录（LIVE 下来自 /api/team）</p></div>`,
      footer: html`<a class="btn btn-primary" href="#/team">前往工作区管理</a><button class="btn btn-ghost" data-action="close-modal">关闭</button>` };
    }
    if (kind === 'canvas-rename') {
      const current = (live.canvases || []).find((c: any) => c.id === payload?.id);
      return { title: '重命名画布',
        body: html`<form data-action="canvas-rename-submit"><input type="hidden" name="id" value="${esc(payload?.id || 'main')}">
          <label class="cv-field"><span class="cv-field-label">画布名称</span><input name="name" maxlength="120" required value="${esc(current?.name || '主画布')}"></label>
          <p class="muted small" style="margin-top:10px">重命名不改变节点、连线与修订号。</p>
          <div class="row" style="margin-top:14px"><button type="button" class="btn btn-ghost" data-action="close-modal">取消</button><button type="submit" class="btn btn-primary" style="margin-left:auto">保存名称</button></div></form>`,
        footer: '' };
    }
    if (kind === 'canvas-delete') {
      return { title: '删除画布',
        body: html`<div class="notice-bar">删除画布会移除其全部节点与连线，且不可撤销；项目至少保留一个画布。</div>`,
        footer: html`<button class="btn btn-ghost" data-action="close-modal">取消</button><button class="btn btn-primary" data-action="canvas-delete-confirm" data-value="${esc(payload?.id || 'main')}">确认删除</button>` };
    }
    if (kind === 'canvas-adopt') {
      /* F13-09：画布结果采纳回项目，必须绑定到具体实体或镜头；未采纳结果保持探索中 */
      const refs: Array<{ ref: string; title: string; sub: string }> = [];
      for (const e of m.entities.slice(0, 8)) refs.push({ ref: 'entity:' + e.id, title: e.name, sub: '实体' });
      for (const sh of m.shots.slice(0, 8)) if (sh.board) refs.push({ ref: `shot:${sh.board}:${sh.index}`, title: sh.title, sub: '镜头' });
      const nodeId = String(payload?.node || '');
      if (!isLive || !refs.length) {
        return { title: '采纳回项目',
          body: html`<div class="notice-bar">LIVE 模式下才能把画布结果采纳回项目，且需要项目已有制作实体或分镜镜头。当前项目暂无可绑定的目标。</div>`,
          footer: html`<button class="btn btn-primary" data-action="close-modal">知道了</button>` };
      }
      return { title: '采纳回项目',
        body: html`<form data-action="canvas-adopt-submit"><input type="hidden" name="node" value="${esc(nodeId)}">
          <div class="notice-bar">采纳会把该画布结果绑定到具体实体或镜头；绑定后不可重复采纳，未采纳节点保持「探索中」。</div>
          <label class="cv-field"><span class="cv-field-label">绑定目标 <span class="accent">*</span></span>
            <select name="target" required>${refs.map((r) => `<option value="${esc(r.ref)}">[${esc(r.sub)}] ${esc(r.title)}</option>`).join('')}</select></label>
          <div class="row" style="margin-top:14px"><button type="button" class="btn btn-ghost" data-action="close-modal">取消</button><button type="submit" class="btn btn-primary" style="margin-left:auto">确认采纳</button></div></form>`,
        footer: '' };
    }
    return null;
  }

  export const EXTRA = { renderSkills, renderAssets, renderBooks, renderTeam, renderCanvas, render3dbox, renderCli, renderCredits, renderSettings, modal };
