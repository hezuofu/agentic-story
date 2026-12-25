import { Router, type Response } from 'express';
import type { Identity } from './accounts.js';
import type { Database } from './db.js';
import { LocalMediaStore } from './media-store.js';
import { getProject } from './projects.js';
import { escapeHtml as e } from './html.js';
import { enqueueExport, getExport, importShotTimeline, parseTracks, saveTimeline, timelineData, type Caption } from './timeline.js';
import { WritingError, writingText } from './writing.js';

const path = '/projects/:editingProject/production/episodes/:episode/timeline';
const encode = encodeURIComponent;
const pathTo = (project: string, episode: string) => `/projects/${encode(project)}/production/episodes/${encode(episode)}/timeline`;

function vttTime(seconds: number) {
  return new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23);
}

function captionsVtt(captions: Caption[]) {
  return `WEBVTT\n\n${captions.map((caption) => `${vttTime(caption.at)} --> ${vttTime(caption.at + caption.duration)}\n${e(caption.text)}`).join('\n\n')}\n`;
}

export function timelineRoutes(db: Database, store: LocalMediaStore) {
  const router = Router();
  const actor = (response: Response): Identity => response.locals.identity;
  router.param('editingProject', async (_request, response, next, id: string) => {
    if (!await getProject(db, actor(response).workspace_id, id)) throw new WritingError(404, '项目不存在');
    next();
  });
  router.get<{ editingProject: string; episode: string }>(`/api${path}`, async (request, response) => {
    const { editingProject: project, episode } = request.params;
    const identity = actor(response);
    const result = await timelineData(db, identity, project, episode);
    return response.json(result);
  });
  router.post<{ editingProject: string; episode: string }>([`${path}/from-shots`, `/api${path}/from-shots`], async (request, response) => {
    const { editingProject: project, episode } = request.params;
    const expected = request.body?.expected === '' ? '' : writingText(request.body?.expected, 80);
    const audioMode = request.body?.audioMode;
    if (audioMode !== undefined && audioMode !== 'preserve' && audioMode !== 'replace') throw new WritingError(400, '镜头音频导入方式无效');
    const id = await importShotTimeline(db, actor(response), project, episode, writingText(request.body?.board, 80), expected, response.locals.requestId, audioMode);
    return request.path.startsWith('/api/') ? response.status(201).json({ id }) : response.redirect(303, pathTo(project, episode));
  });
  router.post<{ editingProject: string; episode: string }>(`/api${path}`, async (request, response) => {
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
  return router;
}
