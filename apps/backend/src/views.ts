import type { Identity } from './accounts.js';
import type { Project } from './projects.js';
import { creationFields } from './creation.js';
import { badge, coverArt, escapeHtml, glyph, noticeBar, panelTitle, progressBar, sectionHead } from './ui.js';

export { escapeHtml } from './ui.js';

const kinds: Record<string, string> = { original: '自由创作', script_import: '剧情漫剧', book_adaptation: '书籍改编' };
const statuses: Record<string, string> = { draft: '草稿', preparing: '筹备中', in_production: '制作中', completed: '已成片', archived: '已归档' };
const progress: Record<string, number> = { draft: 12, preparing: 35, in_production: 68, completed: 100, archived: 100 };

export function frame(title: string, body: string, identity?: Identity, layout = '') {
  const active = layout.startsWith('project-index') ? 'home' : layout.startsWith('studio') ? 'projects' : layout || (title === '工作区' ? 'team' : '');
  const navItems: [string, string, string][] = [
    ['home', '/', '首页'], ['templates', '/templates', '模板与技能'], ['assets', '/assets', '资产库'],
    ['projects', '/#projects', '创作中心'], ['books', '/books', '书库'], ['team', '/team', '工作区'],
  ];
  const avatar = identity ? identity.email.trim().charAt(0).toUpperCase() || '墨' : '墨';
  const account = identity ? `<div class="account"><button type="button" class="secondary icon-btn theme-toggle" title="切换明暗主题" aria-label="浅色主题" aria-pressed="false">◐</button>
    <details class="account-menu"><summary class="avatar" title="账号" aria-label="账号">${escapeHtml(avatar)}</summary><div><span>${escapeHtml(identity.email)}</span><form action="/logout" method="post"><button class="secondary">退出</button></form></div></details></div>` : '';
  const promo = identity && layout === 'project-index' ? `<div class="promo" id="promo">
    <span><b>新能力</b> · 故事知识库已上线，原文证据可追溯，上游变更只标记不覆盖</span>
    <button type="button" id="closePromo" aria-label="关闭">✕</button></div>` : '';
  const drawer = identity ? `<aside class="drawer" id="taskDrawer" aria-label="生成任务">
    <div class="drawer-head"><span>生成任务</span><button type="button" class="icon-btn" id="closeDrawer" aria-label="关闭任务">✕</button></div>
    <div class="drawer-body" id="taskDrawerBody" data-url="/api/workspace/activity"><p class="muted">加载中…</p></div></aside>
    <div class="toast" id="toast" role="status"><span class="dot-accent"></span><span id="toastText"></span></div>` : '';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} · 漫剧工坊</title>${identity ? '<script src="/theme.js"></script>' : ''}<link rel="stylesheet" href="/story.css"></head>
    <body class="${layout}">${layout === 'login' ? body : `<header class="topbar"><a class="brand" href="/"><span class="brand-mark" aria-hidden="true">漫</span>漫剧工坊 <small>MANJU STUDIO</small></a>${identity ? `<nav aria-label="主导航" class="nav">${navItems.map(([key, href, label]) => `<a href="${href}"${active === key ? ' data-active aria-current="page"' : ''}>${label}</a>`).join('')}</nav>` : ''}<div class="topbar-right">${identity ? `<button type="button" class="credit-pill" id="openTasks"><span class="dot-accent"></span><b class="num">2,480</b> 积分 <span class="muted">· 任务中心</span></button>` : ''}${account}</div></header>${promo}<main>${body}</main>${drawer}${identity ? '<script type="module" src="/app-ui.js"></script>' : ''}`}</body></html>`;
}

export function alert(message?: string) {
  return message ? `<p class="form-alert" role="alert">${escapeHtml(message)}</p>` : '';
}

export function loginView(message?: string) {
  return frame('登录', `<div class="login-shell"><div class="login-art"><img src="/studio-login.webp" alt=""><div class="login-wordmark"><span class="brand-mark">漫</span>漫剧工坊 <small>MANJU STUDIO</small></div></div>
    <div class="login-side"><section class="form-view login-panel"><span class="brand-mark">${glyph('film')}</span><h1>登录剧场工作台</h1><p class="sub">把一句创意，拍成一部完整的漫剧</p>${alert(message)}<form class="fields" action="/login" method="post">
    <label>邮箱<input type="email" name="email" autocomplete="username" maxlength="254" required></label>
    <label>密码<input type="password" name="password" autocomplete="current-password" maxlength="256" required></label>
    <button class="primary">登录 ${glyph('arrow')}</button></form></section></div></div>`, undefined, 'login');
}

function bentoCard(href: string, title: string, description: string, seed: string, tone: 'warm' | 'cyan' | 'blue', extras = '') {
  return `<a class="bento-card" href="${href}"><div class="art">${coverArt(seed, 'tile', tone)}</div>${extras}<div class="scrim"></div>
    <span class="corner" aria-hidden="true">${glyph('arrow')}</span>
    <div class="content"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(description)}</p></div></a>`;
}

export function creationComposer(mode: 'ai' | 'import') {
  const importing = mode === 'import';
  const shortcuts = `<nav class="bento" aria-label="创作入口">
    ${bentoCard('/projects/import-script', '剧情漫剧', '从剧本到分集镜头，角色与场景保持一致', 'bento-drama', 'warm')}
    ${bentoCard('/?mode=ai', '自由创作', '单张图、单个镜头，从文字或参考图开始', 'bento-free', 'cyan')}
    ${bentoCard('/books', '书籍改编', '选择原文与章节，保留证据可追溯的改编来源', 'bento-books', 'blue',
      '<div class="inspiration-items"><div class="mini"><span>热门技能</span>三视图角色设定</div><div class="mini"><span>风格模板</span>国风水墨动态漫</div><div class="mini"><span>灵感</span>反转短剧开场</div></div>')}
  </nav>`;
  return `<div class="page hero"><h1 id="creation-title">今天，想拍什么故事？</h1>
    <nav class="seg creation-modes" aria-label="创作方式"><a class="seg-item" href="/projects/import-script" aria-label="导入剧本：上传我的剧本"${importing ? ' aria-current="page" data-active' : ''}>上传我的剧本</a><a class="seg-item" href="/?mode=ai"${!importing ? ' aria-current="page" data-active' : ''}>AI 生成剧本</a></nav>
    <form class="composer creation-form" action="${importing ? '/projects/import-script' : '/projects/compose'}" method="post">
    ${importing ? `<label class="script-drop" data-script-drop>${glyph('upload')}<span>上传剧本</span><small>TXT / Markdown</small><input type="file" accept=".txt,.md,.markdown,text/plain,text/markdown" aria-label="上传剧本"></label>
      <label class="composer-body"><span>剧本正文</span><textarea name="body" required maxlength="100000" rows="5" placeholder="粘贴剧本"></textarea></label><p data-script-status role="status" hidden></p>`
      : '<label class="composer-body"><span>故事构想</span><textarea name="idea" maxlength="8000" rows="4" placeholder="贴一段小说、一句创意，或写下故事设定、人物或开场…"></textarea></label>'}
    <div class="composer-footer"><label class="project-name">项目名称<input name="name" placeholder="未命名短剧" maxlength="120" required></label>
    ${creationFields()}<button class="primary">${importing ? '导入草稿' : '开始创作'} ${glyph('arrow')}</button></div></form>
    <p class="hero-hint">一句话起步，系统先拆解制作需求卡，确认后再进入生产 · 不会在未确认时扣费</p></div>${shortcuts}${importing ? '<script type="module" src="/composer.js"></script>' : ''}`;
}

export function projectsView(identity: Identity, items: Project[], page: number, hasNext: boolean, featured: Project[] = [], view?: 'featured', mode: 'import' | 'ai' = 'import') {
  const canCreate = identity.role === 'owner' || identity.role === 'editor';
  const featuredMode = view === 'featured';
  const listed = featuredMode ? featured : items;
  const cards = (projects: Project[]) => projects.map((project) => {
    const status = statuses[project.status] ?? project.status;
    const tone = project.status === 'completed' ? 'success' : project.status === 'in_production' ? 'accent' : project.status === 'preparing' ? 'warn' : 'muted';
    return `<a class="project-card" href="/projects/${encodeURIComponent(project.id)}">
      <div class="project-cover"><div class="art">${coverArt(project.id + project.name, 'wide')}</div><div class="scrim"></div>
        <div class="title">${escapeHtml(project.name)}</div><div class="status">${badge(status, tone)}</div></div>
      <div class="project-meta"><div class="row"><span>${escapeHtml(kinds[project.source_kind] ?? project.source_kind)} · ${project.planned_episodes} 集 · ${escapeHtml(project.aspect_ratio)}</span>${project.featured ? badge('精选', 'accent') : ''}</div>
      ${progressBar(progress[project.status] ?? 12)}
      <div class="row"><span>${escapeHtml(status)} · 按最近编辑排序</span><span class="accent">继续制作 →</span></div></div></a>`;
  }).join('');
  return frame('项目', `${canCreate ? creationComposer(mode) : ''}
    <section id="projects" class="page home-projects">${sectionHead('继续创作', `${listed.length} 个项目 · 按最近编辑排序`,
      `<nav class="seg project-tabs" aria-label="项目分类"><a class="seg-item" href="/#projects"${!featuredMode ? ' aria-current="page" data-active' : ''}>我的项目</a><a class="seg-item" href="/?view=featured#projects"${featuredMode ? ' aria-current="page" data-active' : ''}>精选项目</a></nav>${canCreate ? '<a class="btn btn-ghost btn-sm" href="/projects/new">新建项目</a>' : ''}`)}
    ${listed.length ? `<div class="project-grid" aria-label="项目列表">${cards(listed)}</div>` : `<div class="empty-state"><p>暂无项目</p>${canCreate ? '<a class="btn btn-primary" href="/projects/new">创建第一个项目</a>' : ''}</div>`}
    ${page > 1 || hasNext ? `<nav class="pagination" aria-label="分页">${page > 1 ? `<a class="btn btn-ghost btn-sm" href="/?page=${page - 1}">上一页</a>` : ''}${hasNext ? `<a class="btn btn-ghost btn-sm" href="/?page=${page + 1}">下一页</a>` : ''}</nav>` : ''}
    </section>`, identity, 'project-index');
}

export function newProjectView(identity: Identity, message?: string) {
  return frame('新建项目', `<div class="page form-page"><a class="back" href="/">← 返回项目</a>
    <section class="form-view">${panelTitle('新建项目', '为故事起一个名字，随后进入写作与分镜生产')}${alert(message)}
    <form class="fields" action="/projects" method="post"><label>项目名称<input name="name" maxlength="120" required></label><button class="primary">创建项目</button></form>
    <nav class="pagination" aria-label="其他项目来源"><a class="btn btn-ghost btn-sm" href="/projects/import-script">导入剧本</a><a class="btn btn-ghost btn-sm" href="/books">从书籍改编</a></nav></section></div>`, identity);
}

export function projectView(project: Project, sourcePanel = '', canFeature = false) {
  const id = encodeURIComponent(project.id);
  const facts = `<div class="field-grid">${[
    ['来源', kinds[project.source_kind] ?? project.source_kind],
    ['状态', statuses[project.status] ?? project.status],
    ['画幅', project.aspect_ratio],
    ['计划集数', String(project.planned_episodes)],
  ].map(([label, value]) => `<div class="field"><label>${label}</label><div class="field-value">${escapeHtml(value)}</div></div>`).join('')}</div>`;
  return `<a class="back" href="/">返回项目</a><div class="panel-title"><div><h1>${escapeHtml(project.name)}</h1><p>项目概览 · 单一数据源，上游变更只标记不覆盖下游结果</p></div>
    <div class="panel-actions"><a class="btn btn-primary" href="/projects/${id}/writing">进入写作 ${glyph('arrow')}</a>
    ${canFeature ? `<form method="post" action="/projects/${id}/featured"><button class="btn btn-ghost" name="featured" value="${project.featured ? 'off' : 'on'}">${project.featured ? '移出精选' : '设为精选'}</button></form>` : ''}</div></div>
    ${facts}${sourcePanel ? `<section class="source-panel">${sourcePanel}</section>` : ''}
    ${noticeBar('从剧本、资产到成片，每一步都保留版本与来源记录；生成前会展示费用明细。')}`;
}

export function problemView(message: string, identity?: Identity) {
  return frame(message, `<div class="page form-page"><div class="empty-state"><h1>${escapeHtml(message)}</h1><a class="btn btn-primary" href="/">返回工作台</a></div></div>`, identity);
}
