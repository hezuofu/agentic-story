import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { provisionAccount, sessionIdentity, startSession } from '../backend/src/accounts.js';
import { embeddedDatabase, migrate } from '../backend/src/db.js';
import { changeJob, enqueueMedia, findAsset, mediaList, runMediaJob } from '../backend/src/media.js';
import { configuredMediaProvider } from '../backend/src/media-provider.js';
import { createModelProfile } from '../backend/src/model-registry.js';
import { LocalMediaStore } from '../backend/src/media-store.js';
import { adoptBoard, createBoard, createEpisode } from '../backend/src/production.js';
import { decideDraft, importScript, revisions } from '../backend/src/writing.js';

it.runIf(process.env.STORY_TEST_LIVE_MEDIA === '1')('retries a rejected live image job and publishes validated media', async () => {
  const provider = configuredMediaProvider();
  const unauthenticated = configuredMediaProvider({ ...process.env, STORY_MEDIA_API_KEY: undefined });
  if (!provider || !unauthenticated || !process.env.STORY_IMAGE_MODEL || !process.env.STORY_MEDIA_API_KEY) {
    throw new Error('Live media acceptance requires a configured media provider, image model and API key');
  }
  const dir = await mkdtemp(join(tmpdir(), 'story-live-media-'));
  const db = await embeddedDatabase('memory://');
  const store = new LocalMediaStore(dir);
  try {
    await migrate(db);
    /* 模型登记进注册表并设为默认（表即真值） */
    await createModelProfile(db, { key: 'live-image', displayName: 'Live image model', modality: 'image', providerModelId: process.env.STORY_IMAGE_MODEL, isDefault: true });
    const email = 'live-media@example.test';
    const password = 'test-fixture-password';
    await provisionAccount(db, email, password);
    const actor = (await sessionIdentity(db, (await startSession(db, email, password))!))!;
    const script = ['INT. ROOM', 'A red cup beside a window.'].join('\n');
    const project = await importScript(db, actor, 'Live media acceptance', script, 'import');
    const [draft] = await revisions(db, actor.workspace_id, project, 'script');
    await decideDraft(db, actor, project, 'script', draft.id, '', true, 'adopt');
    const episode = await createEpisode(db, actor, project, 'Pilot', 'episode');
    const board = await createBoard(db, actor, project, episode, {}, 'board');
    await adoptBoard(db, actor, project, episode, board, '', 'adopt-board');
    const job = await enqueueMedia(db, actor, project, provider, { episode, board, shot: 0, kind: 'image', key: randomUUID() }, 'enqueue');
    await runMediaJob(db, store, unauthenticated, 2);
    expect((await mediaList(db, actor, project)).jobs[0].status).toBe('failed');
    expect((await mediaList(db, actor, project)).assets).toHaveLength(0);
    await changeJob(db, actor, project, job.id, 'retry', 'retry');
    await runMediaJob(db, store, provider, 2);
    const { jobs, assets } = await mediaList(db, actor, project);
    expect(jobs[0]).toMatchObject({ id: job.id, status: 'succeeded', attempts: 2 });
    expect(assets).toHaveLength(1);
    const asset = await findAsset(db, actor, project, assets[0].id, assets[0].version);
    expect(asset.job_id).toBe(job.id);
    await store.inspect(asset.storage_key, 'image', asset.mime_type);
  } finally {
    await db.end();
    await rm(dir, { recursive: true, force: true });
  }
}, 90_000);
