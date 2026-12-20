import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { provisionAccount, sessionIdentity, startSession } from '../backend/src/accounts.js';
import { backupEmbedded, restoreEmbedded } from '../backend/src/backup.js';
import { createApp } from '../backend/src/app.js';
import { embeddedDatabase, migrate } from '../backend/src/db.js';
import { changeJob, enqueueMedia, mediaList, runMediaJob, uploadMedia } from '../backend/src/media.js';
import { configuredMediaProvider, ProviderRejected, type MediaProvider } from '../backend/src/media-provider.js';
import { LocalMediaStore } from '../backend/src/media-store.js';
import { adoptBoard, createBoard, createEpisode } from '../backend/src/production.js';
import { runExportJob } from '../backend/src/render.js';
import { enqueueExport, getExport, parseTracks, saveTimeline } from '../backend/src/timeline.js';
import { decideDraft, importScript, revisions } from '../backend/src/writing.js';

const execute = promisify(execFile);

it('recovers media attempts and renders pinned footage, mixed audio and subtitles with FFmpeg', async () => {
  const root = await mkdtemp(join(tmpdir(), 'story-render-test-'));
  let db = await embeddedDatabase(join(root, 'database'));
  const store = new LocalMediaStore(join(root, '.media'));
  try {
    await migrate(db);
    await provisionAccount(db, 'render@example.test', 'fixture-password');
    const actor = (await sessionIdentity(db, (await startSession(db, 'render@example.test', 'fixture-password'))!))!;
    const project = await importScript(db, actor, 'Film', 'INT. TEST\nOpening shot.', 'import');
    const [draft] = await revisions(db, actor.workspace_id, project, 'script');
    await decideDraft(db, actor, project, 'script', draft.id, '', true, 'adopt');
    const episode = await createEpisode(db, actor, project, 'Pilot', 'episode');
    const board = await createBoard(db, actor, project, episode, {}, 'board');
    await adoptBoard(db, actor, project, episode, board, '', 'adopt-board');
    const pngFile = join(root, 'input.png');
    const wavFile = join(root, 'input.wav');
    await execute(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=64x64', '-frames:v', '1', '-threads', '1', pngFile]);
    await execute(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', wavFile]);
    const png = await readFile(pngFile);
    let submitted = 0;
    const provider: MediaProvider = { id: 'fixture', models: { image: 'fixture-model' },
      async submit() {
        if (++submitted === 1) throw new ProviderRejected('test failure');
        return { state: 'pending', id: 'remote-task' };
      },
      async poll() { return { state: 'ready', mime: 'image/png', bytes: png }; },
    };
    const input = { episode, board, shot: 0, kind: 'image' as const, key: randomUUID() };
    const job = await enqueueMedia(db, actor, project, provider, input, 'job');
    expect(await enqueueMedia(db, actor, project, provider, input, 'job-retry')).toEqual({ id: job.id, created: false });
    await runMediaJob(db, store, provider, 3);
    expect((await mediaList(db, actor, project)).jobs[0].status).toBe('failed');
    await changeJob(db, actor, project, job.id, 'retry', 'retry');
    await runMediaJob(db, store, provider, 3);
    await db.query('UPDATE story_generation_jobs SET next_run = now() WHERE id = $1', [job.id]);
    await db.end();
    db = await embeddedDatabase(join(root, 'database'));
    await runMediaJob(db, store, provider, 3);
    expect((await db.query('SELECT status FROM story_generation_attempts WHERE job_id = $1 ORDER BY number', [job.id])).rows.map((row) => row.status)).toEqual(['failed', 'succeeded']);
    await db.query('UPDATE story_workspaces SET media_daily_limit = 3 WHERE id = $1', [actor.workspace_id]);
    await enqueueMedia(db, actor, project, provider, { ...input, key: randomUUID() }, 'parallel-1');
    await enqueueMedia(db, actor, project, provider, { ...input, key: randomUUID() }, 'parallel-2');
    await Promise.all([runMediaJob(db, store, provider, 10), runMediaJob(db, store, provider, 10)]);
    expect(submitted).toBe(3);
    const quota = await db.query('SELECT count(*)::int AS total FROM story_generation_attempts WHERE workspace_id = $1', [actor.workspace_id]);
    expect(quota.rows[0].total).toBe(3);
    const [image] = (await mediaList(db, actor, project)).assets;
    const audio = await uploadMedia(db, store, actor, project, 'audio', 'Tone', 'audio/wav', await readFile(wavFile), 'upload');
    const tracks = parseTracks({ video: [{ asset: image.id, version: image.version, start: 0, duration: 2 }],
      audio: [{ asset: audio.id, version: audio.version, start: 0, at: 0.1, duration: 1, volume: 0.5 }],
      subtitles: [{ at: 0.25, duration: 1, text: '字幕测试' }],
    });
    const timeline = await saveTimeline(db, actor, project, episode, tracks, '', 'timeline');
    const preview = await enqueueExport(db, actor, project, episode, timeline, 'preview', 'preview');
    const final = await enqueueExport(db, actor, project, episode, timeline, 'final', 'final');
    await db.query("UPDATE story_exports SET status = 'running', lease = 'stale', lease_until = now() - interval '1 minute' WHERE id = $1", [preview.id]);
    const newTimeline = await saveTimeline(db, actor, project, episode, parseTracks({ video: [{ asset: image.id, version: 1, duration: 3 }] }), timeline, 'new');
    expect(newTimeline).not.toBe(timeline);
    await expect(db.query('DELETE FROM story_media_assets WHERE id = $1 AND version = 1', [image.id])).rejects.toBeDefined();
    expect(await runExportJob(db, store)).toBe(true);
    expect(await runExportJob(db, store)).toBe(true);
    expect((await getExport(db, actor, project, episode, preview.id)).status).toBe('succeeded');
    const rendered = await getExport(db, actor, project, episode, final.id);
    expect(rendered).toMatchObject({ status: 'succeeded', timeline_id: timeline, width: 720, height: 1280 });
    const probe = await execute(process.env.FFPROBE_PATH ?? 'ffprobe', ['-v', 'error', '-show_entries',
      'stream=codec_name,width,height:format=duration', '-of', 'json', store.path(rendered.storage_key!)]);
    const result = JSON.parse(probe.stdout);
    expect(result.streams).toEqual(expect.arrayContaining([{ codec_name: 'h264', width: 720, height: 1280 }, { codec_name: 'aac' }, { codec_name: 'mov_text' }]));
    expect(Number(result.format.duration)).toBeCloseTo(2, 1);
    const origin = new URL('http://127.0.0.1');
    const server = createApp(db, origin, undefined, store).listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      origin.port = String((server.address() as AddressInfo).port);
      const token = await startSession(db, 'render@example.test', 'fixture-password');
      const headers = { Cookie: `story_session=${token}` };
      const stream = `/projects/${project}/production/episodes/${episode}/timeline/exports/${final.id}`;
      const response = await fetch(new URL(stream, origin), { headers: { ...headers, Range: 'bytes=0-99' } });
      expect(response.status).toBe(206);
      expect(response.headers.get('content-type')).toBe('video/mp4');
      expect((await response.arrayBuffer()).byteLength).toBe(100);
      const captions = await fetch(new URL(`${stream}/captions`, origin), { headers });
      expect(await captions.text()).toContain('字幕测试');
    } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
    await db.end();
    const backup = await backupEmbedded(join(root, 'database'), store.directory, join(root, 'backup'));
    const restored = await restoreEmbedded(backup, join(root, 'restore'));
    db = await embeddedDatabase(join(restored, 'database'));
    await migrate(db);
    const restoredExport = await getExport(db, actor, project, episode, final.id);
    const restoredMedia = new LocalMediaStore(join(restored, 'media'));
    expect(restoredExport.storage_key).toBe(rendered.storage_key);
    expect(await restoredMedia.read(restoredExport.storage_key!)).toEqual(await store.read(rendered.storage_key!));
  } finally {
    await db.end().catch(() => {});
    if (root.startsWith(join(tmpdir(), 'story-render-test-'))) await rm(root, { recursive: true, force: true });
  }
}, 60_000);

it.runIf(process.env.STORY_TEST_LOCAL_TTS === '1')('generates a real English WAV through the local speech adapter', async () => {
  const provider = configuredMediaProvider({ ...process.env, STORY_MEDIA_BASE_URL: undefined, STORY_LOCAL_ENGLISH_TTS: '1' })!;
  const voice = await provider.submit('audio', 'flite-en', 'The red cup sits beside the window.', 'voice-check');
  expect(voice).toMatchObject({ state: 'ready', mime: 'audio/wav' });
  if (voice.state === 'ready') {
    const bytes = Buffer.from(voice.bytes);
    expect(bytes.length).toBeGreaterThan(1000);
    expect(bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
  }
});
