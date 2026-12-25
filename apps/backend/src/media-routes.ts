import { randomUUID } from 'node:crypto';
import { Router, raw, type Response } from 'express';
import type { Identity } from './accounts.js';
import type { Database } from './db.js';
import { findAsset, mediaList, enqueueMedia, uploadMedia, changeJob } from './media.js';
import type { MediaProvider } from './media-provider.js';
import { LocalMediaStore, type MediaKind, mediaLimit } from './media-store.js';
import { episodeBoards, productionData } from './production.js';
import { getProject } from './projects.js';
import { WritingError, writingText } from './writing.js';

const encode = (value: string) => encodeURIComponent(value);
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
  router.get<{ mediaProject: string }>(`/api${path}`, async (request, response) => {
    const { mediaProject: project } = request.params;
    const identity = actor(response);
    const { jobs, assets } = await mediaList(db, identity, project);
    return response.json({ jobs, assets });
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
  return router;
}
