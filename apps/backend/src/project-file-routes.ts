import { Router, raw, type Response } from 'express';
import type { Identity } from './accounts.js';
import type { Database } from './db.js';
import { deleteProjectFile, findProjectFile, projectFiles, uploadProjectFile } from './project-files.js';
import { LocalMediaStore, mediaLimit } from './media-store.js';
import { getProject } from './projects.js';
import { WritingError, writingText } from './writing.js';

const encode = (value: string) => encodeURIComponent(value);
const base = (id: string) => `/projects/${encode(id)}/files`;

export function projectFileRoutes(db: Database, store: LocalMediaStore) {
  const router = Router();
  const actor = (response: Response): Identity => response.locals.identity;
  const path = '/projects/:fileProject/files';
  router.get<{ fileProject: string }>(`/api${path}`, async (request, response) => {
    const project = request.params.fileProject;
    const identity = actor(response);
    if (!await getProject(db, identity.workspace_id, project)) throw new WritingError(404, '项目不存在');
    const files = await projectFiles(db, identity, project);
    return response.json({ files });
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
  router.post<{ fileProject: string; file: string }>([`${path}/:file/delete`, `/api${path}/:file/delete`], async (request, response) => {
    await deleteProjectFile(db, actor(response), request.params.fileProject, request.params.file, response.locals.requestId);
    if (request.path.startsWith('/api/')) return response.sendStatus(204);
    return response.redirect(303, base(request.params.fileProject));
  });
  return router;
}
