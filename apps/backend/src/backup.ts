import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import lockfile from 'proper-lockfile';
import type { Queries } from './db.js';
import type { LocalMediaStore } from './media-store.js';

export async function verifyRestoredMedia(db: Queries, store: LocalMediaStore) {
  let after = '';
  let checked = 0;
  for (;;) {
    const { rows } = await db.query<{ storage_key: string }>(`SELECT storage_key FROM (
      SELECT storage_key FROM story_media_assets WHERE storage_key > $1
      UNION SELECT storage_key FROM story_exports WHERE storage_key > $1 AND status = 'succeeded'
    ) AS objects ORDER BY storage_key LIMIT 256`, [after]);
    if (!rows.length) return checked;
    for (const { storage_key: key } of rows) {
      const hash = createHash('sha256');
      try {
        for await (const chunk of createReadStream(await store.localPath(key))) hash.update(chunk);
      } catch (error) {
        throw new Error(`Restored media is unreadable: ${key}`, { cause: error });
      }
      if (hash.digest('hex') !== key) throw new Error(`Restored media failed integrity check: ${key}`);
      checked++;
      after = key;
    }
  }
}

function contains(parent: string, child: string) {
  const path = relative(parent, child);
  return path === '' || (!path.startsWith('..') && !isAbsolute(path));
}

async function assertDestinationAbsent(target: string) {
  try { await stat(target); throw new Error('Destination already exists'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
}

async function publishBundle(stage: string, target: string) {
  for (let attempt = 0; ; attempt++) {
    await assertDestinationAbsent(target);
    try { await rename(stage, target); return; }
    catch (error) {
      // On Windows a newly copied tree can briefly have an open handle that blocks rename.
      const code = (error as NodeJS.ErrnoException).code;
      if (process.platform !== 'win32' || attempt >= 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(code ?? '')) throw error;
      await delay(80 * 2 ** attempt);
    }
  }
}

async function makeBundle(destination: string, sources: string[], copy: (stage: string) => Promise<void>) {
  const absolute = resolve(destination);
  const parent = await realpath(dirname(absolute));
  const target = join(parent, basename(absolute));
  for (const source of sources) {
    if (contains(source, target) || contains(target, source)) throw new Error('Backup destination overlaps its source');
  }
  await assertDestinationAbsent(target);
  const stage = await mkdtemp(join(parent, '.story-backup-'));
  try {
    await copy(stage);
    await publishBundle(stage, target);
    return target;
  } finally {
    if (dirname(stage) === parent && basename(stage).startsWith('.story-backup-')) await rm(stage, { recursive: true, force: true });
  }
}

async function copyMedia(source: string, destination: string) {
  await mkdir(destination);
  let entries;
  try { entries = await readdir(source, { withFileTypes: true }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
  for (const entry of entries) {
    if (entry.isFile() && /^[a-f0-9]{64}$/.test(entry.name)) await cp(join(source, entry.name), join(destination, entry.name), { force: false, errorOnExist: true });
  }
}

export async function backupEmbedded(database: string, media: string, destination: string) {
  const source = await realpath(database);
  const mediaRoot = await realpath(media).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return resolve(media);
  });
  const release = await lockfile.lock(source, { stale: 60_000 });
  try {
    return await makeBundle(destination, [source, mediaRoot], async (stage) => {
      await cp(source, join(stage, 'database'), { recursive: true, force: false, errorOnExist: true });
      await copyMedia(mediaRoot, join(stage, 'media'));
      await writeFile(join(stage, 'manifest.json'), JSON.stringify({ format: 'story-embedded-v1', createdAt: new Date().toISOString() }));
    });
  } finally { await release(); }
}

export async function restoreEmbedded(backup: string, destination: string) {
  const source = await realpath(backup);
  const manifest = JSON.parse(await readFile(join(source, 'manifest.json'), 'utf8'));
  if (manifest.format !== 'story-embedded-v1') throw new Error('Unknown Story backup format');
  return makeBundle(destination, [source], async (stage) => {
    await cp(join(source, 'database'), join(stage, 'database'), { recursive: true, force: false, errorOnExist: true });
    await copyMedia(join(source, 'media'), join(stage, 'media'));
  });
}
