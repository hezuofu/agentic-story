import type { Identity } from './accounts.js';
import type { Database } from './db.js';
import { badge, coverArt, emptyState, escapeHtml as e, galleryHead, noticeBar, segNav } from './ui.js';
import { frame } from './views.js';

const templates: [string, string, string, string, 'warm' | 'cyan' | 'blue' | 'violet' | 'emerald'][] = [
  ['治愈系街巷短剧', '5 集 · 9:16 · 24 镜', '/projects/import-script', '温暖光影与人物一致性，适合从剧本直接起步', 'warm'],
  ['角色三视图与表情集', '技能 · 资产一致性', '/projects/import-script', '锁定角色版本，跨镜头复用不漂移', 'cyan'],
  ['国风水墨动态漫', '风格模板 · 8 集', '/?mode=ai', '水墨留白与运镜转场，一键套用视觉风格', 'blue'],
  ['反转短剧开场', '风格模板 · 3 镜', '/?mode=ai', '三秒抓人的悬念结构，从一句创意生成', 'violet'],
  ['书籍改编工作流', '原文证据可追溯', '/books', '按章节拆解、修订留痕，改编来源可回溯', 'emerald'],
  ['悬疑夜景与雨夜光效', '特效 · 光影', '/?mode=ai', '冷暖对比与雨夜反射，统一场景氛围', 'blue'],
];

export function templatesView(identity: Identity) {
  const cards = templates.map(([title, meta, href, description, tone]) => `<a class="project-card" href="${href}">
    <div class="project-cover"><div class="art">${coverArt(title, 'wide', tone)}</div><div class="scrim"></div>
      <div class="title">${e(title)}</div><div class="status">${badge('一键 Remix', 'accent')}</div></div>
    <div class="project-meta"><div class="row"><span>${e(description)}</span></div>
      <div class="row"><span>${e(meta)}</span><span class="accent">用它创作 →</span></div></div></a>`).join('');
  return frame('模板与技能', `${galleryHead('模板与技能', '从成熟工作流起步，一键 Remix 到自己的故事',
    `<div class="tabs-wrap">${segNav([['全部', '/templates', true], ['剧情漫剧', '/projects/import-script', false], ['角色设定', '/projects/import-script', false], ['书籍改编', '/books', false]])}</div>`)}
    <div class="template-grid page">${cards}</div>`, identity);
}

export async function assetsView(db: Database, identity: Identity) {
  const { rows } = await db.query<{ id: string; name: string; description: string; kind: string; project_id: string; project_name: string }>(
    `SELECT en.id, en.name, en.description, en.kind, en.project_id, p.name AS project_name
     FROM story_production_entities en JOIN story_projects p ON (p.workspace_id, p.id) = (en.workspace_id, en.project_id)
     WHERE en.workspace_id = $1 ORDER BY p.name, en.kind, en.name LIMIT 60`, [identity.workspace_id]);
  const kinds: Record<string, string> = { character: '人物', location: '场景', prop: '道具', look: '外观' };
  const cards = rows.map((item) => `<a class="asset-card" href="/projects/${encodeURIComponent(item.project_id)}/production?kind=${encodeURIComponent(item.kind)}#entity-${encodeURIComponent(item.id)}">
    <div class="asset-cover"><div class="art">${coverArt(item.name + item.id, 'portrait')}</div><div class="scrim"></div>
      <div class="ver">${badge(kinds[item.kind] ?? item.kind, 'accent')}</div><div class="name">${e(item.name)}</div></div>
    <div class="asset-body"><p>${e(item.description)}</p><div class="slots"><span class="slot">${e(item.project_name)}</span></div></div></a>`).join('');
  return frame('资产库', `${galleryHead('资产库', '跨项目复用人物、场景、道具与音频，版本与引用关系一目了然')}
    <div class="page home-projects">${panelHead(rows.length)}${cards ? `<div class="asset-grid">${cards}</div>` : emptyState('暂无资产，先在项目中添加视觉资产')}
    ${noticeBar('镜头绑定具体资产版本，而非角色名；上游版本更新只标记影响，不自动覆盖。')}</div>`, identity);
}

function panelHead(count: number) {
  return `<div class="section-head"><h2>全部资产</h2><span>${count} 个资产 · 来自当前工作区</span></div>`;
}

export async function activityView(db: Database, identity: Identity) {
  const { rows } = await db.query<{ id: string | number; event: string; project_id: string; name: string; unread: boolean }>(`
    SELECT n.id, n.event, n.project_id, p.name, r.notification_id IS NULL AS unread
    FROM story_notifications n JOIN story_projects p ON p.workspace_id = n.workspace_id AND p.id = n.project_id
    LEFT JOIN story_notification_reads r ON r.notification_id = n.id AND r.user_id = $2
    WHERE n.workspace_id = $1 ORDER BY n.id DESC LIMIT 12`, [identity.workspace_id, identity.id]);
  const events: Record<string, string> = { 'generation.succeeded': '生成成功', 'generation.failed': '生成失败', 'generation.needs_review': '生成待对账',
    'export.succeeded': '导出成功', 'export.failed': '导出失败', 'script.draft_created': '剧本待审核',
    'bible.draft_created': '故事圣经待审核', 'outline.draft_created': '大纲待审核' };
  if (!rows.length) return '<p class="muted small">暂无进行中的任务</p>';
  return rows.map((item) => `<div class="task-item"><a href="/projects/${encodeURIComponent(item.project_id)}#project-tasks">
    <div class="row"><span>${e(item.name)} · ${e(events[item.event] ?? item.event)}</span>${badge(item.unread ? '未读' : '已读', item.unread ? 'accent' : 'muted')}</div>
    <div class="meta">任务编号 ${e(String(item.id))}</div><div class="task-bar"><i style="width:${item.unread ? '48' : '100'}%"></i></div></a></div>`).join('');
}
