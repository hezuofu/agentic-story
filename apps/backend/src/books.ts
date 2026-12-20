import { createHash, randomUUID } from 'node:crypto';
import type { Identity } from './accounts.js';
import type { Database, Queries } from './db.js';

export class BookError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export const maxBookLength = 250_000;
export const maxChapterLength = 250_000;
const chapterHeading = /^(?:#{1,3}\s+.+|第[零一二三四五六七八九十百千〇两0-9]+[章节回卷](?:[\s：:.、].*)?|chapter\s+\d+\b.*)$/i;

export function splitChapters(text: string) {
  const chapters: Array<{ title: string; content: string }> = [];
  let title = '正文';
  let lines: string[] = [];
  const append = () => {
    const content = lines.join('\n').trim();
    if (content) chapters.push({ title: title.slice(0, 160), content });
  };
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (chapterHeading.test(line.trim())) {
      append();
      title = line.trim().replace(/^#{1,3}\s+/, '');
      lines = [];
    } else {
      lines.push(line);
    }
  }
  append();
  return chapters;
}

type Book = { id: string; title: string; current_book_version_id: string | null };
type BookVersion = { id: string; title: string; version_number: number; status: string };
type Chapter = { id: string; title: string; chapter_number: number; revision_id: string; content_text: string; source_section_ids: string[] };

export async function listBooks(db: Queries, workspace: string, page: number) {
  const { rows } = await db.query<Book>(`SELECT id, title, current_book_version_id FROM books
    WHERE workspace_id = $1 AND deleted_at IS NULL AND status <> 'deleted'
    ORDER BY updated_at DESC, id LIMIT 25 OFFSET $2`, [workspace, (page - 1) * 24]);
  return { items: rows.slice(0, 24), hasNext: rows.length > 24 };
}

async function getBook(db: Queries, workspace: string, id: string, lock = false) {
  const { rows: [book] } = await db.query<Book>(`SELECT id, title, current_book_version_id FROM books
    WHERE workspace_id = $1 AND id = $2 AND deleted_at IS NULL AND status <> 'deleted'${lock ? ' FOR UPDATE' : ''}`, [workspace, id]);
  if (!book) throw new BookError(404, '书籍不存在');
  return book;
}

async function getChapters(db: Queries, book: string, version: string) {
  const { rows } = await db.query<Chapter>(`SELECT c.id, COALESCE(v.structured_content->>'title', c.title) AS title,
    c.chapter_number, v.id AS revision_id, v.content_text, v.source_section_ids
    FROM book_chapter_versions v JOIN book_chapters c ON c.id = v.chapter_id
    WHERE v.book_id = $1 AND v.book_version_id = $2 AND v.status = 'accepted'
    ORDER BY c.sort_order, c.chapter_number, v.version_number DESC`, [book, version]);
  const unique = new Map<string, Chapter>();
  for (const row of rows) if (!unique.has(row.id)) unique.set(row.id, row);
  return [...unique.values()];
}

export async function bookDetail(db: Queries, workspace: string, id: string, selected?: string) {
  const book = await getBook(db, workspace, id);
  const { rows: versions } = await db.query<BookVersion>(`SELECT id, title, version_number, status FROM book_versions
    WHERE book_id = $1 ORDER BY version_number DESC`, [book.id]);
  const version = selected ?? book.current_book_version_id;
  if (version && !versions.some((candidate) => candidate.id === version)) throw new BookError(404, '书籍版本不存在');
  const chapters = version ? await getChapters(db, book.id, version) : [];
  const { rows: [report] } = await db.query<{ report_data: { chapterCount: number; characterCount: number }; summary: string }>(`
    SELECT report_data, summary FROM book_analysis_reports
    WHERE book_id = $1 AND book_version_id = $2 AND report_type = 'structure' AND model_profile = 'local-rules'
    ORDER BY created_at DESC LIMIT 1`, [book.id, version]);
  return { book, versions, version, chapters, report };
}

async function audit(db: Queries, actor: Identity, book: string, action: string, entityType: string, entityId: string, request: string) {
  await db.query(`INSERT INTO book_audit_events (id, book_id, actor_id, action, entity_type, entity_id, request_id)
    VALUES ($1, $2, $3, $4, $5, $6, $7)`, [randomUUID(), book, actor.id, action, entityType, entityId, request]);
}

async function reportStructure(db: Queries, actor: Identity, book: string, version: string) {
  const chapters = await getChapters(db, book, version);
  const characterCount = chapters.reduce((count, chapter) => count + Array.from(chapter.content_text).length, 0);
  await db.query(`INSERT INTO book_analysis_reports
    (id, book_id, book_version_id, report_type, model_profile, summary, report_data, created_by, completed_at)
    VALUES ($1, $2, $3, 'structure', 'local-rules', $4, $5::jsonb, $6, now())`,
  [randomUUID(), book, version, `${chapters.length} 章，${characterCount} 个字符`, JSON.stringify({ chapterCount: chapters.length, characterCount }), actor.id]);
}

export async function importBook(db: Database, actor: Identity, title: string, text: string, request: string) {
  const chapters = splitChapters(text);
  if (!chapters.length || chapters.length > 400) throw new BookError(400, '原文须包含 1 至 400 个有正文的章节');
  return db.transaction(async (client) => {
    const book = randomUUID();
    const source = randomUUID();
    const version = randomUUID();
    await client.query(`INSERT INTO books (id, workspace_id, title, status, source_type, created_by, updated_by)
      VALUES ($1, $2, $3, 'active', 'imported', $4, $4)`, [book, actor.workspace_id, title, actor.id]);
    await client.query(`INSERT INTO book_sources
      (id, book_id, source_kind, title, content_text, content_sha256, parser_name, parser_version, import_status, created_by)
      VALUES ($1, $2, 'text', $3, $4, $5, 'chapter-headings', '1', 'completed', $6)`,
    [source, book, title, text, createHash('sha256').update(text).digest('hex'), actor.id]);
    await client.query(`INSERT INTO book_versions (id, book_id, version_number, version_kind, status, title, created_by, accepted_by, accepted_at)
      VALUES ($1, $2, 1, 'import', 'accepted', $3, $4, $4, now())`, [version, book, title, actor.id]);
    for (const [index, chapter] of chapters.entries()) {
      const chapterId = randomUUID();
      const section = randomUUID();
      const position = index + 1;
      await client.query(`INSERT INTO book_source_sections
        (id, book_id, source_id, section_type, section_number, title, content_text, sort_order)
        VALUES ($1, $2, $3, 'chapter', $4, $5, $6, $4)`, [section, book, source, position, chapter.title, chapter.content]);
      await client.query(`INSERT INTO book_chapters (id, book_id, chapter_number, title, status, sort_order)
        VALUES ($1, $2, $3, $4, 'active', $3)`, [chapterId, book, position, chapter.title]);
      await client.query(`INSERT INTO book_chapter_versions
        (id, book_id, chapter_id, book_version_id, version_number, status, content_text, structured_content, source_section_ids, created_by, accepted_by, accepted_at)
        VALUES ($1, $2, $3, $4, 1, 'accepted', $5, jsonb_build_object('title', $6::text), jsonb_build_array($7::text), $8, $8, now())`,
      [randomUUID(), book, chapterId, version, chapter.content, chapter.title, section, actor.id]);
    }
    await client.query('UPDATE books SET current_book_version_id = $1 WHERE id = $2', [version, book]);
    await reportStructure(client, actor, book, version);
    await audit(client, actor, book, 'book.imported', 'book_version', version, request);
    return book;
  });
}

export async function adoptBookVersion(db: Database, actor: Identity, bookId: string, version: string, expected: string, request: string) {
  return db.transaction(async (client) => {
    const book = await getBook(client, actor.workspace_id, bookId, true);
    if ((book.current_book_version_id ?? '') !== expected) throw new BookError(409, '当前版本已变化，请刷新后重试');
    const { rows: [candidate] } = await client.query('SELECT id FROM book_versions WHERE book_id = $1 AND id = $2 AND status = $3', [book.id, version, 'accepted']);
    if (!candidate || !(await getChapters(client, book.id, version)).length) throw new BookError(400, '仅可采用含已确认章节的书籍版本');
    await client.query('UPDATE books SET current_book_version_id = $1, updated_by = $2 WHERE id = $3', [version, actor.id, book.id]);
    await audit(client, actor, book.id, 'book.version_adopted', 'book_version', version, request);
  });
}

export async function reviseChapter(db: Database, actor: Identity, bookId: string, chapterId: string, expected: string, content: string, request: string) {
  return db.transaction(async (client) => {
    const book = await getBook(client, actor.workspace_id, bookId, true);
    if (book.current_book_version_id !== expected) throw new BookError(409, '当前版本已变化，请刷新后重试');
    const chapters = await getChapters(client, book.id, expected);
    if (!chapters.some((chapter) => chapter.id === chapterId)) throw new BookError(404, '章节不存在');
    const version = randomUUID();
    await client.query(`INSERT INTO book_versions (id, book_id, parent_version_id, version_number, version_kind, status, title, created_by, accepted_by, accepted_at)
      SELECT $1, $2, $3, max(version_number) + 1, 'manual', 'accepted', $4, $5, $5, now() FROM book_versions WHERE book_id = $2`,
    [version, book.id, expected, book.title, actor.id]);
    for (const chapter of chapters) {
      await client.query(`INSERT INTO book_chapter_versions
        (id, book_id, chapter_id, book_version_id, parent_version_id, version_number, status, content_text, structured_content, source_section_ids, created_by, accepted_by, accepted_at)
        SELECT $1, $2, $3, $4, $5, max(version_number) + 1, 'accepted', $6, jsonb_build_object('title', $7::text), $8::jsonb, $9, $9, now()
        FROM book_chapter_versions WHERE chapter_id = $3`,
      [randomUUID(), book.id, chapter.id, version, chapter.revision_id, chapter.id === chapterId ? content : chapter.content_text, chapter.title, JSON.stringify(chapter.source_section_ids), actor.id]);
    }
    await client.query('UPDATE books SET current_book_version_id = $1, updated_by = $2 WHERE id = $3', [version, actor.id, book.id]);
    await reportStructure(client, actor, book.id, version);
    await audit(client, actor, book.id, 'book.chapter_revised', 'book_chapter', chapterId, request);
    return version;
  });
}

export async function adaptBook(db: Database, actor: Identity, bookId: string, version: string, name: string, key: string, request: string) {
  return db.transaction(async (client) => {
    await client.query('SELECT id FROM story_workspaces WHERE id = $1 FOR UPDATE', [actor.workspace_id]);
    const { rows: [existing] } = await client.query(`SELECT project_id, book_id, book_version_id, project_name FROM adaptation_source_snapshots
      WHERE workspace_id = $1 AND request_key = $2`, [actor.workspace_id, key]);
    if (existing) {
      if (existing.book_id !== bookId || existing.book_version_id !== version || existing.project_name !== name) {
        throw new BookError(409, '此请求编号已经用于其他改编');
      }
      return { id: String(existing.project_id), created: false };
    }
    const book = await getBook(client, actor.workspace_id, bookId, true);
    if (book.current_book_version_id !== version) throw new BookError(409, '当前版本已变化，请刷新后重试');
    const chapters = await getChapters(client, book.id, version);
    if (!chapters.length) throw new BookError(409, '当前版本没有可冻结的章节');
    const id = randomUUID();
    await client.query(`INSERT INTO story_projects (id, workspace_id, book_id, name, source_kind, source_book_version_id, created_by, updated_by)
      VALUES ($1, $2, $3, $4, 'book_adaptation', $5, $6, $6)`, [id, actor.workspace_id, book.id, name, version, actor.id]);
    await client.query(`INSERT INTO adaptation_source_snapshots (workspace_id, project_id, book_id, book_version_id, request_key, project_name, book_title)
      VALUES ($1, $2, $3, $4, $5, $6, $7)`, [actor.workspace_id, id, book.id, version, key, name, book.title]);
    for (const [index, chapter] of chapters.entries()) {
      await client.query(`INSERT INTO adaptation_source_chapters
        (project_id, book_id, book_version_id, chapter_id, chapter_version_id, position, title, content_text)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, [id, book.id, version, chapter.id, chapter.revision_id, index + 1, chapter.title, chapter.content_text]);
    }
    await client.query(`INSERT INTO story_audit_events (id, workspace_id, actor_id, project_id, action, request_id)
      VALUES ($1, $2, $3, $4, 'project.adapted', $5)`, [randomUUID(), actor.workspace_id, actor.id, id, request]);
    await audit(client, actor, book.id, 'book.adapted', 'story_project', id, request);
    return { id, created: true };
  });
}

export async function adaptationSource(db: Queries, workspace: string, project: string) {
  const { rows: [snapshot] } = await db.query<{ book_title: string; book_version_id: string }>(`SELECT book_title, book_version_id
    FROM adaptation_source_snapshots WHERE workspace_id = $1 AND project_id = $2`, [workspace, project]);
  if (!snapshot) return null;
  const { rows: chapters } = await db.query<{ title: string; content_text: string; chapter_version_id: string }>(`
    SELECT title, content_text, chapter_version_id FROM adaptation_source_chapters WHERE project_id = $1 ORDER BY position`, [project]);
  return { ...snapshot, chapters };
}
