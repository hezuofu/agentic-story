import { randomUUID } from 'node:crypto';
import { Router, raw, type ErrorRequestHandler, type Response } from 'express';
import type { Identity } from './accounts.js';
import type { Database } from './db.js';
import { findAsset, mediaList, enqueueMedia, uploadMedia, changeJob } from './media.js';
import type { MediaProvider } from './media-provider.js';
import { LocalMediaStore, type MediaKind, mediaLimit } from './media-store.js';
import { episodeBoards, productionData } from './production.js';
import { getProject } from './projects.js';
import { escapeHtml as e, problemView } from './views.js';
import { badge, coverArt, noticeBar, panelTitle } from './ui.js';
import { studioFrame } from './studio.js';
import { WritingError, writingText } from './writing.js';

const encode = (value: string) => encodeURIComponent(value);
const hidden = (name: string, value: string) => `<input type="hidden" name="${name}" value="${e(value)}">`;
const types = { image: '图像', video: '视频', audio: '音频' };
const statuses: Record<string, string> = { queued: '排队中', submitting: '提交中', running: '生成中', succeeded: '成功', failed: '失败', cancelled: '已取消', needs_review: '待对账' };
const base = (id: string) => `/projects/${encode(id)}/media`;

function kind(value: unknown): MediaKind {
  if (value !== 'image' && value !== 'video' && value !== 'audio') throw new WritingError(400, '媒体类型无效');
  return value;
}

export function mediaRoutes(db: Database, store: LocalMediaStore, provider?: MediaProvider) {
  const router = Router();
  const actor = (response: Response): Identity => response.locals.identity;
  const path = '/projects/:mediaProject/media';
  router.param('mediaProject', async (_request, response, next, id: string) => {
    const project = await getProject(db, actor(response).workspace_id, id);
    if (!project) throw new WritingError(404, '项目不存在');
    response.locals.project = project;
    next();
  });
  router.get<{ mediaProject: string }>([path, `/api${path}`], async (request, response) => {
    const { mediaProject: project } = request.params;
    const identity = actor(response);
    const { jobs, assets } = await mediaList(db, identity, project);
    if (request.path.startsWith('/api/')) return response.json({ jobs, assets });
    const root = base(project);
    const tracks = assets.map((asset) => `<div class="take"><div class="cover">${asset.kind === 'image'
      ? `<img class="asset-image" src="${root}/assets/${encode(asset.id)}/${asset.version}" alt="${e(asset.name)}" loading="lazy">`
      : `<div class="art">${coverArt(asset.name + asset.id, 'wide')}</div><${asset.kind} controls preload="none" src="${root}/assets/${encode(asset.id)}/${asset.version}"></${asset.kind}>`}
      <div class="scrim"></div></div><div class="foot"><span>${types[asset.kind]} · ${e(asset.name)} · v${asset.version}</span>
      <a class="link-btn accent" href="${root}/assets/${encode(asset.id)}/${asset.version}">打开</a></div></div>`).join('');
    const list = jobs.map((job) => {
      const action = `${root}/jobs/${encode(job.id)}`;
      const tone = job.status === 'succeeded' ? 'success' : job.status === 'failed' ? 'danger' : ['queued', 'running', 'needs_review'].includes(job.status) ? 'warn' : 'muted';
      return `<div class="update-item" id="task-${encode(job.id)}"><div class="update-info"><div class="t">${types[job.kind]} · ${e(job.model)} · 尝试 ${job.attempts}</div>
        ${job.error ? `<div class="d">${e(job.error)}</div>` : ''}</div>${badge(statuses[job.status], tone)}
        ${['failed', 'queued', 'running', 'needs_review'].includes(job.status) ? `<form class="actions" action="${action}" method="post">${job.status === 'needs_review'
          ? `<label>供应商任务编号<input name="remote" required maxlength="200" value="${e(job.remote_id ?? '')}"></label><button class="secondary" name="intent" value="reconcile">恢复查询</button>`
          : job.status === 'failed' ? '<button class="secondary" name="intent" value="retry">重试</button>'
            : '<button class="secondary" name="intent" value="cancel">停止本地处理</button>'}</form>` : ''}</div>`;
    }).join('');
    const formats = Object.entries(types).map(([key, label]) => `<option value="${key}">${label}</option>`).join('');
    const models = Object.entries(provider?.models ?? {}).filter(([, model]) => Boolean(model));
    const selectedEpisode = typeof request.query.episode === 'string' ? request.query.episode : '';
    let generate = '';
    if (selectedEpisode) {
      const { episode, boards } = await episodeBoards(db, identity, project, selectedEpisode);
      const adopted = boards.find((board) => board.id === episode.adopted_board);
      const shots = adopted?.scenes.flatMap((scene) => scene.shots) ?? [];
      generate = shots.length && models.length ? `<form class="fields form-view" method="post" action="${root}/jobs">
        ${hidden('episode', episode.id)}${hidden('board', adopted!.id)}${hidden('key', randomUUID())}
        <label>镜头<select name="shot">${shots.map((shot, index) => `<option value="${index}">${index + 1} · ${e(shot.description.slice(0, 64))}</option>`).join('')}</select></label>
        <label>生成类型<select name="kind">${models.map(([key, model]) => `<option value="${key}">${types[key as MediaKind]} · ${e(model!)}</option>`).join('')}</select></label>
        <button class="primary">提交生成</button></form>` : '<p>需要已采用的分镜和已配置的生成模型</p>';
    } else {
      const { episodes } = await productionData(db, identity, project);
      const links = episodes.filter((episode) => episode.adopted_board).map((episode) => `<li><a href="${root}?episode=${encode(episode.id)}">第 ${episode.number} 集 · ${e(episode.title)}</a></li>`).join('');
      generate = links ? `<ul class="book-list">${links}</ul>` : '<p>暂无已采用分镜</p>';
    }
    return response.send(studioFrame(response, '媒体', `<a class="back" href="/projects/${encode(project)}">← 返回项目</a>
      ${panelTitle('媒体生成中心', '同一镜头多 Take 对比 · 采纳前可查看输入快照与状态', `<a class="btn btn-ghost btn-sm" href="${e(request.originalUrl)}">刷新状态</a>`)}
      <section><div class="section-head"><h2>生成任务</h2><span>按最近状态排序</span></div><div class="composer composer-inline">${generate}</div>
      ${list ? `<div class="update-list">${list}</div>` : noticeBar('暂无生成任务。')}</section>
      <section><div class="section-head"><h2>素材库</h2><span>${assets.length} 个版本</span></div>
      ${tracks ? `<div class="take-grid">${tracks}</div>` : '<p class="empty">暂无素材</p>'}
      <form class="fields composer composer-inline" id="media-upload" action="/api${root}/assets"><label>名称<input name="name" maxlength="120" required></label><label>类型<select name="kind">${formats}</select></label>
      <label>文件<input name="file" type="file" required></label><button class="secondary">上传素材</button><p role="status"></p></form>
      <script type="module" src="/upload.js"></script></section>`, 'media', typeof request.query.episode === 'string' ? request.query.episode : undefined));
  });
  router.post<{ mediaProject: string }>([`${path}/jobs`, `/api${path}/jobs`], async (request, response) => {
    if (!provider) throw new WritingError(503, '媒体生成供应商未配置');
    const project = request.params.mediaProject;
    const key = request.body?.key;
    const shot = Number(request.body?.shot);
    if (typeof key !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key) || !Number.isInteger(shot) || shot < 0 || shot > 249) {
      throw new WritingError(400, '任务编号或镜头无效');
    }
    const result = await enqueueMedia(db, actor(response), project, provider, {
      episode: writingText(request.body?.episode, 80), board: writingText(request.body?.board, 80), shot, kind: kind(request.body?.kind), key,
    }, response.locals.requestId);
    return request.path.startsWith('/api/') ? response.status(result.created ? 201 : 200).json(result) : response.redirect(303, base(project));
  });
  router.post<{ mediaProject: string; job: string }>([`${path}/jobs/:job`, `/api${path}/jobs/:job`], async (request, response) => {
    const { mediaProject: project, job } = request.params;
    const intent = request.body?.intent;
    if (!['retry', 'cancel', 'reconcile'].includes(intent)) throw new WritingError(400, '操作无效');
    await changeJob(db, actor(response), project, job, intent, response.locals.requestId,
      intent === 'reconcile' ? writingText(request.body?.remote, 200).trim() : undefined);
    return request.path.startsWith('/api/') ? response.status(204).end() : response.redirect(303, base(project));
  });
  router.get<{ mediaProject: string; asset: string; version: string }>(`${path}/assets/:asset/:version`, async (request, response, next) => {
    const { mediaProject, asset, version } = request.params;
    const number = Number(version);
    if (!Number.isSafeInteger(number) || number < 1 || number > 2147483647) throw new WritingError(404, '素材不存在');
    const found = await findAsset(db, actor(response), mediaProject, asset, number);
    response.type(found.mime_type).sendFile(await store.localPath(found.storage_key), { cacheControl: false, dotfiles: 'allow' }, (err) => { if (err) next(err); });
  });
  router.post<{ mediaProject: string }>(`/api${path}/assets`, raw({ type: ['image/*', 'audio/*', 'video/*'], limit: mediaLimit }), async (request, response) => {
    if (!Buffer.isBuffer(request.body)) throw new WritingError(415, '媒体须作为二进制请求体上传');
    const result = await uploadMedia(db, store, actor(response), request.params.mediaProject, kind(request.query.kind),
      writingText(request.query.name, 120).trim(), request.get('content-type') ?? '', request.body, response.locals.requestId,
      typeof request.query.parent === 'string' ? { id: request.query.parent, version: Number(request.query.version) } : undefined);
    return response.status(201).json(result);
  });
  const handler: ErrorRequestHandler = (error, request, response, next) => {
    if (!(error instanceof WritingError)) return next(error);
    return request.path.startsWith('/api/') ? response.status(error.status).json({ error: error.message })
      : response.status(error.status).send(problemView(error.message, actor(response)));
  };
  router.use(handler);
  return router;
}
