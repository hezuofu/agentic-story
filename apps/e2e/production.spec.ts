import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rename, rm, unlink, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, request, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { provisionAccount } from '../backend/src/accounts.js';
import { createApp } from '../backend/src/app.js';
import { verifyRestoredMedia } from '../backend/src/backup.js';
import { embeddedDatabase, migrate } from '../backend/src/db.js';
import { runMediaJob } from '../backend/src/media.js';
import { createModelProfile } from '../backend/src/model-registry.js';
import { ProviderRejected, type MediaProvider } from '../backend/src/media-provider.js';
import { LocalMediaStore } from '../backend/src/media-store.js';
import { configuredMediaStore, migrateLocalMedia, S3MediaStore } from '../backend/src/media-store-s3.js';
import { runExportJob } from '../backend/src/render.js';

test('reviews episode scripts and shot candidates, then exports a playable MP4', async ({ page }, testInfo) => {
  const useS3 = process.env.STORY_TEST_S3 === '1';
  const testPrefix = process.env.STORY_TEST_S3_PREFIX?.replace(/[/]+$/, '');
  if (useS3 && (!process.env.STORY_S3_BUCKET || !testPrefix || !testPrefix.split('/').every((part) => /^[a-zA-Z0-9_-]+$/.test(part)))) {
    throw new Error('STORY_TEST_S3 requires STORY_S3_BUCKET and an explicit valid STORY_TEST_S3_PREFIX');
  }
  const directory = await mkdtemp(join(tmpdir(), 'story-ui-'));
  const runPrefix = `${testPrefix}/e2e-${randomUUID()}`;
  const store = useS3 ? configuredMediaStore({ ...process.env, STORY_S3_CACHE_DIR: directory,
    STORY_S3_PREFIX: runPrefix }) : new LocalMediaStore(directory);
  if (useS3 && !(store instanceof S3MediaStore)) throw new Error('STORY_TEST_S3 requires STORY_S3_BUCKET');
  const db = await embeddedDatabase('memory://');
  const origin = new URL('http://127.0.0.1');
  const { stdout: png } = await promisify(execFile)(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=orange:s=64x64',
    '-frames:v', '1', '-threads', '1', '-f', 'image2pipe', '-c:v', 'png', 'pipe:1'], { encoding: 'buffer', windowsHide: true });
  let calls = 0;
  const provider: MediaProvider = {
    id: 'browser-fixture', referenceKinds: ['image'],
    async submit(_kind, _model, _prompt, _key, input) {
      expect(input?.references).toHaveLength(1);
      if (++calls === 1) throw new ProviderRejected('fixture retry');
      return { state: 'ready', mime: 'image/png', bytes: png };
    },
    async poll() { throw new Error('Unexpected provider poll'); },
  };
  const server = createApp(db, origin, undefined, store, provider).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    origin.port = String((server.address() as AddressInfo).port);
    await migrate(db);
    /* 模型注册表登记 fixture 图像模型并设为默认（表即真值） */
    await createModelProfile(db, { key: 'fixture-image', displayName: 'Fixture 图像模型', modality: 'image', providerModelId: 'fixture', isDefault: true });
    const workspace = await provisionAccount(db, 'director@example.test', 'fixture-password');
    await page.goto(`${origin.origin}/login`);
    await page.getByLabel('邮箱').fill('director@example.test');
    await page.getByLabel('密码').fill('fixture-password');
    await page.getByRole('button', { name: '登录' }).click();
    await page.getByRole('link', { name: '导入剧本' }).click();
    await page.getByLabel('项目名称').fill('日光');
    await page.getByLabel('画幅').selectOption('16:9');
    await page.getByLabel('集数').fill('2');
    await page.getByLabel('剧本正文').fill('第1集：日光\nINT. ROOM - DAY\nA lamp flickers.\nEXT. WINDOW - DAY\nShe opens the window.\n第2集：月光\nEXT. GARDEN - NIGHT\nA person enters.');
    await page.getByRole('button', { name: '导入剧本' }).click();
    await expect(page).toHaveURL(/\?project=[^#]+#\/studio\/outline/);
    const root = `/projects/${new URL(page.url()).searchParams.get('project')}`;
    const post = (suffix: string, data: object | Buffer, headers = {}) => page.request.post(`${origin.origin}/api${root}${suffix}`, {
      headers: { Origin: origin.origin, ...headers }, data,
    });
    const json = async (response: ReturnType<typeof post>, status = 200) => {
      const result = await response;
      expect(result.status(), await result.text()).toBe(status);
      return result.json();
    };
    const get = (suffix: string) => json(page.request.get(`${origin.origin}/api${root}${suffix}`));
    const { episodes } = await get('/production');
    expect(episodes).toHaveLength(2);
    const episode = episodes[0].id;
    const episodePath = `/production/episodes/${episode}`;
    const { revisions: [revision] } = await get(`/writing?kind=script&episode=${episode}`);
    const accept = (id: string, expected = '') => post('/writing/decision', { kind: 'script', id, expected, episode, decision: 'accept' });
    expect((await accept(revision.id)).status()).toBe(204);
    const scene = await json(post('/writing/scenes', { episode, revision: revision.id, scene: 0, body: 'INT. ROOM - DAY\nA lamp flickers near the window.' }), 201);
    expect((await accept(scene.id, revision.id)).status()).toBe(204);
    expect((await get(`/writing?kind=script&episode=${episode}`)).revisions[0].body).toContain('A lamp flickers near the window');
    const entity = await (await post('/production/entities', { kind: 'prop', name: '台灯', description: '老式黄铜台灯' })).json();
    const uploaded = await page.request.post(`${origin.origin}/api${root}/media/assets?kind=image&name=Lamp`, {
      headers: { Origin: origin.origin, 'Content-Type': 'image/png' }, data: png,
    });
    expect(uploaded.status()).toBe(201);
    const asset = await uploaded.json();
    const entityMedia = `/production/entities/${entity.id}/media`;
    expect((await post(entityMedia, { intent: 'link', asset: `${asset.id}:${asset.version}` })).status()).toBe(204);
    expect((await post(entityMedia, { intent: 'adopt', asset: `${asset.id}:${asset.version}` })).status()).toBe(204);
    const initial = await json(post(`${episodePath}/boards`, { seconds: 5 }), 201);
    const layout = (await get(episodePath)).boards[0].scenes.flatMap((scene: { shots: Array<{ description: string }> }) => scene.shots);
    const lastIndex = layout.length - 1;
    const edited = await json(post(`${episodePath}/shot-edit`, { parent: initial.id, shot: lastIndex, description: layout[lastIndex].description, seconds: 5, entities: [entity.id] }), 201);
    expect((await post(`${episodePath}/adoption`, { id: edited.id, expected: '' })).status()).toBe(204);
    const getEpisode = async () => (await page.request.get(`${origin.origin}/api${root}${episodePath}`)).json();
    const record = await getEpisode();
    const shot = record.boards[0].scenes.flatMap((scene: { shots: unknown[] }) => scene.shots).length - 1;
    expect(shot).toBeGreaterThan(0);
    const zipUrl = `${origin.origin}${root}${episodePath}/assets.zip?board=${record.episode.adopted_board}`;
    expect((await page.request.get(zipUrl)).status()).toBe(409);
    const payload = { board: record.episode.adopted_board, shots: [shot], kind: 'image', key: randomUUID() };
    expect((await post(`${episodePath}/generation`, { ...payload, shots: undefined })).status()).toBe(400);
    const { jobs: [job] } = await json(post(`${episodePath}/generation`, payload), 202);
    const { jobs: [duplicate] } = await (await post(`${episodePath}/generation`, payload)).json();
    expect(duplicate).toEqual({ id: job.id, created: false });
    if (useS3) {
      const { rows } = await db.query<{ storage_key: string }>('SELECT DISTINCT storage_key FROM story_media_assets');
      for (const row of rows) await unlink(store.path(row.storage_key));
    }
    await runMediaJob(db, store, provider, 8);
    expect((await post(`${episodePath}/generation/${job.id}/retry`, {})).status()).toBe(204);
    await runMediaJob(db, store, provider, 8);
    expect((await post(`${episodePath}/generation`, { ...payload, key: randomUUID() })).status()).toBe(202);
    expect(await runMediaJob(db, store, provider, 8)).toBe(true);
    const { media: { jobs: versions } } = await getEpisode();
    expect(versions).toHaveLength(2);
    expect(versions.every((item: { status: string }) => item.status === 'succeeded')).toBe(true);
    const sourceFor = (item: { asset_id: string; asset_version: number }) => `${root}/media/assets/${item.asset_id}/${item.asset_version}`;
    const firstSource = sourceFor(versions[0]);
    expect(firstSource).not.toBe(sourceFor(versions[1]));
    const readOnly = await request.newContext({ baseURL: origin.origin, extraHTTPHeaders: { Origin: origin.origin } });
    try {
      await provisionAccount(db, 'observer@example.test', 'fixture-password');
      const member = await page.request.post(`${origin.origin}/team/members`, { headers: { Origin: origin.origin },
        form: { email: 'observer@example.test', role: 'viewer', active: 'true' }, maxRedirects: 0 });
      expect(member.status()).toBe(303);
      expect((await readOnly.post('/login', { form: { email: 'observer@example.test', password: 'fixture-password' }, maxRedirects: 0 })).status()).toBe(303);
      expect((await readOnly.post('/team/select', { form: { workspace }, maxRedirects: 0 })).status()).toBe(303);
      const readOnlyBoard = await readOnly.get(`/api${root}${episodePath}`);
      expect(readOnlyBoard.ok()).toBe(true);
      expect((await readOnlyBoard.json()).media.jobs).toHaveLength(2);
      expect((await readOnly.get(firstSource)).ok()).toBe(true);
      expect((await readOnly.post(`/api${root}${episodePath}/shot-media`, { data: {} })).status()).toBe(403);
      expect((await readOnly.post(`/api${root}${episodePath}/shot-candidates`, { data: {} })).status()).toBe(403);
      expect((await readOnly.post(`/api${root}${episodePath}/shot-structure`, { data: { action: 'add', parent: payload.board, scene: 0 } })).status()).toBe(403);
      expect((await readOnly.post(`/api${root}${episodePath}/timeline/from-shots`, { data: { board: payload.board, expected: '', audioMode: 'replace' } })).status()).toBe(403);
    } finally {
      await readOnly.dispose();
    }
    expect(await (await page.request.get(`${origin.origin}${firstSource}`)).body()).toEqual(png);
    expect((await post(`${episodePath}/shot-media`, { board: payload.board, shot, asset: `${versions[0].asset_id}:${versions[0].asset_version}`, expected: '' })).status()).toBe(204);
    for (let index = 0; index < shot; index++) {
      expect((await post(`${episodePath}/shot-media`, { board: payload.board, shot: index, asset: `${asset.id}:${asset.version}`, expected: '' })).status()).toBe(204);
    }
    const encodeFixture = async (args: string[]) => (await promisify(execFile)(process.env.FFMPEG_PATH ?? 'ffmpeg',
      ['-v', 'error', ...args, 'pipe:1'], { encoding: 'buffer', windowsHide: true })).stdout;
    const [video, audio] = await Promise.all([
      encodeFixture(['-f', 'lavfi', '-i', 'color=green:s=64x64:d=1', '-c:v', 'libx264', '-threads', '1', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4']),
      encodeFixture(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-f', 'wav']),
    ]);
    const candidateUrl = (kind: string, board = payload.board) => `${episodePath}/shot-candidates?kind=${kind}&name=fixture&shot=${shot}&board=${board}`;
    expect((await post(candidateUrl('image', 'stale-board'), png, { 'Content-Type': 'image/png' })).status()).toBe(409);
    expect((await post(candidateUrl('video'), png, { 'Content-Type': 'video/mp4' })).status()).toBe(400);
    for (const [kind, mime, name, bytes] of [
      ['image', 'image/png', '补充参考.png', png], ['video', 'video/mp4', '补拍.mp4', video], ['audio', 'audio/wav', '配音.wav', audio],
    ] as const) {
      expect((await post(candidateUrl(kind).replace('name=fixture', `name=${encodeURIComponent(name)}`), bytes, { 'Content-Type': mime })).status()).toBe(201);
      const { media } = await getEpisode();
      const item = media.candidates.find((file: { name: string }) => file.name === name);
      expect(item).toMatchObject({ shot_index: shot, kind, asset_version: 1 });
      expect(media.adopted.some((file: { asset_id: string }) => file.asset_id === item.asset_id)).toBe(false);
      const crossShot = await post(`${episodePath}/shot-media`, { board: payload.board, shot: 0, asset: `${item.asset_id}:${item.asset_version}`, expected: '' });
      expect(crossShot.status()).toBe(409);
      expect((await crossShot.json()).error).toBe('上传候选不属于当前镜头版本');
      expect(await (await page.request.get(`${origin.origin}${root}/media/assets/${item.asset_id}/${item.asset_version}`)).body()).toEqual(bytes);
      if (kind !== 'image') {
        expect((await post(`${episodePath}/shot-media`, { board: payload.board, shot, asset: `${item.asset_id}:${item.asset_version}`, expected: '' })).status()).toBe(204);
      }
    }
    const archive = await page.request.get(zipUrl);
    await expect(archive).toBeOK();
    expect(archive.headers()['content-disposition']).toContain('episode-1-assets.zip');
    const extracted = unzipSync(await archive.body());
    const imageNames = Array.from({ length: shot + 1 }, (_, index) => `shot-${String(index + 1).padStart(3, '0')}/image.png`);
    const finalShot = `shot-${String(shot + 1).padStart(3, '0')}`;
    expect(Object.keys(extracted).sort()).toEqual([...imageNames, `${finalShot}/video.mp4`, `${finalShot}/audio.wav`].sort());
    for (const name of imageNames) expect(Buffer.from(extracted[name])).toEqual(png);
    expect(Buffer.from(extracted[`${finalShot}/video.mp4`])).toEqual(video);
    expect(Buffer.from(extracted[`${finalShot}/audio.wav`])).toEqual(audio);
    expect((await page.request.get(zipUrl.replace(/board=.*/, 'board=stale'))).status()).toBe(409);
    const [source] = await db.query<{ storage_key: string }>('SELECT storage_key FROM story_media_assets WHERE id = $1 AND version = $2', [asset.id, asset.version]).then((result) => result.rows);
    const mediaPath = store.path(source.storage_key);
    await rename(mediaPath, `${mediaPath}.test-missing`);
    try {
      const response = await page.request.get(zipUrl);
      expect(response.status()).toBe(useS3 ? 200 : 409);
      if (useS3) expect(await response.body()).not.toHaveLength(0);
    } finally {
      await rename(`${mediaPath}.test-missing`, mediaPath);
    }
    expect((await post(`${episodePath}/timeline/from-shots`, { board: payload.board, expected: '' })).status()).toBe(201);
    const timelineUrl = `${origin.origin}/api${root}${episodePath}/timeline`;
    const getTimeline = async () => (await page.request.get(timelineUrl)).json();
    const imported = (await getTimeline()).current;
    const start = imported.tracks.video.slice(0, shot).reduce((sum: number, clip: { duration: number }) => sum + clip.duration, 0);
    const audioAsset = (await getEpisode()).media.adopted.find((entry: { kind: string; shot_index: number }) => entry.kind === 'audio' && entry.shot_index === shot);
    expect(imported.tracks.audio).toEqual([{ asset: audioAsset.asset_id, version: audioAsset.asset_version, at: start, start: 0,
      duration: imported.tracks.video[shot].duration, volume: 1 }]);
    const manual = { ...imported.tracks, audio: [{ ...imported.tracks.audio[0], at: 0, volume: 0.4 }],
      subtitles: [{ at: 0, duration: 1, text: '第一幕' }] };
    const updatePath = `${episodePath}/timeline/from-shots`;
    expect((await post(`${episodePath}/timeline`, { tracks: manual, expected: imported.id })).status()).toBe(201);
    expect((await post(updatePath, { board: payload.board, expected: imported.id, audioMode: 'replace' })).status()).toBe(409);
    expect((await post(updatePath, { board: payload.board, expected: imported.id, audioMode: 'unknown' })).status()).toBe(400);
    const current = (await getTimeline()).current;
    expect((await post(updatePath, { board: payload.board, expected: current.id, audioMode: 'preserve' })).status()).toBe(201);
    const preservedEdit = (await getTimeline()).current;
    expect(preservedEdit.tracks).toEqual(manual);
    expect((await post(updatePath, { board: payload.board, expected: preservedEdit.id, audioMode: 'replace' })).status()).toBe(201);
    const timeline = (await getTimeline()).current;
    expect(timeline.id).not.toBe(preservedEdit.id);
    expect(timeline.tracks).toEqual({ ...imported.tracks, subtitles: manual.subtitles });
    const queueExport = (mode: 'preview' | 'final') => json(post(`${episodePath}/timeline/exports`, { timeline: timeline.id, mode }), 202);
    await queueExport('preview');
    if (useS3) {
      const { rows } = await db.query<{ storage_key: string }>('SELECT DISTINCT storage_key FROM story_media_assets');
      for (const row of rows) await rm(store.path(row.storage_key), { force: true });
    }
    expect(await runExportJob(db, store)).toBe(true);
    const master = await queueExport('final');
    expect(await runExportJob(db, store)).toBe(true);
    expect((await getTimeline()).current).toEqual(timeline);
    const exportUrl = `${origin.origin}${root}${episodePath}/timeline/exports/${master.id}`;
    if (useS3) {
      const { rows: [row] } = await db.query<{ storage_key: string }>("SELECT storage_key FROM story_exports WHERE mode = 'final' AND storage_key IS NOT NULL");
      await unlink(store.path(row.storage_key));
    }
    const range = await page.request.get(exportUrl, { headers: { Range: 'bytes=4-7' } });
    expect(range.status()).toBe(206);
    expect((await range.body()).toString()).toBe('ftyp');
    const file = await page.request.get(exportUrl);
    expect(file.headers()['content-type']).toBe('video/mp4');
    expect((await file.body()).subarray(4, 8).toString()).toBe('ftyp');
    const exported = join(directory, 'master.mp4');
    await writeFile(exported, await file.body());
    const pcm = await encodeFixture(['-i', exported, '-map', '0:a:0', '-ac', '1', '-ar', '8000', '-f', 's16le']);
    const peak = (from: number, to: number) => {
      let level = 0;
      for (let i = Math.round(from * 8000); i < Math.round(to * 8000); i++) level = Math.max(level, Math.abs(pcm.readInt16LE(i * 2)));
      return level;
    };
    expect(peak(start - 0.5, start - 0.1)).toBeLessThan(30);
    expect(peak(start + 0.1, start + 0.5)).toBeGreaterThan(1000);
    expect(peak(start + 1.3, start + 1.7)).toBeLessThan(30);

    const episodeApi = `${origin.origin}/api${root}${episodePath}`;
    const savedBoard = async (id: string) => (await page.request.get(`${episodeApi}?board=${id}`)).json();
    const old = await savedBoard(payload.board);
    const original = old.boards.find((board: { id: string }) => board.id === payload.board);
    const structure = `${episodePath}/shot-structure`;
    const edit = (data: object) => post(structure, { parent: payload.board, ...data });
    expect((await edit({ action: 'up', shot: 0 })).status()).toBe(409);
    expect((await edit({ action: 'remove', shot: 0 })).status()).toBe(409);
    expect((await edit({ action: 'add', scene: 0, description: 'Invalid', seconds: 61 })).status()).toBe(400);
    expect((await edit({ action: 'add', scene: 99, description: 'Invalid', seconds: 5 })).status()).toBe(404);
    const foreign = await (await post('/production/episodes', { title: '另一剧集' })).json();
    expect((await post(`/production/episodes/${foreign.id}/shot-structure`, { parent: payload.board, action: 'add', scene: 0, description: 'Invalid', seconds: 5 })).status()).toBe(404);
    expect((await savedBoard(payload.board)).boards).toEqual(old.boards);

    const added = (await json(edit({ action: 'add', scene: 0, description: 'Insert shot', seconds: 5 }), 201)).id;
    const draft = await savedBoard(added);
    expect(draft.episode.adopted_board).toBe(payload.board);
    expect(draft.media).toMatchObject({ adopted: [], jobs: [], candidates: [] });
    expect(draft.boards.find((board: { id: string }) => board.id === added)).toMatchObject({ parent_id: payload.board });
    const addedBoard = draft.boards.find((board: { id: string }) => board.id === added);
    expect(addedBoard.scenes[0].shots[1].description).toBe('Insert shot');
    expect((await edit({ parent: added, action: 'down', shot: 1 })).status()).toBe(409);
    const moved = await json(edit({ parent: added, action: 'up', shot: 1 }), 201);
    expect(moved.shot).toBe(0);
    const restored = await json(edit({ parent: moved.id, action: 'down', shot: 0 }), 201);
    const revised = (await json(edit({ parent: restored.id, action: 'remove', shot: 1 }), 201)).id;
    expect((await savedBoard(revised)).boards.find((board: { id: string }) => board.id === revised).scenes).toEqual(original.scenes);
    expect((await post(`${episodePath}/adoption`, { id: revised, expected: payload.board })).status()).toBe(204);
    expect((await getEpisode()).episode.adopted_board).toBe(revised);
    expect((await savedBoard(revised)).media).toMatchObject({ adopted: [], jobs: [], candidates: [] });
    const preserved = await savedBoard(payload.board);
    expect(preserved.media).toEqual(old.media);
    expect(preserved.boards.find((board: { id: string }) => board.id === payload.board)).toEqual(original);
    for (let index = 0; index <= shot; index++) {
      expect((await post(`${episodePath}/shot-media`, { board: revised, shot: index, asset: `${asset.id}:${asset.version}`, expected: '' })).status()).toBe(204);
    }
    const emptyAudio = await post(updatePath, { board: revised, expected: timeline.id, audioMode: 'replace' });
    expect(emptyAudio.status()).toBe(409);
    expect((await emptyAudio.json()).error).toContain('未采用镜头音频');
    expect((await getTimeline()).current).toEqual(timeline);
    expect(await (await page.request.get(exportUrl)).body()).toEqual(await file.body());
    const savePath = `${episodePath}/timeline`;
    const winner = await json(post(savePath, { expected: timeline.id, tracks: timeline.tracks }), 201);
    const stale = await post(savePath, { expected: timeline.id, tracks: timeline.tracks });
    expect(stale.status()).toBe(409);
    expect((await getTimeline()).current.id).toBe(winner.id);
    expect((await post(savePath, { expected: winner.id, tracks: timeline.tracks })).status()).toBe(201);
    await page.goto(`${origin.origin}${root}/release`);
    const masterPath = new URL(exportUrl).pathname;
    await expect(page.getByRole('link', { name: '下载 MP4' }).and(page.locator(`a[href="${masterPath}?download=1"]`))).toBeVisible();
    await expect(page.getByRole('link', { name: '字幕', exact: true }).and(page.locator(`a[href="${masterPath}/captions"]`))).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await page.screenshot({ path: testInfo.outputPath('studio-release.png'), fullPage: true });
    if (useS3) {
      await test.step('migrate legacy media and read back assets and exports without a warm cache', async () => {
        const { rows } = await db.query<{ storage_key: string }>(`SELECT storage_key FROM story_media_assets
          UNION SELECT storage_key FROM story_exports WHERE status = 'succeeded'`);
        const oldStore = new LocalMediaStore(join(directory, 'legacy-media'));
        for (const { storage_key: key } of rows) expect(await oldStore.put(await store.read(key))).toBe(key);
        const migrated = (cache: string) => configuredMediaStore({ ...process.env,
          STORY_S3_CACHE_DIR: join(directory, cache), STORY_S3_PREFIX: `${runPrefix}/migration` });
        const destination = migrated('migration-cache');
        if (!(destination instanceof S3MediaStore)) throw new Error('Expected an S3 migration destination');
        expect(await verifyRestoredMedia(db, store)).toBe(rows.length);
        await expect(verifyRestoredMedia(db, destination)).rejects.toThrow('Restored media is unreadable');
        expect(await migrateLocalMedia(oldStore, destination)).toBe(rows.length);
        expect(await migrateLocalMedia(oldStore, destination)).toBe(rows.length);
        const coldStore = migrated('restore-cache');
        expect(await verifyRestoredMedia(db, coldStore)).toBe(rows.length);
        for (const { storage_key: key } of rows) expect(await coldStore.read(key)).toEqual(await oldStore.read(key));
      });
    }
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
    await db.end();
    if (directory.startsWith(join(tmpdir(), 'story-ui-'))) await rm(directory, { recursive: true, force: true });
  }
});
