import { Router } from 'express';
import type { Identity } from './accounts.js';
import { escapeHtml as e } from './html.js';
import { uiLocale, uiText, type UiLocale } from './ui-locale.js';

/**
 * 正式 TS 前端宿主：
 * - GET / 返回 SPA 骨架，前端模块由 /static/main.js 加载；
 * - 旧 SSR 页面地址 302 到等价的 SPA hash 路由，保留项目 / 剧集上下文；
 * - 仅此文档允许 inline style（视图模板带内联布局），其余 CSP 指令保持收紧。
 */
const shellCsp = "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src 'self' data:; media-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

function shellHtml(locale: UiLocale, identity?: Identity) {
  const email = identity?.email ?? '';
  const avatar = email.trim().charAt(0).toUpperCase() || '墨';
  const t = (zh: string, en: string) => uiText(locale, zh, en);
  const other = locale === 'en' ? 'zh-CN' : 'en';
  return `<!doctype html>
<html lang="${locale}" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t('漫剧工坊 · 制作工作台', 'Manju Studio · Production Workbench')}</title>
<link rel="stylesheet" href="/app.css">
</head>
<body>
<div id="shell" class="shell">
  <aside class="rail" id="rail" aria-label="${t('主导航', 'Main navigation')}">
    <a class="rail-brand" href="#/home" title="${t('首页', 'Home')}"><span class="brand-p">P</span></a>
    <nav class="rail-nav" id="railNav"></nav>
    <div class="rail-foot">
      <button class="rail-btn" id="themeBtn" title="${t('切换明暗主题', 'Toggle theme')}" aria-label="${t('切换明暗主题', 'Toggle theme')}">◐</button>
      <button class="rail-btn" id="railHelp" title="${t('快捷键与说明', 'Help and shortcuts')}" aria-label="${t('说明', 'Help')}">?</button>
    </div>
  </aside>
  <div class="workspace">
    <header class="topbar pavo-topbar" id="topbar">
      <div class="topbar-left" id="topNav" aria-label="${t('页面快捷导航', 'Page shortcuts')}"></div>
      <div class="topbar-right">
        <button class="pill-btn" data-nav="credits" type="button" title="${t('积分商店', 'Credit store')}"><span class="store-ico">◈</span> ${t('积分商店', 'Credit Store')}</button>
        <button class="pill-btn" id="creditBtn" type="button" title="${t('积分明细', 'Credit details')}"><span class="spark-ico">✦</span><b class="num" id="creditNum">2,480</b></button>
        <button class="pill-btn" data-nav="upgrade" type="button">${t('升级', 'Upgrade')}</button>
        <details class="account-menu"><summary class="avatar" title="${e(email || t('账号', 'Account'))}" aria-label="${t('账号', 'Account')}">${e(avatar)}</summary>
          <div class="account-pop">
            <div class="account-email">${e(email)}</div>
            <button type="button" data-nav="account/credits">${t('积分', 'Credits')}</button>
            <button type="button" data-nav="account/subscription">${t('订阅管理', 'Subscription management')}</button>
            <button type="button" data-nav="upgrade">${t('升级套餐', 'Upgrade plan')}</button>
            <button type="button" data-nav="account">${t('账号', 'Account')}</button>
            <button type="button" data-nav="watermark">${t('AI 生成水印', 'AI-Generated Watermark')}</button>
            <button type="button" data-nav="settings">${t('设置', 'Settings')}</button>
            <button type="button" data-action="theme">${t('切换明暗主题', 'Toggle theme')}</button>
            <button type="button" data-locale="${other}" lang="${other}">${t('English', '简体中文')}</button>
            <form action="/logout" method="post"><button type="submit">${t('退出登录', 'Log out')}</button></form>
          </div>
        </details>
      </div>
    </header>
    <main id="app" class="app" data-role="${e(identity?.role ?? '')}"><div class="empty-state"><p>${t('正在加载工作台…', 'Loading workbench…')}</p></div></main>
  </div>
</div>
<div id="modalRoot"></div>
<aside class="drawer" id="taskDrawer" aria-label="${t('任务中心', 'Task center')}" hidden>
  <div class="drawer-head"><span>${t('生成任务', 'Generation tasks')}</span><button class="icon-btn" id="closeDrawer" aria-label="${t('关闭任务', 'Close tasks')}">✕</button></div>
  <div class="drawer-body" id="taskDrawerBody"></div>
</aside>
<div class="toast" id="toast" role="status" hidden><span class="dot-accent"></span><span id="toastText"></span></div>
<noscript><div class="empty-state"><p>${t('需要启用 JavaScript 才能使用漫剧工坊工作台。', 'Enable JavaScript to use the workbench.')}</p></div></noscript>
<script src="/vendor/i18next.js" defer></script>
<script type="module" src="/static/main.js"></script>
</body>
</html>`;
}

function projectHash(id: string, hash: string): string {
  let decoded = id;
  try { decoded = decodeURIComponent(id); } catch { /* 保留原始片段 */ }
  return `/?project=${encodeURIComponent(decoded)}${hash}`;
}

type AliasHandler = (match: RegExpExecArray) => string;

/** 旧 SSR 页面地址 → SPA hash 路由（顺序敏感：具体路径在前，项目根路径最后）。 */
const pageAliases: Array<[RegExp, AliasHandler]> = [
  [/^\/templates\/?$/, () => '/#/templates'],
  [/^\/assets\/?$/, () => '/#/assets'],
  [/^\/books(?:\/new)?\/?$/, () => '/#/books'],
  [/^\/books\/[^/]+\/?$/, () => '/#/books'],
  [/^\/team\/?$/, () => '/#/team'],
  [/^\/projects\/new\/?$/, () => '/#/creator/new'],
  [/^\/projects\/import-script\/?$/, () => '/#/creator/import'],
  [/^\/projects\/([^/]+)\/release\/?$/, (m) => projectHash(m[1], '#/studio/release')],
  [/^\/projects\/([^/]+)\/writing\/?$/, (m) => projectHash(m[1], '#/studio/outline')],
  [/^\/projects\/([^/]+)\/production\/episodes\/([^/]+)\/timeline\/?$/, (m) => projectHash(m[1], `#/studio/timeline/${m[2]}`)],
  [/^\/projects\/([^/]+)\/production\/episodes\/([^/]+)\/?$/, (m) => projectHash(m[1], `#/studio/board/${m[2]}`)],
  [/^\/projects\/([^/]+)\/production\/episodes\/?$/, (m) => projectHash(m[1], '#/studio/episodes')],
  [/^\/projects\/([^/]+)\/production\/?$/, (m) => projectHash(m[1], '#/studio/assets')],
  [/^\/projects\/([^/]+)\/media\/?$/, (m) => projectHash(m[1], '#/studio/media')],
  [/^\/projects\/([^/]+)\/files\/?$/, (m) => projectHash(m[1], '#/studio/files')],
  [/^\/projects\/([^/]+)\/?$/, (m) => projectHash(m[1], '#/studio/outline')],
];

export function appShellRoutes() {
  const router = Router();
  router.get(['/', '/index.html'], (request, response) => {
    response.set('Content-Security-Policy', shellCsp);
    response.set('Cache-Control', 'no-store');
    response.type('html').send(shellHtml(uiLocale(request), response.locals.identity));
  });
  // 旧 SSR 页面全部让位给 TS 前端：GET/HEAD 旧地址 302 到对应 SPA 路由。
  router.use((request, response, next) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') return next();
    if (request.path.startsWith('/api/') || request.path === '/login') return next();
    for (const [pattern, to] of pageAliases) {
      const match = new RegExp(pattern.source, 'i').exec(request.path);
      if (match) return response.redirect(302, to(match));
    }
    return next();
  });
  return router;
}
