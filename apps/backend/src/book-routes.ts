import { Router, type Request, type Response } from 'express';
import type { Identity } from './accounts.js';
import {
  adaptBook, adoptBookVersion, bookDetail, BookError, importBook, listBooks,
  maxBookLength, maxChapterLength, reviseChapter,
} from './books.js';
import type { Database } from './db.js';

const pathId = (value: string) => encodeURIComponent(value);

function field(value: unknown, label: string, limit: number, multiline = false) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit ||
      (multiline ? value.includes('\0') : /[\u0000-\u001f\u007f]/.test(value))) {
    throw new BookError(400, `${label}须在 ${limit.toLocaleString('zh-CN')} 个字符以内，且不能为空`);
  }
  return multiline ? value : value.trim();
}

function idField(value: unknown, optional = false) {
  if (optional && value === '') return value;
  return field(value, '版本标识', 256);
}

export function bookRoutes(db: Database) {
  const router = Router();
  const identity = (response: Response): Identity => response.locals.identity;
  const isApi = (request: Request) => request.path.startsWith('/api/');
  router.get('/api/books', async (request, response) => {
    const actor = identity(response);
    const page = typeof request.query.page === 'string' && /^[1-9]\d{0,5}$/.test(request.query.page) ? Number(request.query.page) : 1;
    const { items, hasNext } = await listBooks(db, actor.workspace_id, page);
    return response.json({ items, hasNext, page });
  });
  router.post(['/books', '/api/books'], async (request, response) => {
    const title = field(request.body?.title, '书名', 160);
    const text = field(request.body?.text, '原文', maxBookLength, true);
    const id = await importBook(db, identity(response), title, text, response.locals.requestId);
    return isApi(request) ? response.location(`/api/books/${id}`).status(201).json({ id }) : response.redirect(303, `/books/${id}`);
  });
  router.get<{ id: string }>('/api/books/:id', async (request, response) => {
    const actor = identity(response);
    const selected = typeof request.query.version === 'string' ? idField(request.query.version) : undefined;
    const detail = await bookDetail(db, actor.workspace_id, request.params.id, selected);
    return response.json(detail);
  });
  router.post<{ id: string; chapter: string }>(['/books/:id/chapters/:chapter', '/api/books/:id/chapters/:chapter'], async (request, response) => {
    const version = await reviseChapter(db, identity(response), request.params.id, request.params.chapter,
      idField(request.body?.expected), field(request.body?.content, '正文', maxChapterLength, true), response.locals.requestId);
    return isApi(request) ? response.json({ version }) : response.redirect(303, `/books/${pathId(request.params.id)}`);
  });
  router.post<{ id: string }>(['/books/:id/adopt', '/api/books/:id/adopt'], async (request, response) => {
    await adoptBookVersion(db, identity(response), request.params.id, idField(request.body?.version), idField(request.body?.expected, true), response.locals.requestId);
    return isApi(request) ? response.status(204).end() : response.redirect(303, `/books/${pathId(request.params.id)}`);
  });
  router.post<{ id: string }>(['/books/:id/adapt', '/api/books/:id/adapt'], async (request, response) => {
    const key = request.body?.key;
    if (typeof key !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(key)) {
      throw new BookError(400, '请求编号须为 UUID');
    }
    const result = await adaptBook(db, identity(response), request.params.id, idField(request.body?.version),
      field(request.body?.name, '项目名称', 120), key, response.locals.requestId);
    return isApi(request) ? response.location(`/api/projects/${result.id}`).status(result.created ? 201 : 200).json(result)
      : response.redirect(303, `/projects/${result.id}`);
  });
  return router;
}
