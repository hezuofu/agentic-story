import { randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import type { mediaList } from './media.js';
import { entityKinds, type Board, type productionData } from './production.js';
import type { entityMedia, shotMedia } from './shot-media.js';
import { escapeHtml as e } from './views.js';
import { badge, coverArt } from './ui.js';

type Files = Awaited<ReturnType<typeof mediaList>>['assets'];
type Entities = Awaited<ReturnType<typeof productionData>>['entities'];
const labels = { image: '参考图', video: '视频', audio: '音频' } as const;
const accept = { image: 'image/png,image/jpeg,image/webp', video: 'video/mp4,video/webm', audio: 'audio/mpeg,audio/wav,audio/mp4,audio/ogg,.m4a' };
const statuses: Record<string, string> = { queued: '排队中', submitting: '提交中', running: '生成中', succeeded: '可采用', failed: '失败', cancelled: '已取消', needs_review: '待核对' };
const hidden = (name: string, value: string | number) => `<input type="hidden" name="${name}" value="${e(String(value))}">`;
const mediaUrl = (project: string, id: string, version: number) => `/projects/${encodeURIComponent(project)}/media/assets/${encodeURIComponent(id)}/${version}`;
const options = (files: Files) => files.map((file) => `<option value="${e(file.id)}:${file.version}">${e(file.name)} · v${file.version}</option>`).join('');

export function shotPreviewDialog() {
  return `<dialog id="shot-preview" class="modal" aria-labelledby="shot-preview-title"><header>
    <h2 id="shot-preview-title"></h2><button class="secondary preview-icon" type="button" data-close aria-label="关闭预览" title="关闭预览" autofocus>×</button></header>
    <div class="preview-media" data-media></div><p class="studio-muted" data-error role="status" hidden>素材加载失败</p>
    <footer><div class="actions"><button class="secondary preview-icon" type="button" data-prev aria-label="上一版本" title="上一版本">←</button>
    <span data-version aria-live="polite"></span><button class="secondary preview-icon" type="button" data-next aria-label="下一版本" title="下一版本">→</button></div>
    <div class="actions"><a class="secondary" data-download download>下载素材</a><button class="primary" type="submit" data-adopt hidden>采用此版本</button></div></footer></dialog>`;
}

export function assetCards(project: string, entities: Entities, candidates: Awaited<ReturnType<typeof entityMedia>>, files: Files, role: Identity['role'], category?: keyof typeof entityKinds) {
  if (!entities.length) return `<p class="empty">暂无${category ? entityKinds[category] : '资产'}</p>`;
  const root = `/projects/${encodeURIComponent(project)}/production/entities`;
  const images = files.filter((file) => file.kind === 'image');
  const returnTo = category ? hidden('category', category) : '';
  return Object.entries(entityKinds).map(([kind, label]) => {
    const entries = entities.filter((item) => item.kind === kind);
    if (!entries.length) return '';
    return `<section><h2>${label}</h2><div class="asset-grid">${entries.map((item) => {
      const action = `${root}/${encodeURIComponent(item.id)}/media`;
      const versions = candidates.filter((candidate) => candidate.entity_id === item.id);
      const current = versions.find((candidate) => candidate.adopted);
      return `<article class="asset-card" id="entity-${e(item.id)}"><div class="asset-cover">
        ${current ? `<img loading="lazy" src="${mediaUrl(project, current.asset_id, current.asset_version)}" alt="${e(item.name)}">` : `<div class="art">${coverArt(item.name + item.id, 'portrait')}</div>`}
        <div class="scrim"></div><div class="ver">${current ? badge(`v${current.asset_version} · 已采用`, 'accent') : badge('待采用', 'warn')}</div>
        <div class="name">${e(item.name)}</div></div>
        <div class="asset-body"><p>${e(item.description)}</p><div class="slots"><span class="slot">${label}</span><span class="slot">${versions.length} 个版本</span></div>
        <details><summary>候选版本 (${versions.length})</summary>
        ${versions.map((file) => `<div class="actions"><a href="${mediaUrl(project, file.asset_id, file.asset_version)}">${e(file.name)} · v${file.asset_version}</a>${file.adopted ? '<span>已采用</span>' : ['owner', 'reviewer'].includes(role) ? `<form method="post" action="${action}">${returnTo}${hidden('asset', `${file.asset_id}:${file.asset_version}`)}<button class="secondary" name="intent" value="adopt">采用</button></form>` : ''}</div>`).join('')}
        ${['owner', 'editor'].includes(role) && images.length ? `<form class="fields" method="post" action="${action}">${returnTo}<label>候选图片<select name="asset">${options(images)}</select></label><button class="secondary" name="intent" value="link">添加候选</button></form>` : ''}</details></div></article>`;
    }).join('')}</div></section>`;
  }).join('');
}

export function shotRows({ here, project, board, media, files, entities, role, adopted, models }: {
  here: string; project: string; board: Board; media: Awaited<ReturnType<typeof shotMedia>>; files: Files;
  entities: Entities; role: Identity['role']; adopted: boolean; models: Partial<Record<keyof typeof labels, string>>;
}) {
  const canEdit = ['owner', 'editor'].includes(role);
  const canReview = ['owner', 'reviewer'].includes(role);
  const modelKinds = (Object.keys(labels) as (keyof typeof labels)[]).filter((kind) => models[kind]);
  const configured = adopted && canEdit && modelKinds.length > 0;
  const generate = (shot?: number) => {
    const batch = shot === undefined;
    const buttons = modelKinds.map((kind) => `<button class="secondary" name="kind" value="${kind}">${batch ? '批量' : ''}生成${batch && kind === 'image' ? '图片' : labels[kind]}</button>`).join('');
    return `<form id="${batch ? 'batch-generation' : `generation-${shot}`}" class="actions${batch ? ' production-toolbar' : ''}" method="post" action="${here}/generation">${hidden('board', board.id)}${hidden('key', randomUUID())}${batch ? '<label class="check" hidden id="batch-select-all"><input type="checkbox">全选镜头</label><output id="batch-selection" aria-live="polite">未选中镜头</output>' : hidden('shots', shot)}${buttons}</form>`;
  };
  let index = 0;
  const full = board.scenes.reduce((sum, scene) => sum + scene.shots.length, 0) >= 250;
  const structure = `${here}/shot-structure`;
  const parent = hidden('parent', board.id);
  return `${configured ? generate() : adopted && canEdit ? '<p role="status">媒体模型未配置</p>' : ''}${board.scenes.map((scene, sceneIndex) => `<section class="shot-scene"><h3>${e(scene.title)}</h3>
    ${canEdit ? full ? '<p class="studio-muted">已达 250 镜上限</p>' : `<details class="chapter"><summary>新增镜头</summary><form method="post" class="fields" action="${structure}">
    ${parent}${hidden('scene', sceneIndex)}<label>画面描述<textarea name="description" maxlength="4000" required></textarea></label>
    <label>时长（秒）<input name="seconds" type="number" min="1" max="60" step="any" value="5" required></label>
    <button class="secondary" name="action" value="add">新增并保存为草稿</button></form></details>` : ''}${scene.shots.map((shot, local) => {
    const number = index++;
    const adopt = (kind: keyof typeof labels, choice: string) => {
      const active = media.adopted.find((file) => file.shot_index === number && file.kind === kind);
      return `${hidden('board', board.id)}${hidden('shot', number)}${hidden('expected', active ? `${active.asset_id}:${active.asset_version}` : '')}${choice}`;
    };
    const panel = (kind: keyof typeof labels) => {
      const current = media.adopted.find((file) => file.shot_index === number && file.kind === kind);
      const src = current ? mediaUrl(project, current.asset_id, current.asset_version) : '';
      const jobs = media.jobs.filter((job) => job.shot_index === number && job.kind === kind);
      const local = files.filter((file) => file.kind === kind);
      const uploaded = media.candidates.filter((file) => file.shot_index === number && file.kind === kind);
      const title = `镜头 ${number + 1} · ${labels[kind]}`;
      const link = (href: string, content: string, version: string, form?: string) => `<a href="${href}" data-shot-preview="${kind}" data-title="${title}" data-version="${version}"${form ? ` data-adopt-form="${form}"` : ''}>${content}</a>`;
      const preview = !src ? '<div class="media-empty">未采用</div>' : kind === 'image'
        ? link(src, `<img loading="lazy" src="${src}" alt="镜头 ${number + 1} 参考图">`, '已采用')
        : `<${kind} controls preload="none" src="${src}"></${kind}>`;
      const uploader = adopted && canEdit ? `<details class="shot-upload"><summary>上传${labels[kind]}</summary>
        <form class="fields" data-media-upload action="/api${here}/shot-candidates?board=${encodeURIComponent(board.id)}&amp;shot=${number}&amp;kind=${kind}" method="post">
        <label>选择${labels[kind]}<input name="file" type="file" accept="${accept[kind]}" required></label>
        <button class="secondary">上传候选</button><p role="status"></p></form></details>` : '';
      return `<div class="shot-card shot-panel"><div class="shot-cover">${preview}<div class="scrim"></div><span class="shot-status">${current ? badge('已采用', 'accent') : badge(labels[kind])}</span></div>
        <div class="shot-body"><h4>${labels[kind]}</h4>${src ? `<div class="actions shot-actions">${kind === 'image' ? '' : link(src, `预览${labels[kind]}`, '已采用')}<a class="shot-download" href="${src}" download="shot-${number + 1}-${kind}">下载${labels[kind]}</a></div>` : ''}${uploader}
        ${uploaded.length ? `<details class="shot-upload" open><summary>上传候选 (${uploaded.length})</summary>${uploaded.map((file, index) => {
          const isCurrent = current?.asset_id === file.asset_id && current?.asset_version === file.asset_version;
          const form = adopted && canReview && !isCurrent ? `shot-upload-review-${number}-${kind}-${index}` : undefined;
          return `<div class="shot-job">${link(mediaUrl(project, file.asset_id, file.asset_version), e(file.name), isCurrent ? '已采用' : `上传候选 ${index + 1}`, form)}
            ${isCurrent ? '<span class="task-status" data-status="succeeded">已采用</span>' : ''}${form ? `<form id="${form}" method="post" action="${here}/shot-media">${adopt(kind, hidden('asset', `${file.asset_id}:${file.asset_version}`))}<button class="secondary">采用上传候选</button></form>` : ''}</div>`;
        }).join('')}</details>` : ''}<details${jobs.some((job) => ['queued', 'running', 'failed'].includes(job.status)) ? ' open' : ''}><summary>任务与版本 (${jobs.length})</summary>
        ${jobs.map((job, index) => {
          const isCurrent = current?.asset_id === job.asset_id && current?.asset_version === job.asset_version;
          const form = adopted && canReview && !isCurrent ? `shot-review-${number}-${kind}-${index}` : undefined;
          return `<div class="shot-job"><span class="task-status" data-status="${e(job.status)}">${statuses[job.status] ?? e(job.status)}</span>${job.error ? `<p>${e(job.error)}</p>` : ''}
        ${job.asset_id && job.asset_version ? `${link(mediaUrl(project, job.asset_id, job.asset_version), '查看版本', isCurrent ? '已采用' : `候选 ${index + 1}`, form)}${form ? `<form id="${form}" method="post" action="${here}/shot-media">${adopt(kind, hidden('asset', `${job.asset_id}:${job.asset_version}`))}<button class="secondary">采用版本</button></form>` : ''}` : ''}
        ${job.status === 'failed' && adopted && canEdit ? `<form method="post" action="${here}/generation/${encodeURIComponent(job.id)}/retry"><button class="secondary">重试</button></form>` : ''}
        ${job.status === 'needs_review' ? `<a href="/projects/${encodeURIComponent(project)}/media#task-${encodeURIComponent(job.id)}">核对任务</a>` : ''}</div>`;
        }).join('')}
        ${adopted && canReview && local.length ? `<form method="post" class="fields" action="${here}/shot-media">${adopt(kind, `<label>媒体版本<select name="asset">${options(local)}</select></label>`)}<button class="secondary">采用已有素材</button></form>` : ''}</details></div></div>`;
    };
    const edit = canEdit ? `<details class="chapter"><summary>编辑镜头</summary><form method="post" class="fields" action="${here}/shot-edit">${hidden('parent', board.id)}${hidden('shot', number)}
      <label>画面描述<textarea name="description" maxlength="4000" required>${e(shot.description)}</textarea></label><label>生成提示词<textarea name="prompt" maxlength="4000">${e(shot.prompt)}</textarea></label>
      <div class="creation-settings"><label>时长（秒）<input name="seconds" type="number" min="1" max="60" step="any" value="${shot.seconds}" required></label><label>景别<input name="framing" maxlength="80" value="${e(shot.framing)}"></label></div>
      ${entities.length ? `<fieldset><legend>关联资产</legend>${entities.map((item) => `<label class="check"><input type="checkbox" name="entities" value="${e(item.id)}"${shot.entities.includes(item.id) ? ' checked' : ''}>${e(item.name)}</label>`).join('')}</fieldset>` : ''}<button class="secondary">保存为新版本</button></form></details>` : '';
    const reorder = canEdit ? `<form class="actions shot-actions" method="post" action="${structure}">${parent}${hidden('shot', number)}
      <button class="secondary preview-icon" name="action" value="up" aria-label="上移镜头" title="上移镜头"${local === 0 ? ' disabled' : ''}>↑</button>
      <button class="secondary preview-icon" name="action" value="down" aria-label="下移镜头" title="下移镜头"${local === scene.shots.length - 1 ? ' disabled' : ''}>↓</button></form>
      ${scene.shots.length > 1 ? `<details class="chapter"><summary>移除镜头</summary><form method="post" action="${structure}">${parent}${hidden('shot', number)}
      <p>从新草稿移除镜头 ${number + 1}？</p><button class="secondary" name="action" value="remove">确认移除</button></form></details>` : ''}` : '';
    return `<article class="shot-row" id="shot-${number}"><header class="heading"><h4>镜头 ${String(number + 1).padStart(2, '0')} · ${shot.seconds} 秒</h4>
      <div class="card-actions"><span class="vchip">${shot.framing ? e(shot.framing) : '未设景别'}</span>${configured ? `<label class="check"><input form="batch-generation" type="checkbox" name="shots" value="${number}">批量选中</label>` : ''}</div></header>
      <div class="shot-grid shot-panels"><div class="shot-card shot-card-text"><div class="shot-body"><p class="chapter-text">${e(shot.description)}</p>${edit}${reorder}${configured ? generate(number) : ''}</div></div>${panel('image')}${panel('video')}${panel('audio')}</div></article>`;
  }).join('')}</section>`).join('')}`;
}
