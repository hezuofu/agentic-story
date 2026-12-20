import { readFile } from 'node:fs/promises';
import { provisionAccount } from './accounts.js';
import { backupEmbedded, restoreEmbedded } from './backup.js';
import { database, embeddedDataDir, migrate } from './db.js';
import { LocalMediaStore } from './media-store.js';

async function main() {
  const [command, arg, workspace, extra] = process.argv.slice(2);
  if (command === 'backup' && arg && !workspace) {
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
    } else if (command === 'account' && arg && !extra) {
      const passwordFile = process.env.STORY_ACCOUNT_PASSWORD_FILE;
      if (!passwordFile) throw new Error('STORY_ACCOUNT_PASSWORD_FILE is required');
      const password = (await readFile(passwordFile, 'utf8')).replace(/^\uFEFF/, '').replace(/\r?\n$/, '');
      const id = await provisionAccount(pool, arg, password, workspace);
      console.info(`Workspace: ${id}`);
    } else {
      throw new Error('Expected migrate [--baseline-book] or account <email> [legacy-workspace-id]');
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
