import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { Pool } from 'pg';
import lockfile from 'proper-lockfile';

export interface Queries {
  query<T extends Record<string, unknown> = Record<string, any>>(sql: string, values?: unknown[]): Promise<{ rows: T[]; rowCount: number }>;
  exec(sql: string): Promise<void>;
}

export interface Database extends Queries {
  transaction<T>(work: (client: Queries) => Promise<T>): Promise<T>;
  end(): Promise<void>;
}

async function pgTransaction<T>(pool: Pool, work: (client: Queries) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(pgQueries(client));
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

function pgQueries(client: Pick<Pool, 'query'>): Queries {
  return {
    async query(sql, values) {
      const result = await client.query(sql, values);
      return { rows: result.rows, rowCount: result.rowCount ?? 0 };
    },
    async exec(sql) { await client.query(sql); },
  };
}

function liteQueries(client: Pick<PGlite, 'query' | 'exec'>): Queries {
  return {
    async query<T>(sql: string, values?: unknown[]) {
      const result = await client.query<T>(sql, values);
      return { rows: result.rows, rowCount: result.rows.length || (result.affectedRows ?? 0) };
    },
    async exec(sql) { await client.exec(sql); },
  };
}

export async function embeddedDatabase(dataDir: string): Promise<Database> {
  let release: (() => Promise<void>) | undefined;
  if (dataDir !== 'memory://') {
    await mkdir(dataDir, { recursive: true });
    dataDir = await realpath(dataDir);
    release = await lockfile.lock(dataDir, { stale: 60_000 });
  }
  try {
    const db = await PGlite.create({ dataDir });
    return {
      ...liteQueries(db),
      transaction: (work) => db.transaction((client) => work(liteQueries(client))),
      async end() {
        try { await db.close(); } finally { await release?.(); }
      },
    };
  } catch (error) {
    await release?.();
    throw error;
  }
}

export async function database(): Promise<Database> {
  const connectionString = process.env.DATABASE_URL;
  if (connectionString) {
    const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000 });
    return { ...pgQueries(pool), transaction: (work) => pgTransaction(pool, work), end: () => pool.end() };
  }
  if (process.env.NODE_ENV === 'production') throw new Error('DATABASE_URL is required in production');
  return embeddedDatabase(embeddedDataDir());
}

export function embeddedDataDir() {
  return process.env.STORY_DB_DIR ?? fileURLToPath(new URL('../../.tmp/postgres', import.meta.url));
}

export function transaction<T>(pool: Database, work: (client: Queries) => Promise<T>) {
  return pool.transaction(work);
}

const migrations = new URL('../../db/migrations/', import.meta.url);

export async function migrate(pool: Database, baselineBook = false) {
  const files = (await readdir(migrations)).filter((file) => /^\d+_.+\.sql$/.test(file)).sort();
  await transaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(701261145)');
    await client.query(`CREATE TABLE IF NOT EXISTS story_schema_migrations (
      filename text PRIMARY KEY, digest text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    for (const file of files) {
      const source = await readFile(new URL(file, migrations), 'utf8');
      const digest = createHash('sha256').update(source.replace(/\r\n/g, '\n')).digest('hex');
      const applied = await client.query('SELECT digest FROM story_schema_migrations WHERE filename = $1', [file]);
      if (applied.rowCount) {
        if (applied.rows[0].digest !== digest) throw new Error(`Applied migration changed: ${file}`);
        continue;
      }
      const legacyBook = file === '001_book_schema.sql' &&
        (await client.query("SELECT to_regclass('books') AS relation")).rows[0].relation !== null;
      if (legacyBook) {
        if (!baselineBook) throw new Error('Existing book schema. Confirm migration 001 and run migrate -- --baseline-book.');
        const tables = Array.from(source.matchAll(/^CREATE TABLE IF NOT EXISTS (\w+)/gm), (match) => match[1]);
        const result = await client.query(`SELECT relname FROM pg_class
          WHERE relname = ANY($1::text[]) AND relkind = 'r' AND pg_table_is_visible(oid)`, [tables]);
        if (result.rowCount !== tables.length) throw new Error('Incomplete legacy book schema');
      } else {
        const body = source.match(/^(?:\s*--[^\n]*\n|\s)*BEGIN;([\s\S]*)COMMIT;\s*$/i)?.[1];
        if (!body) throw new Error(`Missing transaction envelope: ${file}`);
        await client.exec(body);
      }
      await client.query('INSERT INTO story_schema_migrations (filename, digest) VALUES ($1, $2)', [file, digest]);
    }
  });
}
