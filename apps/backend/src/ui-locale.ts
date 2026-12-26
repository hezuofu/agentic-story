import type { Request, Response } from 'express';

export type UiLocale = 'zh-CN' | 'en';

export function uiLocale(request: Request): UiLocale {
  const preference = request.get('cookie')?.match(/(?:^|;\s*)story_locale=(en|zh-CN)(?:;|$)/)?.[1];
  return preference === 'en' ? 'en' : 'zh-CN';
}

export function rememberUiLocale(response: Response, locale: UiLocale, secure: boolean) {
  response.cookie('story_locale', locale, { path: '/', sameSite: 'lax', secure, maxAge: 365 * 24 * 60 * 60 * 1000 });
}

export const uiText = (locale: UiLocale, chinese: string, english: string) => locale === 'en' ? english : chinese;
