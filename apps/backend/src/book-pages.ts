import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { Identity } from './accounts.js';
import {
  adaptBook, adaptationSource, adoptBookVersion, bookDetail, BookError, importBook, listBooks,
  maxBookLength, maxChapterLength, reviseChapter,
} from './books.js';
import type { Database } from './db.js';
import { escapeHtml as e, frame, problemView } from './views.js';

const pathId = (value: string) => encodeURIComponent(value);

function hidden(name: string, value: string) {
  return `<input type="hidden" name="${name}" value="${e(value)}">`;
}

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

export function sourcePanel(source: Awaited<ReturnType<typeof adaptationSource>>) {
  if (!source) return '';
  return `<section><h2>改编来源</h2><p>${e(source.book_title)}</p>${source.chapters.map((chapter) =>
    `<details class="chapter"><summary>${e(chapter.title)}</summary><p class="chapter-text">${e(chapter.content_text)}</p></details>`).join('')}</section>`;
}

export function bookRoutes(db: Database) {
  const router = Router();
  const identity = (response: Response): Identity => response.locals.identity;
  const isApi = (request: Request) => request.path.startsWith('/api/');
  router.get(['/books', '/api/books'], async (request, response) => {
    const actor = identity(response);
    const page = typeof request.query.page === 'string' && /^[1-9]\d{0,5}$/.test(request.query.page) ? Number(request.query.page) : 1;
    const { items, hasNext } = await listBooks(db, actor.workspace_id, page);
    if (isApi(request)) return response.json({ items, hasNext, page });
    const list = items.map((book) => `<li><a href="/books/${pathId(book.id)}">${e(book.title)}</a></li>`).join('');
    return response.send(frame('书库', `<div class="heading"><h1>书库</h1><a class="primary" href="/books/new">导入原文</a></div>
      ${list ? `<ul class="book-list">${list}</ul>` : '<p class="empty">暂无书籍</p>'}
      <nav class="pagination" aria-label="分页">${page > 1 ? `<a href="/books?page=${page - 1}">上一页</a>` : ''}${hasNext ? `<a href="/books?page=${page + 1}">下一页</a>` : ''}</nav>`, actor));
  });
  router.get('/books/new', (_request, response) => response.send(frame('导入原文', `<a class="back" href="/books">返回书库</a><h1>导入原文</h1>
    <form class="fields book-form" method="post" action="/books"><label>书名<input name="title" maxlength="160" required></label>
    <label>原文<textarea name="text" maxlength="${maxBookLength}" rows="13" required></textarea></label><button class="primary">导入</button></form>`, identity(response))));
  router.post(['/books', '/api/books'], async (request, response) => {
    const title = field(request.body?.title, '书名', 160);
    const text = field(request.body?.text, '原文', maxBookLength, true);
    const id = await importBook(db, identity(response), title, text, response.locals.requestId);
    return isApi(request) ? response.location(`/api/books/${id}`).status(201).json({ id }) : response.redirect(303, `/books/${id}`);
  });
  router.get<{ id: string }>(['/books/:id', '/api/books/:id'], async (request, response) => {
    const actor = identity(response);
    const selected = typeof request.query.version === 'string' ? idField(request.query.version) : undefined;
    const detail = await bookDetail(db, actor.workspace_id, request.params.id, selected);
    if (isApi(request)) return response.json(detail);
    const { book, versions, version, chapters, report } = detail;
    const bookPath = `/books/${pathId(book.id)}`;
    const current = Boolean(version && version === book.current_book_version_id);
    const revisions = versions.map((item) => `<li><a href="${bookPath}?version=${pathId(item.id)}"${item.id === version ? ' aria-current="page"' : ''}>
      版本 ${item.version_number}</a>${item.id === book.current_book_version_id ? ' · 当前版本' : ''}</li>`).join('');
    const chapterViews = chapters.map((chapter) => `<details class="chapter"><summary>${e(chapter.title)}</summary>${current
      ? `<form class="fields book-form" method="post" action="${bookPath}/chapters/${pathId(chapter.id)}">${hidden('expected', version!)}
        <label>正文<textarea name="content" maxlength="${maxChapterLength}" rows="8" required>${e(chapter.content_text)}</textarea></label><button class="secondary">保存章节修订</button></form>`
      : `<p class="chapter-text">${e(chapter.content_text)}</p>`}</details>`).join('');
    const adopt = !current && version && chapters.length && versions.find((item) => item.id === version)?.status === 'accepted'
      ? `<form method="post" action="${bookPath}/adopt">${hidden('version', version)}${hidden('expected', book.current_book_version_id ?? '')}<button class="secondary">采用此版本</button></form>` : '';
    const adapt = current && chapters.length ? `<section><h2>改编</h2><form class="fields form-view" method="post" action="${bookPath}/adapt">
      ${hidden('version', version!)}${hidden('key', randomUUID())}<label>项目名称<input name="name" maxlength="120" value="${e(book.title.slice(0, 120))}" required></label>
      <button class="primary">创建改编项目</button></form></section>` : '';
    return response.send(frame(book.title, `<a class="back" href="/books">返回书库</a><h1>${e(book.title)}</h1>
      <section><h2>版本</h2>${revisions ? `<ul class="version-links">${revisions}</ul>` : '<p>暂无版本</p>'}${adopt}</section>
      ${report ? `<section><h2>结构分析</h2><p>${e(report.summary)}</p></section>` : ''}
      <section><h2>章节</h2>${chapterViews || '<p>暂无已确认章节</p>'}</section>${adapt}`, actor));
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
  router.use((error: unknown, request: Request, response: Response, next: (reason: unknown) => void) => {
    if (!(error instanceof BookError)) return next(error);
    return isApi(request) ? response.status(error.status).json({ error: error.message, requestId: response.locals.requestId })
      : response.status(error.status).send(problemView(error.message, identity(response)));
  });
  return router;
}
