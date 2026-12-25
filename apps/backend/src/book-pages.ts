import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { Identity } from './accounts.js';
import {
  adaptBook, adaptationSource, adoptBookVersion, bookDetail, BookError, importBook, listBooks,
  maxBookLength, maxChapterLength, reviseChapter,
} from './books.js';
import type { Database } from './db.js';
import { escapeHtml as e, frame, problemView } from './views.js';
import { badge, coverArt, galleryHead, noticeBar, panelTitle, sectionHead } from './ui.js';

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
  return `<section class="source-panel">${panelTitle('改编来源', `${e(source.book_title)} · 保留原文证据可追溯`)}
    <div class="check-list">${source.chapters.map((chapter) =>
      `<details class="chapter chapter-item"><summary>${e(chapter.title)}</summary><p class="chapter-text">${e(chapter.content_text)}</p></details>`).join('')}</div></section>`;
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
    const list = items.map((book) => `<a class="project-card" href="/books/${pathId(book.id)}"><div class="project-cover"><div class="art">${coverArt(book.id + book.title, 'wide', 'blue')}</div>
      <div class="scrim"></div><div class="title">${e(book.title)}</div></div><div class="project-meta"><div class="row"><span>书籍改编 · 原文证据可追溯</span><span class="accent">打开书稿 →</span></div></div></a>`).join('');
    return response.send(frame('书库', `${galleryHead('书库', '导入长篇原文，按章节修订并改编为漫剧', '<a class="btn btn-primary" href="/books/new">导入原文</a>')}
      <div class="page home-projects">${list ? `<div class="project-grid">${list}</div>` : '<div class="empty-state"><p>暂无书籍</p></div>'}
      <nav class="pagination" aria-label="分页">${page > 1 ? `<a class="btn btn-ghost btn-sm" href="/books?page=${page - 1}">上一页</a>` : ''}${hasNext ? `<a class="btn btn-ghost btn-sm" href="/books?page=${page + 1}">下一页</a>` : ''}</nav></div>`, actor));
  });
  router.get('/books/new', (_request, response) => response.send(frame('导入原文', `<div class="page form-page"><a class="back" href="/books">← 返回书库</a>
    <section class="form-view">${panelTitle('导入原文', '粘贴小说或剧本原文，系统按章节拆解并保留版本')}
    <form class="fields book-form" method="post" action="/books"><label>书名<input name="title" maxlength="160" required></label>
    <label>原文<textarea name="text" maxlength="${maxBookLength}" rows="13" required></textarea></label><button class="primary">导入</button></form></section></div>`, identity(response))));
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
    const revisions = versions.map((item) => `<a class="version-link" href="${bookPath}?version=${pathId(item.id)}"${item.id === version ? ' aria-current="page" data-active' : ''}>
      版本 ${item.version_number}${item.id === book.current_book_version_id ? badge('当前', 'accent') : ''}</a>`).join('');
    const chapterViews = chapters.map((chapter) => `<details class="chapter chapter-item"><summary>${e(chapter.title)}</summary>${current
      ? `<form class="fields book-form" method="post" action="${bookPath}/chapters/${pathId(chapter.id)}">${hidden('expected', version!)}
        <label>正文<textarea name="content" maxlength="${maxChapterLength}" rows="8" required>${e(chapter.content_text)}</textarea></label><button class="secondary">保存章节修订</button></form>`
      : `<p class="chapter-text">${e(chapter.content_text)}</p>`}</details>`).join('');
    const adopt = !current && version && chapters.length && versions.find((item) => item.id === version)?.status === 'accepted'
      ? `<form method="post" action="${bookPath}/adopt">${hidden('version', version)}${hidden('expected', book.current_book_version_id ?? '')}<button class="btn btn-ghost btn-sm">采用此版本</button></form>` : '';
    const adapt = current && chapters.length ? `<section class="adapt-panel composer"><div class="section-head"><h2>改编</h2><span>创建可追溯的改编项目</span></div>
      <form class="fields form-view" method="post" action="${bookPath}/adapt">
      ${hidden('version', version!)}${hidden('key', randomUUID())}<label>项目名称<input name="name" maxlength="120" value="${e(book.title.slice(0, 120))}" required></label>
      <button class="primary">创建改编项目</button></form></section>` : '';
    return response.send(frame(book.title, `<div class="page form-page"><a class="back" href="/books">← 返回书库</a>
      ${galleryHead(book.title, '原文证据可追溯 · 章节修订与版本管理')}
      <section>${sectionHead('版本', `${versions.length} 个版本`, adopt)}${revisions ? `<div class="version-links">${revisions}</div>` : '<p class="empty">暂无版本</p>'}</section>
      ${report ? noticeBar(report.summary) : ''}
      <section>${sectionHead('章节', `${chapters.length} 章`)}${chapterViews ? `<div class="check-list">${chapterViews}</div>` : '<p class="empty">暂无已确认章节</p>'}</section>${adapt}</div>`, actor));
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
