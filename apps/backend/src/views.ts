import type { Identity } from './accounts.js';
import type { Project } from './projects.js';
import { creationFields } from './creation.js';

export function escapeHtml(value: string) {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return value.replace(/[&<>"']/g, (character) => entities[character]);
}

const kinds: Record<string, string> = { original: '自由创作', script_import: '剧本导入', book_adaptation: '书籍改编' };
const statuses: Record<string, string> = { draft: '草稿', preparing: '筹备中', in_production: '制作中', completed: '已完成', archived: '已归档' };

export function frame(title: string, body: string, identity?: Identity, layout = '') {
  const hub = identity && layout.startsWith('project-index');
  const account = identity ? `<div class="account"><span>${escapeHtml(identity.email)}</span><form action="/logout" method="post"><button class="secondary">退出</button></form></div>` : '';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} · 剧场工作台</title><link rel="stylesheet" href="/story.css"></head>
    <body class="${layout}">${layout === 'login' ? '' : `<header class="top"><nav aria-label="主导航"><div class="nav-links"><a class="brand" href="/"><span class="brand-mark" aria-hidden="true">${glyph('film')}</span>剧场工作台</a>${identity && !hub && !layout.startsWith('studio') ? '<a href="/">项目</a><a href="/books">书库</a><a href="/team">工作区</a>' : ''}</div>${account}</nav></header>`}
    ${hub ? `<nav class="hub-rail" aria-label="工作台"><a href="/" aria-current="page">${glyph('film')}<span>短剧</span></a><a href="/#projects">${glyph('grid')}<span>项目</span></a><a href="/books">${glyph('book')}<span>书库</span></a><a href="/team">${glyph('users')}<span>工作区</span></a></nav>` : ''}
    <main>${body}</main></body></html>`;
}

export function glyph(name: 'film' | 'grid' | 'book' | 'users' | 'upload' | 'arrow') {
  const paths = { film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16m10-16v16M3 9h4m-4 6h4m10-6h4m-4 6h4"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    book: '<path d="M4 19V5a2 2 0 0 1 2-2h14v17H6a2 2 0 0 1 0-4h14M8 7h8"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2m1-15a3 3 0 0 1 0 6m2 2a5 5 0 0 1 3 5v2"/>',
    upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>', arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>' };
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}

export function alert(message?: string) {
  return message ? `<p role="alert">${escapeHtml(message)}</p>` : '';
}

export function loginView(message?: string) {
  return frame('登录', `<div class="login-art"><img src="/studio-login.webp" alt=""><div class="login-wordmark"><span class="brand-mark">${glyph('film')}</span>剧场工作台</div></div>
    <div class="login-side"><section class="form-view login-panel"><span class="brand-mark">${glyph('film')}</span><h1>登录剧场工作台</h1>${alert(message)}<form class="fields" action="/login" method="post">
    <label>邮箱<input type="email" name="email" autocomplete="username" maxlength="254" required></label>
    <label>密码<input type="password" name="password" autocomplete="current-password" maxlength="256" required></label>
    <button class="primary">登录 ${glyph('arrow')}</button></form></section></div>`, undefined, 'login');
}

export function creationComposer(mode: 'ai' | 'import') {
  const importing = mode === 'import';
  return `<section class="creation" aria-labelledby="creation-title"><h1 id="creation-title">创作短剧</h1>
    <nav class="creation-modes" aria-label="创作方式"><a href="/projects/import-script"${importing ? ' aria-current="page"' : ''}>导入剧本</a><a href="/"${!importing ? ' aria-current="page"' : ''}>AI 生成剧本</a></nav>
    <form class="creation-form" action="${importing ? '/projects/import-script' : '/projects/compose'}" method="post">
    ${importing ? `<label class="script-drop" data-script-drop>${glyph('upload')}<span>上传剧本</span><small>TXT / Markdown</small><input type="file" accept=".txt,.md,.markdown,text/plain,text/markdown" aria-label="上传剧本"></label>
      <label class="composer-body"><span>剧本正文</span><textarea name="body" required maxlength="100000" rows="5" placeholder="粘贴剧本"></textarea></label><p data-script-status role="status" hidden></p>`
      : '<label class="composer-body"><span>故事构想</span><textarea name="idea" maxlength="8000" rows="5" placeholder="写下故事设定、人物或开场"></textarea></label>'}
    <div class="composer-footer"><label class="project-name">项目名称<input name="name" placeholder="未命名短剧" maxlength="120" required></label>
    ${creationFields()}<button class="primary">${importing ? '导入草稿' : '开始创作'} ${glyph('arrow')}</button></div></form></section>${importing ? '<script type="module" src="/composer.js"></script>' : ''}`;
}

export function projectsView(identity: Identity, items: Project[], page: number, hasNext: boolean, featured: Project[] = [], view?: 'featured') {
  const cards = (projects: Project[]) => projects.map((project) => `<a class="project-tile" href="/projects/${encodeURIComponent(project.id)}"><div class="project-tile-art">${glyph('film')}<span>${escapeHtml(project.aspect_ratio)}</span></div><div class="project-tile-details"><strong>${escapeHtml(project.name)}</strong><small>${escapeHtml(statuses[project.status] ?? project.status)} · ${project.planned_episodes} 集</small></div></a>`).join('');
  const canCreate = identity.role === 'owner' || identity.role === 'editor';
  const featuredMode = view === 'featured';
  const listed = featuredMode ? featured : items;
  return frame('项目', `${canCreate ? creationComposer('ai') : ''}
    <section id="projects"><div class="heading project-heading"><nav class="project-tabs" aria-label="项目分类"><a href="/#projects"${!featuredMode ? ' aria-current="page"' : ''}>我的项目</a><a href="/?view=featured#projects"${featuredMode ? ' aria-current="page"' : ''}>精选项目</a></nav>${canCreate ? '<a class="secondary" href="/projects/new">新建项目</a>' : ''}</div>
    ${listed.length ? `<div class="project-grid" aria-label="项目列表">${cards(listed)}</div>` : `<p class="empty">${featuredMode ? '暂无精选项目' : '暂无项目'}</p>`}
    ${page > 1 || hasNext ? `<nav class="pagination" aria-label="分页">${page > 1 ? `<a href="/?page=${page - 1}">上一页</a>` : ''}${hasNext ? `<a href="/?page=${page + 1}">下一页</a>` : ''}</nav>` : ''}
    </section>`, identity, 'project-index');
}

export function newProjectView(identity: Identity, message?: string) {
  return frame('新建项目', `<a class="back" href="/">返回项目</a><section class="form-view"><h1>新建项目</h1>${alert(message)}<form class="fields" action="/projects" method="post">
    <label>项目名称<input name="name" maxlength="120" required></label><button class="primary">创建项目</button></form>
    <nav class="pagination" aria-label="其他项目来源"><a href="/projects/import-script">导入剧本</a><a href="/books">从书籍改编</a></nav></section>`, identity);
}

export function projectView(project: Project, sourcePanel = '', canFeature = false) {
  return `<a class="back" href="/">返回项目</a><h1>${escapeHtml(project.name)}</h1><dl class="details">
    <div><dt>来源</dt><dd>${escapeHtml(kinds[project.source_kind] ?? project.source_kind)}</dd></div>
    <div><dt>状态</dt><dd>${escapeHtml(statuses[project.status] ?? project.status)}</dd></div><div><dt>画幅</dt><dd>${escapeHtml(project.aspect_ratio)}</dd></div><div><dt>计划集数</dt><dd>${project.planned_episodes}</dd></div></dl>
    <div class="actions"><a class="primary" href="/projects/${encodeURIComponent(project.id)}/writing">进入写作</a>${canFeature ? `<form method="post" action="/projects/${encodeURIComponent(project.id)}/featured"><button class="secondary" name="featured" value="${project.featured ? 'off' : 'on'}">${project.featured ? '移出精选' : '设为精选'}</button></form>` : ''}</div>${sourcePanel}`;
}

export function problemView(message: string, identity?: Identity) {
  return frame(message, `<h1>${escapeHtml(message)}</h1><a class="back" href="/">返回工作台</a>`, identity);
}
