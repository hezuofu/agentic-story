import { Router, type ErrorRequestHandler, type Response } from 'express';
import type { Identity } from './accounts.js';
import type { Database } from './db.js';
import { LocalMediaStore } from './media-store.js';
import { getProject } from './projects.js';
import { enqueueExport, getExport, importShotTimeline, parseTracks, saveTimeline, timelineData, type Caption } from './timeline.js';
import { episodeBoards } from './production.js';
import { escapeHtml as e, problemView } from './views.js';
import { badge, noticeBar, panelTitle } from './ui.js';
import { studioFrame } from './studio.js';
import { WritingError, writingText } from './writing.js';

const path = '/projects/:editingProject/production/episodes/:episode/timeline';
const encode = encodeURIComponent;
const pathTo = (project: string, episode: string) => `/projects/${encode(project)}/production/episodes/${encode(episode)}/timeline`;
const statusLabels: Record<string, string> = { queued: '排队中', running: '渲染中', succeeded: '成功', failed: '失败' };
const hidden = (name: string, value: string) => `<input type="hidden" name="${name}" value="${e(value)}">`;

function vttTime(seconds: number) {
  return new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23);
}

function captionsVtt(captions: Caption[]) {
  return `WEBVTT\n\n${captions.map((caption) => `${vttTime(caption.at)} --> ${vttTime(caption.at + caption.duration)}\n${e(caption.text)}`).join('\n\n')}\n`;
}

export function exportActions(root: string, timeline: string) {
  return `<form class="actions" action="${root}/exports" method="post">${hidden('timeline', timeline)}
    <button class="btn btn-ghost btn-sm" name="mode" value="preview">生成预览</button><button class="btn btn-primary btn-sm" name="mode" value="final">导出 MP4</button></form>`;
}

export function timelineImportAction(root: string, board: string, current: string) {
  return `<form class="actions" method="post" action="${root}/from-shots">${hidden('board', board)}${hidden('expected', current)}
    ${current ? '<label class="check"><input type="checkbox" name="audioMode" value="replace">用镜头音频替换现有音轨</label>' : ''}
    <button class="btn btn-ghost btn-sm">${current ? '从镜头更新轨道' : '从已采用镜头创建时间线'}</button></form>`;
}

export function timelineRoutes(db: Database, store: LocalMediaStore) {
  const router = Router();
  const actor = (response: Response): Identity => response.locals.identity;
  router.param('editingProject', async (_request, response, next, id: string) => {
    if (!await getProject(db, actor(response).workspace_id, id)) throw new WritingError(404, '项目不存在');
    next();
  });
  router.get<{ editingProject: string; episode: string }>([path, `/api${path}`], async (request, response) => {
    const { editingProject: project, episode } = request.params;
    const identity = actor(response);
    const result = await timelineData(db, identity, project, episode);
    if (request.path.startsWith('/api/')) return response.json(result);
    const root = pathTo(project, episode);
    const back = root.slice(0, -'/timeline'.length);
    const { episode: production } = await episodeBoards(db, identity, project, episode);
    const canEdit = ['owner', 'editor'].includes(identity.role);
    const assetOptions = (audio: boolean) => result.assets.filter((item) => (item.kind === 'audio') === audio)
      .map((asset) => `<option value="${e(`${asset.id}:${asset.version}`)}">${e(asset.name)} · v${asset.version}</option>`).join('');
    const track = (name: string, label: string, contents: string) => `<section data-track="${name}"><h3>${label}</h3><ol></ol><template>
      <li><div class="clip-fields">${contents}</div><div class="actions"><button type="button" class="secondary" data-control="up" title="上移" aria-label="上移">↑</button>
      <button type="button" class="secondary" data-control="down" title="下移" aria-label="下移">↓</button>
      <button type="button" class="secondary" data-control="remove" title="移除" aria-label="移除">×</button></div></li></template>
      <button type="button" data-control="add" class="secondary">添加${label}</button></section>`;
    const clipFields = (isAudio: boolean) => `<label>素材<select data-field="asset" required>${assetOptions(isAudio)}</select></label>
      <label>素材起点（秒）<input data-field="start" type="number" min="0" step="0.001" value="0" required></label>
      <label>时长（秒）<input data-field="duration" type="number" min="0.2" max="60" step="0.001" value="3" required></label>`;
    const state = result.current?.tracks ?? { video: [], audio: [], subtitles: [] };
    const editing = `<form id="timeline-editor" method="post" action="${root}">${hidden('expected', result.current?.id ?? '')}${hidden('tracks', JSON.stringify(state))}
      <section id="timeline-map" aria-label="轨道概览" hidden></section>
      ${track('video', '画面片段', clipFields(false))}${track('audio', '音频片段', `${clipFields(true)}<label>时间线起点（秒）<input data-field="at" type="number" min="0" step="0.001" value="0" required></label>
      <label>音量<input data-field="volume" type="number" min="0" max="2" step="0.01" value="1" required></label>`)}${track('subtitles', '字幕', '<label>内容<textarea data-field="text" required maxlength="500" rows="2"></textarea></label><label>起点（秒）<input data-field="at" type="number" min="0" step="0.001" value="0" required></label><label>时长（秒）<input data-field="duration" type="number" min="0.2" max="60" step="0.001" value="2" required></label>')}
      <button class="primary">保存时间线</button><p data-save-error role="alert" hidden></p>
      <a data-current-timeline href="${root}" target="_blank" rel="noopener" hidden>在新标签页打开最新时间线</a>
      </form><script type="module" src="/timeline.js"></script>`;
    const exports = result.exports.map((entry) => {
      const file = `${root}/exports/${encode(entry.id)}`;
      const label = entry.mode === 'preview' ? '预览' : '成片';
      const tone = entry.status === 'succeeded' ? 'success' : entry.status === 'failed' ? 'danger' : 'warn';
      return `<li id="task-${encode(entry.id)}" class="update-item"><div class="update-info"><div class="t">${label} · ${statusLabels[entry.status]} · 尝试 ${entry.attempts}</div>
        ${entry.error ? `<div class="d">${e(entry.error)}</div>` : ''}</div>
        ${badge(statusLabels[entry.status], tone)}
        ${entry.status === 'succeeded' ? `<video controls preload="metadata" src="${file}"><track kind="subtitles" srclang="zh" label="字幕" src="${file}/captions" default></video><a class="btn btn-ghost btn-sm" href="${file}?download=1">下载 MP4</a>` : ''}
        ${entry.status === 'failed' && canEdit ? `<form action="${root}/exports" method="post">${hidden('timeline', entry.timeline_id)}${hidden('mode', entry.mode)}<button class="secondary">重试</button></form>` : ''}</li>`;
    }).join('');
    return response.send(studioFrame(response, '时间线', `<a class="back" href="${back}">← 返回分镜</a>
      ${panelTitle(`${e(result.episode.title)} · 时间线`, '视频 / 音频 / 字幕多轨编排 · 导出母版', canEdit && result.current ? exportActions(root, result.current.id) : '')}
      ${canEdit && production.adopted_board ? `<div class="notice-bar"><span>可从已采用镜头一键生成轨道，或手动调整片段</span><span class="spacer"></span>${timelineImportAction(root, production.adopted_board, result.current?.id ?? '')}</div>` : ''}
      ${canEdit ? result.assets.some((asset) => asset.kind !== 'audio') ? `<div class="timeline-box">${editing}</div>` : noticeBar('还没有画面素材，请先添加素材。', `<a class="btn btn-ghost btn-sm" href="/projects/${encode(project)}/media">添加画面素材</a>`) : ''}
      <section id="exports"><div class="section-head"><h2>预览与导出</h2><a href="${root}#exports">刷新状态</a></div>
      ${exports ? `<ul class="update-list">${exports}</ul>` : '<p class="empty">暂无导出任务</p>'}</section>`, 'timeline', episode));
  });
  router.post<{ editingProject: string; episode: string }>([`${path}/from-shots`, `/api${path}/from-shots`], async (request, response) => {
    const { editingProject: project, episode } = request.params;
    const expected = request.body?.expected === '' ? '' : writingText(request.body?.expected, 80);
    const audioMode = request.body?.audioMode;
    if (audioMode !== undefined && audioMode !== 'preserve' && audioMode !== 'replace') throw new WritingError(400, '镜头音频导入方式无效');
    const id = await importShotTimeline(db, actor(response), project, episode, writingText(request.body?.board, 80), expected, response.locals.requestId, audioMode);
    return request.path.startsWith('/api/') ? response.status(201).json({ id }) : response.redirect(303, pathTo(project, episode));
  });
  router.post<{ editingProject: string; episode: string }>([path, `/api${path}`], async (request, response) => {
    const { editingProject: project, episode } = request.params;
    let payload: unknown = request.body?.tracks;
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload); } catch { throw new WritingError(400, '时间线内容无效'); }
    }
    const expected = request.body?.expected === '' ? '' : writingText(request.body?.expected, 80);
    const id = await saveTimeline(db, actor(response), project, episode, parseTracks(payload), expected, response.locals.requestId);
    return request.path.startsWith('/api/') ? response.status(201).json({ id }) : response.redirect(303, pathTo(project, episode));
  });
  router.post<{ editingProject: string; episode: string }>([`${path}/exports`, `/api${path}/exports`], async (request, response) => {
    const { editingProject: project, episode } = request.params;
    const mode = request.body?.mode;
    if (mode !== 'preview' && mode !== 'final') throw new WritingError(400, '导出类型无效');
    const render = await enqueueExport(db, actor(response), project, episode, writingText(request.body?.timeline, 80), mode, response.locals.requestId);
    return request.path.startsWith('/api/') ? response.status(202).json(render) : response.redirect(303, `${pathTo(project, episode)}#task-${encode(render.id)}`);
  });
  router.get<{ editingProject: string; episode: string; id: string }>(`${path}/exports/:id`, async (request, response, next) => {
    const { editingProject: project, episode, id } = request.params;
    const render = await getExport(db, actor(response), project, episode, id);
    if (!render.storage_key) throw new WritingError(409, '导出尚未完成');
    const file = await store.localPath(render.storage_key);
    response.type('video/mp4');
    if (request.query.download === '1') response.attachment('story.mp4');
    return response.sendFile(file, { cacheControl: false, dotfiles: 'allow' }, (error) => { if (error) next(error); });
  });
  router.get<{ editingProject: string; episode: string; id: string }>(`${path}/exports/:id/captions`, async (request, response) => {
    const { editingProject: project, episode, id } = request.params;
    const identity = actor(response);
    const render = await getExport(db, identity, project, episode, id);
    const { rows: [data] } = await db.query<{ tracks: { subtitles: Caption[] } }>(`SELECT tracks FROM story_timelines
      WHERE workspace_id = $1 AND project_id = $2 AND episode_id = $3 AND id = $4`, [identity.workspace_id, project, episode, render.timeline_id]);
    return response.type('text/vtt').send(captionsVtt(data?.tracks.subtitles ?? []));
  });
  const handler: ErrorRequestHandler = (error, request, response, next) => {
    if (!(error instanceof WritingError)) return next(error);
    return request.path.startsWith('/api/') ? response.status(error.status).json({ error: error.message })
      : response.status(error.status).send(problemView(error.message, actor(response)));
  };
  router.use(handler);
  return router;
}
