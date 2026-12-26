import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Pool } from 'pg';
import { afterEach, describe, expect, it } from 'vitest';
import { endSession, provisionAccount, sessionIdentity, startSession } from '../backend/src/accounts.js';
import { database, embeddedDatabase, migrate, type Database } from '../backend/src/db.js';
import { createProject, getProject, listProjects } from '../backend/src/projects.js';
import { adaptBook, adaptationSource, bookDetail, importBook, reviseChapter } from '../backend/src/books.js';

const password = 'test-fixture-password';
const testPg = process.env.STORY_TEST_POSTGRES;
const engines = testPg ? ['embedded', 'server'] : ['embedded'];

describe.each(engines)('%s database', (engine) => {
  let db: Database | undefined;
  let admin: Pool | undefined;
  let schema: string | undefined;

  async function open() {
    if (engine === 'embedded') return db = await embeddedDatabase('memory://');
    schema = `story_test_${randomUUID().replace(/-/g, '')}`;
    admin = new Pool({ connectionString: testPg });
    await admin.query(`CREATE SCHEMA ${schema}`);
    const adapterUrl = new URL(testPg!);
    adapterUrl.searchParams.set('options', `-c search_path=${schema}`);
    const previous = process.env.DATABASE_URL;
    process.env.DATABASE_URL = adapterUrl.href;
    try { return db = await database(); } finally {
      if (previous === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previous;
    }
  }

  afterEach(async () => {
    await db?.end();
    if (admin) {
      try { await admin.query(`DROP SCHEMA ${schema} CASCADE`); } finally { await admin.end(); }
    }
    db = undefined;
    admin = undefined;
  });

  it('installs the schema idempotently and scopes projects and audit events', async () => {
    const connection = await open();
    await migrate(connection);
    await migrate(connection);
    const workspace = await provisionAccount(connection, 'a@example.test', password);
    const other = await provisionAccount(connection, 'b@example.test', password);
    expect(await startSession(connection, 'a@example.test', 'wrong')).toBeNull();
    const token = await startSession(connection, 'A@example.test', password);
    const actor = await sessionIdentity(connection, token!);
    expect(actor?.workspace_id).toBe(workspace);
    const project = await createProject(connection, actor!, 'First project', 'test-request');
    expect(project.source_kind).toBe('original');
    expect(await listProjects(connection, workspace, 1)).toMatchObject({ items: [project], hasNext: false });
    expect(await getProject(connection, other, project.id)).toBeUndefined();
    expect((await connection.query('SELECT action, request_id FROM story_audit_events')).rows).toEqual([
      { action: 'project.created', request_id: 'test-request' },
    ]);
    await expect(connection.query(`INSERT INTO story_audit_events (id, workspace_id, actor_id, project_id, action, request_id)
      VALUES ('broken', $1, $2, $3, 'invalid', 'test')`, [other, actor!.id, project.id])).rejects.toMatchObject({ code: '23503' });
    await endSession(connection, token!);
    expect(await sessionIdentity(connection, token!)).toBeUndefined();
  });

  it('migrates original adaptation data in place and claims the old workspace once', async () => {
    const connection = await open();
    await connection.exec(await readFile(new URL('../db/migrations/001_book_schema.sql', import.meta.url), 'utf8'));
    await connection.query("INSERT INTO books (id, workspace_id, title, created_by, updated_by) VALUES ('old-book', 'old-workspace', 'Book', 'legacy', 'legacy')");
    await connection.query(`INSERT INTO adaptation_projects (id, workspace_id, book_id, name, created_by, updated_by)
      VALUES ('old-project', 'old-workspace', 'old-book', 'Adaptation', 'legacy', 'legacy')`);
    await expect(migrate(connection)).rejects.toThrow('--baseline-book');
    await migrate(connection, true);
    await migrate(connection);
    expect(await provisionAccount(connection, 'legacy@example.test', password, 'old-workspace')).toBe('old-workspace');
    const token = await startSession(connection, 'legacy@example.test', password);
    const actor = await sessionIdentity(connection, token!);
    expect(await getProject(connection, actor!.workspace_id, 'old-project')).toMatchObject({ id: 'old-project', source_kind: 'book_adaptation' });
    await expect(provisionAccount(connection, 'extra@example.test', password, 'old-workspace')).rejects.toThrow('already claimed');
    expect((await connection.query("SELECT id FROM story_users WHERE email = 'extra@example.test'")).rows).toEqual([]);
    const other = await provisionAccount(connection, 'other@example.test', password);
    await expect(connection.query(`INSERT INTO story_projects (id, workspace_id, book_id, name, source_kind, created_by, updated_by)
      VALUES ('bad', $1, 'old-book', 'Invalid', 'book_adaptation', 'test', 'test')`, [other])).rejects.toMatchObject({ code: '23503' });
  });

  it('freezes exact chapter revisions, deduplicates concurrent retries, and protects referenced versions', async () => {
    const connection = await open();
    await migrate(connection);
    const workspace = await provisionAccount(connection, 'book@example.test', password);
    const unauthorized = await provisionAccount(connection, 'other@example.test', password);
    const token = await startSession(connection, 'book@example.test', password);
    const actor = (await sessionIdentity(connection, token!))!;
    const book = await importBook(connection, actor, 'Book', '# Chapter 1\nOriginal one\n# Chapter 2\nOriginal two', 'book-import');
    await expect(bookDetail(connection, unauthorized, book)).rejects.toMatchObject({ status: 404 });
    const original = await bookDetail(connection, workspace, book);
    expect(original.report?.report_data.chapterCount).toBe(2);
    const key = randomUUID();
    const results = await Promise.all([
      adaptBook(connection, actor, book, original.version!, 'Pilot', key, 'first'),
      adaptBook(connection, actor, book, original.version!, 'Pilot', key, 'retry'),
    ]);
    const project = results[0].id;
    expect(results.map((item) => item.id)).toEqual([project, project]);
    expect(results.filter((item) => item.created)).toHaveLength(1);
    const revisedVersion = await reviseChapter(connection, actor, book, original.chapters[0].id, original.version!, 'Revised one', 'chapter-revise');
    const revised = await bookDetail(connection, workspace, book);
    expect(revised.version).toBe(revisedVersion);
    expect(revised.chapters[0].content_text).toBe('Revised one');
    expect((await adaptationSource(connection, workspace, project))?.chapters.map((item) => item.content_text)).toEqual(['Original one', 'Original two']);
    expect(await adaptationSource(connection, unauthorized, project)).toBeNull();
    await expect(adaptBook(connection, actor, book, original.version!, 'Pilot', key, 'late-retry')).resolves.toEqual({ id: project, created: false });
    await expect(adaptBook(connection, actor, book, revisedVersion, 'Pilot', key, 'key-conflict')).rejects.toMatchObject({ status: 409 });
    await expect(adaptBook(connection, actor, book, original.version!, 'Stale', randomUUID(), 'stale')).rejects.toMatchObject({ status: 409 });
    await expect(connection.query('DELETE FROM book_chapter_versions WHERE id = $1', [original.chapters[0].revision_id]))
      .rejects.toMatchObject({ code: expect.stringMatching(/^(23503|23001)$/) });
    await expect(connection.query('UPDATE adaptation_source_chapters SET content_text = $1 WHERE project_id = $2', ['Tampered', project])).rejects.toMatchObject({ code: '23514' });
  });
});

it('persists workspaces across embedded restarts and rejects simultaneous writers', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'story-pglite-'));
  const dataDir = join(temporary, 'data');
  try {
    const first = await embeddedDatabase(dataDir);
    try {
      await migrate(first);
      await provisionAccount(first, 'disk@example.test', password);
      await expect(embeddedDatabase(dataDir)).rejects.toMatchObject({ code: 'ELOCKED' });
    } finally { await first.end(); }
    const second = await embeddedDatabase(dataDir);
    try {
      await migrate(second);
      expect(await startSession(second, 'disk@example.test', password)).toEqual(expect.any(String));
    } finally { await second.end(); }
  } finally { await rm(temporary, { recursive: true, force: true }); }
}, 90_000);
