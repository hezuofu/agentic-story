import { Router, raw, type ErrorRequestHandler, type Response } from 'express';
import type { Identity } from './accounts.js';
import type { Database } from './db.js';
import { deleteProjectFile, findProjectFile, projectFiles, uploadProjectFile } from './project-files.js';
import { LocalMediaStore, mediaLimit } from './media-store.js';
import { getProject } from './projects.js';
import { escapeHtml as e, problemView } from './views.js';
import { studioFrame } from './studio.js';
import { WritingError, writingText } from './writing.js';

const encode = (value: string) => encodeURIComponent(value);
const base = (id: string) => `/projects/${encode(id)}/files`;

export function projectFileRoutes(db: Database, store: LocalMediaStore) {
  const router = Router();
  const actor = (response: Response): Identity => response.locals.identity;
  const path = '/projects/:fileProject/files';
  router.get<{ fileProject: string }>([path, `/api${path}`], async (request, response) => {
    const project = request.params.fileProject;
    const identity = actor(response);
    if (!await getProject(db, identity.workspace_id, project)) throw new WritingError(404, '项目不存在');
    const files = await projectFiles(db, identity, project);
    if (request.path.startsWith('/api/')) return response.json({ files });
    const rows = files.map((file) => `<div class="update-item"><div class="update-info"><div class="t">${e(file.name)}</div><div class="d">${e(file.mime_type)} · ${file.bytes} 字节</div></div><a class="btn btn-ghost btn-sm" href="${base(project)}/${encode(file.id)}">下载</a><form method="post" action="${base(project)}/${encode(file.id)}/delete"><button class="btn btn-ghost btn-sm">删除</button></form></div>`).join('');
    return response.send(studioFrame(response, '项目文件', `<a class="back" href="/projects/${encode(project)}">← 返回项目</a><section><h1>项目文件</h1><p>文档、表格、压缩包和其他制作资料</p><form class="fields composer composer-inline" id="project-file-upload" action="/api${base(project)}"><label>文件<input name="file" type="file" required></label><button class="secondary">上传文件</button><p role="status"></p></form><div class="update-list">${rows || '<p class="empty">暂无项目文件</p>'}</div></section><script type="module" src="/upload.js"></script>`, 'media'));
  });
  router.post<{ fileProject: string }>(`/api${path}`, raw({ type: '*/*', limit: mediaLimit }), async (request, response) => {
    if (!Buffer.isBuffer(request.body)) throw new WritingError(415, '文件须作为二进制请求体上传');
    const name = writingText(request.query.name, 255).trim();
    const result = await uploadProjectFile(db, store, actor(response), request.params.fileProject, name,
      request.get('content-type') ?? 'application/octet-stream', request.body, response.locals.requestId);
    return response.status(201).json(result);
  });
  router.get<{ fileProject: string; file: string }>(`${path}/:file`, async (request, response, next) => {
    const file = await findProjectFile(db, actor(response), request.params.fileProject, request.params.file);
    response.type(file.mime_type).attachment(file.name).sendFile(await store.localPath(file.storage_key), { cacheControl: false, dotfiles: 'allow' }, (error) => { if (error) next(error); });
  });
  router.post<{ fileProject: string; file: string }>(`${path}/:file/delete`, async (request, response) => {
    await deleteProjectFile(db, actor(response), request.params.fileProject, request.params.file, response.locals.requestId);
    return response.redirect(303, base(request.params.fileProject));
  });
  const handler: ErrorRequestHandler = (error, request, response, next) => {
    if (!(error instanceof WritingError)) return next(error);
    return request.path.startsWith('/api/') ? response.status(error.status).json({ error: error.message }) : response.status(error.status).send(problemView(error.message, actor(response)));
  };
  router.use(handler);
  return router;
}
