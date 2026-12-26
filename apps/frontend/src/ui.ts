import { html, t } from './i18n.js';
/** 全局 UI 反馈：Toast 与弹窗容器。 */
import { esc } from './format.js';
import type { ModalSpec } from './types.js';
import { EXTRA } from './views-extra.js';

const toastEl = document.getElementById('toast');
const toastText = document.getElementById('toastText');
const modalRoot = document.getElementById('modalRoot');
let toastTimer: ReturnType<typeof setTimeout> | undefined;

export function toast(msg: string): void {
  if (!toastText || !toastEl) return;
  toastText.textContent = t(msg);
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
}

export function openModal(kind: string, payload?: unknown): void {
  if (!modalRoot) return;
  const spec: ModalSpec | null = EXTRA.modal(kind, payload);
  if (!spec) return;
  modalRoot.innerHTML = html`<div class="modal-backdrop" data-action="backdrop"><div class="modal${spec.wide ? ' wide' : ''}" role="dialog" aria-modal="true">
    <header><h2>${esc(t(spec.title))}</h2><button class="icon-btn" data-action="close-modal" aria-label="关闭">✕</button></header>
    <div class="modal-body">${spec.body}</div><footer>${spec.footer}</footer></div></div>`;
}

export function closeModal(): void {
  if (modalRoot) modalRoot.innerHTML = '';
}
