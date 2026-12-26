import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { provisionAccount } from '../backend/src/accounts.js';
import { embeddedDatabase, migrate } from '../backend/src/db.js';

it('upgrades a populated 020 schema, retaining history and reconciling balances', async () => {
  const db = await embeddedDatabase('memory://');
  try {
    const folder = new URL('../db/migrations/', import.meta.url);
    const oldFiles = (await readdir(folder)).filter((file) => /^\d+_.*\.sql$/.test(file) && Number(file.slice(0, 3)) <= 20).sort();
    await db.exec(`CREATE TABLE story_schema_migrations (filename text PRIMARY KEY, digest text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    for (const file of oldFiles) {
      const source = (await readFile(new URL(file, folder), 'utf8')).replace(/\r\n/g, '\n');
      await db.exec(source);
      await db.query('INSERT INTO story_schema_migrations (filename,digest) VALUES ($1,$2)', [file, createHash('sha256').update(source).digest('hex')]);
    }
    const workspace = await provisionAccount(db, 'upgrade@example.test', 'fixture-upgrade-password');
    await db.query("INSERT INTO story_credit_ledger (workspace_id,id,title,delta,balance) VALUES ($1,'old-entry','Legacy',100,100)", [workspace]);
    await db.query("INSERT INTO story_credit_orders (workspace_id,id,title,amount) VALUES ($1,'ord-seed-1','Sample','¥ 50')", [workspace]);
    await db.query(`INSERT INTO story_credit_packages (workspace_id,id,kind,name,credits,price)
      VALUES ($1,'old-pack','general','Legacy pack','1,500','¥ 50')`, [workspace]);
    await db.query("INSERT INTO story_skill_categories (workspace_id,name) VALUES ($1,'Old')", [workspace]);
    await db.query(`INSERT INTO story_skills (workspace_id,id,name,category,description,tag,favorite)
      VALUES ($1,'old-skill','Legacy skill','Old','Legacy content','test',true)`, [workspace]);
    await migrate(db);
    await migrate(db);
    const ledger = await db.query('SELECT id,delta,balance FROM story_credit_ledger WHERE workspace_id = $1 ORDER BY id', [workspace]);
    expect(ledger.rows).toEqual([
      { id: 'ledger-migration-reconciliation', delta: 2380, balance: 2480 },
      { id: 'old-entry', delta: 100, balance: 100 },
    ]);
    expect((await db.query('SELECT id FROM story_credit_orders WHERE workspace_id = $1', [workspace])).rows).toEqual([]);
    expect((await db.query('SELECT grant_credits,price_minor FROM story_credit_packages WHERE workspace_id = $1', [workspace])).rows).toEqual([
      { grant_credits: 1500, price_minor: 5000 },
    ]);
    expect((await db.query(`SELECT s.active_version,v.description,f.user_id FROM story_skills s
      JOIN story_skill_versions v ON (v.workspace_id,v.skill_id,v.version) = (s.workspace_id,s.id,s.active_version)
      JOIN story_skill_favorites f ON (f.workspace_id,f.skill_id) = (s.workspace_id,s.id)
      WHERE s.workspace_id = $1`, [workspace])).rows).toMatchObject([
      { active_version: 1, description: 'Legacy content', user_id: expect.any(String) },
    ]);
  } finally {
    await db.end();
  }
}, 120_000);
