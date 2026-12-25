/* 原型对齐的共享视觉组件：令牌、电影感封面、徽章、分段控件、面板标题与清单项 */

export function escapeHtml(value: string) {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return value.replace(/[&<>"']/g, (character) => entities[character]);
}

export type Tone = 'accent' | 'warn' | 'danger' | 'success' | 'muted';

export function badge(label: string, tone: Tone = 'muted') {
  return `<span class="badge${tone === 'muted' ? '' : ` badge-${tone}`}">${escapeHtml(label)}</span>`;
}

export function chip(label: string, active = false) {
  return `<span class="chip"${active ? ' data-active' : ''}>${escapeHtml(label)}</span>`;
}

export function panelTitle(title: string, subtitle: string, actions = '') {
  return `<div class="panel-title"><div><h2>${escapeHtml(title)}</h2>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}</div>${actions ? `<div class="panel-actions">${actions}</div>` : ''}</div>`;
}

export function sectionHead(title: string, meta = '', actions = '') {
  return `<div class="section-head"><h2>${escapeHtml(title)}</h2>${meta ? `<span>${escapeHtml(meta)}</span>` : ''}${actions}</div>`;
}

export function galleryHead(title: string, subtitle: string, extra = '') {
  return `<div class="page gallery-head"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p>${extra}</div>`;
}

export function noticeBar(text: string, action = '') {
  return `<div class="notice-bar"><span>${escapeHtml(text)}</span><span class="spacer"></span>${action}</div>`;
}

export function emptyState(text: string, action = '') {
  return `<div class="empty-state"><p>${escapeHtml(text)}</p>${action}</div>`;
}

export function progressBar(percent: number) {
  const width = Math.max(0, Math.min(100, Math.round(percent)));
  return `<div class="progress"><i style="width:${width}%"></i></div>`;
}

export function checkRow(state: 'ok' | 'warn' | 'miss', text: string, description = '') {
  return `<div class="check-row"><span class="state ${state}" aria-hidden="true"></span><span>${escapeHtml(text)}</span>${description ? `<span class="desc">${escapeHtml(description)}</span>` : ''}</div>`;
}

export function segNav(items: [string, string, boolean][], label = '分类') {
  return `<nav class="seg" aria-label="${escapeHtml(label)}">${items.map(([text, href, active]) =>
    `<a class="seg-item" href="${href}"${active ? ' aria-current="page" data-active' : ''}>${escapeHtml(text)}</a>`).join('')}</nav>`;
}

const palettes = {
  warm: { from: '#332318', to: '#0d0c0b', glow: '#ffa854', line: '#14100d' },
  cyan: { from: '#0d2229', to: '#0a0d13', glow: '#0abccf', line: '#0a1618' },
  violet: { from: '#1a1830', to: '#0b0c12', glow: '#6734e0', line: '#0d0c18' },
  blue: { from: '#17142a', to: '#0b0e14', glow: '#4a6dff', line: '#0b0e14' },
  emerald: { from: '#1c2420', to: '#0c0c0e', glow: '#00efb3', line: '#0a1614' },
} as const;
const toneNames = Object.keys(palettes) as (keyof typeof palettes)[];
let artSequence = 0;

function hash(seed: string) {
  let value = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    value ^= seed.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

/** 生成与原型一致的电影感 SVG 封面，按种子稳定选择色板与构图 */
export function coverArt(seed: string, variant: 'wide' | 'portrait' | 'tile' = 'wide', chosen?: keyof typeof palettes) {
  const value = hash(seed);
  const tone = chosen ?? toneNames[value % toneNames.length];
  const palette = palettes[tone];
  const id = `art-${++artSequence}`;
  const cx = 28 + (value >>> 4) % 46;
  const cy = 24 + (value >>> 9) % 32;
  if (variant === 'portrait') {
    return `<svg viewBox="0 0 240 320" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs><linearGradient id="${id}-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${palette.from}"/><stop offset="1" stop-color="${palette.to}"/></linearGradient>
      <radialGradient id="${id}-l" cx=".5" cy=".34" r=".55"><stop offset="0" stop-color="${palette.glow}" stop-opacity=".34"/><stop offset="1" stop-color="${palette.glow}" stop-opacity="0"/></radialGradient></defs>
      <rect width="240" height="320" fill="url(#${id}-g)"/><rect width="240" height="320" fill="url(#${id}-l)"/>
      <circle cx="120" cy="116" r="46" fill="${palette.glow}" opacity=".16"/>
      <path d="M34 320 Q120 198 206 320Z" fill="${palette.line}" opacity=".92"/>
    </svg>`;
  }
  const width = variant === 'tile' ? 427 : 420;
  const height = variant === 'tile' ? 240 : 236;
  const buildingX = 40 + ((value >>> 14) % 180);
  return `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><linearGradient id="${id}-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${palette.from}"/><stop offset="1" stop-color="${palette.to}"/></linearGradient>
    <radialGradient id="${id}-l" cx=".${Math.max(10, cx)}" cy=".${Math.max(10, cy)}" r=".55"><stop offset="0" stop-color="${palette.glow}" stop-opacity=".46"/><stop offset="1" stop-color="${palette.glow}" stop-opacity="0"/></radialGradient></defs>
    <rect width="${width}" height="${height}" fill="url(#${id}-g)"/><rect width="${width}" height="${height}" fill="url(#${id}-l)"/>
    <rect x="${buildingX}" y="${48 + (value >>> 19) % 24}" width="48" height="112" rx="4" fill="${palette.glow}" opacity=".14"/>
    <rect x="${buildingX + 10}" y="${62 + (value >>> 19) % 24}" width="28" height="56" rx="2" fill="${palette.glow}" opacity=".18"/>
    <circle cx="${width - buildingX}" cy="${64 + (value >>> 7) % 36}" r="32" fill="${palette.glow}" opacity=".13"/>
    <path d="M0 ${height - 46} L${width} ${height - 70} L${width} ${height} L0 ${height}Z" fill="${palette.line}" opacity=".9"/>
  </svg>`;
}

/** 顶栏、弹层等通用图标 */
export function glyph(name: 'film' | 'grid' | 'book' | 'users' | 'upload' | 'arrow' | 'theme' | 'spark') {
  const paths = {
    film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16m10-16v16M3 9h4m-4 6h4m10-6h4m-4 6h4"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    book: '<path d="M4 19V5a2 2 0 0 1 2-2h14v17H6a2 2 0 0 1 0-4h14M8 7h8"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2m1-15a3 3 0 0 1 0 6m2 2a5 5 0 0 1 3 5v2"/>',
    upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
    arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
    theme: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none"/>',
    spark: '<path d="M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7z"/>',
  };
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}
