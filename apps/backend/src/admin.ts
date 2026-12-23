import { readFile } from 'node:fs/promises';
import { provisionAccount } from './accounts.js';
import { backupEmbedded, restoreEmbedded, verifyRestoredMedia } from './backup.js';
import { database, embeddedDataDir, migrate } from './db.js';
import { LocalMediaStore } from './media-store.js';
import { configuredMediaStore, migrateLocalMedia, S3MediaStore } from './media-store-s3.js';

async function main() {
  const [command, arg, workspace, extra] = process.argv.slice(2);
  if (command === 'media-migrate-s3' && !arg) {
    const target = configuredMediaStore();
    if (!(target instanceof S3MediaStore)) throw new Error('STORY_S3_BUCKET is required');
    console.info(`Media objects uploaded: ${await migrateLocalMedia(new LocalMediaStore(), target)}`);
    return;
  }
  if (command === 'backup' && arg && !workspace) {
    if (process.env.STORY_S3_BUCKET) throw new Error('Embedded backup does not include S3 media');
    if (process.env.DATABASE_URL) throw new Error('Embedded backup requires local PGlite storage');
    console.info(await backupEmbedded(embeddedDataDir(), new LocalMediaStore().directory, arg));
    return;
  }
  if (command === 'restore' && arg && workspace && !extra) {
    console.info(await restoreEmbedded(arg, workspace));
    return;
  }
  const pool = await database();
  try {
    if (command === 'migrate' && (!arg || arg === '--baseline-book') && !workspace) {
      await migrate(pool, arg === '--baseline-book');
      console.info('Story migrations applied');
    } else if (command === 'media-verify-restore' && !arg) {
      console.info(`Restored media objects verified: ${await verifyRestoredMedia(pool, configuredMediaStore())}`);
    } else if (command === 'account' && arg && !extra) {
      const passwordFile = process.env.STORY_ACCOUNT_PASSWORD_FILE;
      if (!passwordFile) throw new Error('STORY_ACCOUNT_PASSWORD_FILE is required');
      const password = (await readFile(passwordFile, 'utf8')).replace(/^\uFEFF/, '').replace(/\r?\n$/, '');
      const id = await provisionAccount(pool, arg, password, workspace);
      console.info(`Workspace: ${id}`);
    } else {
      throw new Error('Expected migrate, account, backup, restore, media-migrate-s3, or media-verify-restore');
    }
  } finally {
    await pool.end();
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Command failed');
  process.exitCode = 1;
}
