import { messages } from './messages.js';
import type { i18n } from 'i18next';

export const locale = typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'zh-CN';

declare global {
  interface Window { i18next: i18n; }
}

const resources = Object.fromEntries(['zh-CN', 'en'].map((language, index) => [language, {
  translation: Object.fromEntries(messages.flatMap((pair) => [[pair[0], pair[index]], [pair[1], pair[index]]])),
}]));
const engine = typeof window === 'undefined' ? undefined : window.i18next.createInstance();
void engine?.init({ lng: locale, resources, fallbackLng: 'zh-CN', initAsync: false, keySeparator: false, nsSeparator: false });

export function t(message: string): string {
  return message ? engine?.t(message, { defaultValue: message }) ?? message : message;
}

export function languagePicker(): string {
  return `<select class="language-select" data-locale-select aria-label="${t('界面语言')}">
    <option value="zh-CN" lang="zh-CN"${locale === 'zh-CN' ? ' selected' : ''}>简体中文</option>
    <option value="en" lang="en"${locale === 'en' ? ' selected' : ''}>English</option>
  </select>`;
}

export function selectLocale(value: string | undefined): void {
  if ((value !== 'en' && value !== 'zh-CN') || value === locale) return;
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `story_locale=${value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  location.reload();
}

const attributes = new Set(['aria-label', 'title', 'placeholder', 'alt']);
const slot = /\uE000(\d+)\uE001/g;
const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const localizedTemplates = new WeakMap<TemplateStringsArray, string>();

export function msg(parts: TemplateStringsArray, ...values: unknown[]): string {
  const key = parts.join('{}');
  const translated = t(key);
  if ((translated.match(/\{\}/g)?.length ?? 0) !== values.length) {
    return parts.reduce((result, part, index) => index === 0 ? part : result + String(values[index - 1]) + part, '');
  }
  let index = 0;
  return translated.replace(/\{\}/g, () => String(values[index++]));
}

function translateFragment(fragment: string): string {
  const key = fragment.trim();
  const placeholders = [...key.matchAll(slot)].map((match) => match[0]);
  const pattern = key.replace(slot, '{}');
  const translated = t(pattern);
  if (translated === pattern || (translated.match(/\{\}/g)?.length ?? 0) !== placeholders.length) return fragment;
  let cursor = 0;
  const escaped = translated.replace(/[&<>"']/g, (character) => entities[character]);
  return fragment.replace(key, () => escaped.replace(/\{\}/g, () => placeholders[cursor++]));
}

// Translate source literals while interpolated markup and application data are still opaque.
function localizeTemplate(parts: TemplateStringsArray): string {
  const template = parts.reduce((result, part, index) => index === 0 ? part : `${result}\uE000${index - 1}\uE001${part}`, '');
  return template.replace(/(<[a-z!/][^<>]*>)|([^<>]+)/gi, (match: string, tag: string | undefined, text: string | undefined) => {
    if (text !== undefined) return translateFragment(text);
    const toast = /\bdata-action="toast"/.test(tag ?? '');
    return match.replace(/\b([a-z-]+)="([^"]*)"/gi, (attribute: string, name: string, value: string) => (
      attributes.has(name) || (name === 'data-value' && toast) ? `${name}="${translateFragment(value)}"` : attribute
    ));
  });
}

export function html(parts: TemplateStringsArray, ...values: unknown[]): string {
  let localized = localizedTemplates.get(parts);
  if (localized === undefined) {
    localized = localizeTemplate(parts);
    localizedTemplates.set(parts, localized);
  }
  return localized.replace(slot, (_match, index: string) => String(values[Number(index)]));
}

const numbers = new Intl.NumberFormat(locale);
export const formatNumber = (value: number): string => numbers.format(value);

export function requestError(message: string, status: number): string {
  const translated = t(message);
  if (locale !== 'en' || translated !== message || !/\p{Script=Han}/u.test(message)) return translated;
  const errors: Record<number, string> = {
    400: 'Check the submitted values and try again.',
    401: 'Sign in to continue.',
    402: 'There are not enough credits for this request.',
    403: 'You do not have permission to perform this action.',
    404: 'The requested resource was not found.',
    409: 'The data has changed or a prerequisite is missing. Refresh and try again.',
    413: 'The file exceeds the upload limit.',
    415: 'The file format is unsupported.',
    429: 'Too many requests. Try again later.',
    503: 'The service is temporarily unavailable. Try again later.',
  };
  return errors[status] ?? 'The request failed. Try again later.';
}
