import { escapeHtml as e } from './html.js';

function document(title: string, body: string) {
  return `<!doctype html><html lang="zh-CN" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(title)} · 漫剧工坊</title><link rel="stylesheet" href="/app.css"></head><body>${body}</body></html>`;
}

export function loginView(message?: string) {
  return document('登录', `<main class="login-shell"><div class="login-art"><img src="/assets/studio-login.webp" alt=""><div class="login-wordmark"><span class="brand-mark">漫</span>漫剧工坊 <small>MANJU STUDIO</small></div></div>
    <div class="login-side"><section class="login-panel"><h1>登录剧场工作台</h1><p class="sub">把一句创意，拍成一部完整的漫剧</p>${message ? `<p class="form-alert" role="alert">${e(message)}</p>` : ''}<form class="fields" action="/login" method="post">
    <label>邮箱<input type="email" name="email" autocomplete="username" maxlength="254" required></label>
    <label>密码<input type="password" name="password" autocomplete="current-password" maxlength="256" required></label>
    <button class="btn btn-primary">登录</button></form></section></div></main>`);
}

export function problemView(message: string) {
  return document('请求未完成', `<main class="page"><h1>请求未完成</h1><p role="alert">${e(message)}</p><a class="btn btn-primary" href="/">返回工作台</a></main>`);
}
