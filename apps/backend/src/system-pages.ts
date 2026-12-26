import { escapeHtml as e } from './html.js';
import { uiText, type UiLocale } from './ui-locale.js';

const loginErrors = {
  rateLimit: ['尝试过于频繁，请稍后再试', 'Too many attempts. Try again later.'],
  invalidInput: ['请输入有效的邮箱和密码', 'Enter a valid email and password.'],
  invalidCredentials: ['邮箱或密码不正确', 'The email or password is incorrect.'],
} as const;

function document(locale: UiLocale, title: string, body: string) {
  return `<!doctype html><html lang="${locale}" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(title)} · ${uiText(locale, '漫剧工坊', 'Manju Studio')}</title><link rel="stylesheet" href="/app.css"></head><body>${body}</body></html>`;
}

export function loginView(locale: UiLocale, error?: keyof typeof loginErrors) {
  const text = (zh: string, en: string) => uiText(locale, zh, en);
  const other = locale === 'en' ? 'zh-CN' : 'en';
  const message = error && text(loginErrors[error][0], loginErrors[error][1]);
  return document(locale, text('登录', 'Sign in'), `<main class="login-shell"><div class="login-art"><img src="/assets/studio-login.webp" alt=""><div class="login-wordmark"><span class="brand-mark">漫</span>${text('漫剧工坊 <small>MANJU STUDIO</small>', 'Manju Studio')}</div></div>
    <div class="login-side"><section class="login-panel"><a class="btn btn-ghost btn-sm login-language" href="/login?lang=${other}" lang="${other}" hreflang="${other}">${text('English', '简体中文')}</a><h1>${text('登录剧场工作台', 'Sign in to the workbench')}</h1><p class="sub">${text('把一句创意，拍成一部完整的漫剧', 'Take a story from concept to final cut.')}</p>${message ? `<p class="form-alert" role="alert">${e(message)}</p>` : ''}<form class="fields" action="/login" method="post">
    <label>${text('邮箱', 'Email')}<input type="email" name="email" autocomplete="username" maxlength="254" required></label>
    <label>${text('密码', 'Password')}<input type="password" name="password" autocomplete="current-password" maxlength="256" required></label>
    <button class="btn btn-primary">${text('登录', 'Sign in')}</button></form></section></div></main>`);
}

const problems: Partial<Record<number, string>> = {
  400: 'Check the request and try again.',
  401: 'Sign in to continue.',
  403: 'You do not have permission to perform this action.',
  404: 'The requested page or file could not be found.',
  409: 'The data has changed. Refresh and try again.',
  413: 'The request exceeds the upload limit.',
  415: 'The file or request format is unsupported.',
  503: 'The service is temporarily unavailable. Try again later.',
};

export function problemView(status: number, message: string, locale: UiLocale) {
  const title = uiText(locale, '请求未完成', 'Request unsuccessful');
  const detail = uiText(locale, message, problems[status] ?? 'The request failed. Try again later.');
  return document(locale, title, `<main class="page"><h1>${e(title)}</h1><p role="alert">${e(detail)}</p><a class="btn btn-primary" href="/">${uiText(locale, '返回工作台', 'Back to workbench')}</a></main>`);
}
