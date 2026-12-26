/** 视图格式化纯函数：转义、徽标、封面图与积分读取。 */
import { M } from './store.js';
import { t } from './i18n.js';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = (v: unknown): string => String(v ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

export const badge = (label: string, tone = ''): string =>
  `<span class="badge${tone ? ` badge-${tone}` : ''}">${esc(t(label))}</span>`;

export const art = (seed: string, variant?: string): string => M().art(seed, variant);

export const credits = (): number => M().credits;
