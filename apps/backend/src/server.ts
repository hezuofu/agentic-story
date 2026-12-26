import { once } from 'node:events';
import { createApp } from './app.js';
import { database, migrate } from './db.js';
import { configuredTextModel } from './text-model.js';
import { configuredMediaProvider } from './media-provider.js';
import { configuredMediaStore } from './media-store-s3.js';
import { startMediaWorker } from './media.js';
import { seedLocalCapabilities, seedRegistryDefaults } from './model-registry.js';
import { startExportWorker } from './render.js';
import { provisionAccount } from './accounts.js';

try {
  const port = Number(process.env.PORT ?? 4100);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535');
  if (process.env.NODE_ENV === 'production' && !process.env.STORY_ORIGIN) throw new Error('STORY_ORIGIN is required in production');
  const origin = new URL(process.env.STORY_ORIGIN ?? `http://127.0.0.1:${port}`);
  const host = process.env.STORY_HOST ?? '127.0.0.1';
  const developmentLogin = process.env.STORY_DEV_LOGIN === '1';
  if (developmentLogin && (process.env.NODE_ENV === 'production' || process.env.DATABASE_URL || !['127.0.0.1', '::1'].includes(host))) {
    throw new Error('Development login requires a loopback server and an embedded development database');
  }
  if (!['http:', 'https:'].includes(origin.protocol) || origin.href !== `${origin.origin}/`) throw new Error('Invalid STORY_ORIGIN');
  if (process.env.NODE_ENV === 'production' && origin.protocol !== 'https:') throw new Error('Production requires an HTTPS public origin');
  const budget = Number(process.env.STORY_MEDIA_DAILY_LIMIT ?? '8');
  if (!Number.isSafeInteger(budget) || budget < 1 || budget > 1000) throw new Error('Invalid media daily limit');
  const provider = configuredMediaProvider();
  const mediaStore = configuredMediaStore();
  const db = await database();
  try {
    await migrate(db);
    await seedRegistryDefaults(db);
    await seedLocalCapabilities(db);
    if (developmentLogin) {
      const email = 'studio@localhost.test';
      if (!(await db.query('SELECT id FROM story_users WHERE email = $1', [email])).rowCount) {
        await provisionAccount(db, email, 'AgenticStory2026');
      }
    }
    const server = createApp(db, origin, configuredTextModel(), mediaStore, provider).listen(port, host);
    await once(server, 'listening');
    console.info(`Story is listening at ${origin.origin}`);
    const stopWorker = provider ? startMediaWorker(db, mediaStore, provider, budget) : undefined;
    const stopExports = startExportWorker(db, mediaStore);
    let stopping = false;
    const stop = () => {
      if (stopping) return;
      stopping = true;
      server.close(async (error) => {
        try { await Promise.all([stopWorker?.(), stopExports()]); await db.end(); } catch { process.exitCode = 1; }
        if (error) process.exitCode = 1;
      });
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  } catch (error) {
    await db.end();
    throw error;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Story startup failed');
  process.exitCode = 1;
}
