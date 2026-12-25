import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rename, rm, unlink } from 'node:fs/promises';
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
    id: 'browser-fixture', models: { image: 'fixture' }, referenceKinds: ['image'],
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
    await page.getByRole('button', { name: '导入草稿' }).click();
    const root = new URL(page.url()).pathname.replace(/\/writing$/, '');
    const post = (suffix: string, data: object | Buffer, headers = {}) => page.request.post(`${origin.origin}/api${root}${suffix}`, {
      headers: { Origin: origin.origin, ...headers }, data,
    });
    await page.getByRole('navigation', { name: '分集剧本' }).getByRole('link', { name: '第 1 集' }).click();
    await page.getByText(/待审核/).click();
    await expect(page.getByText(/A lamp flickers/)).toBeVisible();
    await page.getByRole('button', { name: '采用', exact: true }).click();
    const episode = new URL(page.url()).searchParams.get('episode');
    const episodePath = `/production/episodes/${episode}`;
    await page.getByText('INT. ROOM - DAY', { exact: true }).click();
    await page.getByLabel('场次正文').filter({ visible: true }).fill('INT. ROOM - DAY\nA lamp flickers near the window.');
    await page.getByRole('button', { name: '保存场次草稿' }).click();
    await page.getByText(/待审核/).click();
    await expect(page.getByText(/A lamp flickers near the window/)).toBeVisible();
    await page.getByRole('button', { name: '采用', exact: true }).click();
    const entity = await (await post('/production/entities', { kind: 'prop', name: '台灯', description: '老式黄铜台灯' })).json();
    const uploaded = await page.request.post(`${origin.origin}/api${root}/media/assets?kind=image&name=Lamp`, {
      headers: { Origin: origin.origin, 'Content-Type': 'image/png' }, data: png,
    });
    expect(uploaded.status()).toBe(201);
    const asset = await uploaded.json();
    const entityMedia = `/production/entities/${entity.id}/media`;
    expect((await post(entityMedia, { intent: 'link', asset: `${asset.id}:${asset.version}` })).status()).toBe(204);
    await page.getByRole('link', { name: '下一步：资产库' }).click();
    const categories = page.getByRole('navigation', { name: '资产类型' });
    await categories.getByRole('link', { name: /人物/ }).click();
    await expect(page.getByText('暂无人物')).toBeVisible();
    await categories.getByRole('link', { name: /道具/ }).click();
    await page.getByText('候选版本 (1)', { exact: true }).click();
    await page.getByRole('button', { name: '采用', exact: true }).click();
    await expect(page).toHaveURL(/\?kind=prop#entity-/);
    await expect(page.getByRole('img', { name: '台灯' })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('assets.png'), fullPage: true });
    await page.getByRole('link', { name: '下一步：分集视频' }).click();
    await expect(page.getByRole('navigation', { name: '制作阶段' }).getByRole('link', { name: '分集视频' })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.episode-list li')).toHaveCount(2);
    await page.locator(`.episode-list a[href="${root}${episodePath}"]`).click();
    await page.getByRole('button', { name: '从已采用剧本拆分' }).click();
    await page.getByText('编辑镜头', { exact: true }).last().click();
    await page.getByRole('checkbox', { name: '台灯', exact: true }).check();
    await page.getByRole('button', { name: '保存为新版本' }).click();
    await page.getByRole('button', { name: '采用分镜' }).click();
    const getEpisode = async () => (await page.request.get(`${origin.origin}/api${root}${episodePath}`)).json();
    const record = await getEpisode();
    const shot = record.boards[0].scenes.flatMap((scene: { shots: unknown[] }) => scene.shots).length - 1;
    expect(shot).toBeGreaterThan(0);
    const zipUrl = `${origin.origin}${root}${episodePath}/assets.zip?board=${record.episode.adopted_board}`;
    expect((await page.request.get(zipUrl)).status()).toBe(409);
    await expect(page.getByRole('link', { name: '批量下载已采用素材' })).toHaveCount(0);
    const batch = page.getByRole('button', { name: '批量生成图片' });
    await expect(batch).toBeDisabled();
    await page.getByRole('checkbox', { name: '全选镜头' }).check();
    await expect(page.locator('#batch-selection')).toHaveText(`已选 ${shot + 1} / ${shot + 1} 个镜头`);
    await page.getByRole('checkbox', { name: '全选镜头' }).uncheck();
    const row = page.locator(`#shot-${shot}`);
    await row.getByRole('checkbox', { name: '批量选中' }).check();
    const payload = { board: record.episode.adopted_board, shots: [shot], kind: 'image', key: await page.locator('#batch-generation input[name="key"]').inputValue() };
    await batch.click();
    const { media: { jobs: [job] } } = await getEpisode();
    const { jobs: [duplicate] } = await (await post(`${episodePath}/generation`, payload)).json();
    expect(duplicate).toEqual({ id: job.id, created: false });
    if (useS3) {
      const { rows } = await db.query<{ storage_key: string }>('SELECT DISTINCT storage_key FROM story_media_assets');
      for (const row of rows) await unlink(store.path(row.storage_key));
    }
    await runMediaJob(db, store, provider, 8);
    await page.reload();
    await page.getByRole('button', { name: '重试', exact: true }).click();
    await runMediaJob(db, store, provider, 8);
    expect((await post(`${episodePath}/generation`, { ...payload, key: randomUUID() })).status()).toBe(202);
    expect(await runMediaJob(db, store, provider, 8)).toBe(true);
    await page.reload();
    await row.getByText('任务与版本 (2)', { exact: true }).click();
    const versions = row.getByRole('link', { name: '查看版本' });
    const firstVersion = versions.first();
    const firstSource = await firstVersion.getAttribute('href');
    const secondSource = await versions.last().getAttribute('href');
    expect(firstSource).not.toBe(secondSource);
    const readOnly = await request.newContext({ baseURL: origin.origin, extraHTTPHeaders: { Origin: origin.origin } });
    try {
      await provisionAccount(db, 'observer@example.test', 'fixture-password');
      const member = await page.request.post(`${origin.origin}/team/members`, { headers: { Origin: origin.origin },
        form: { email: 'observer@example.test', role: 'viewer', active: 'true' }, maxRedirects: 0 });
      expect(member.status()).toBe(303);
      expect((await readOnly.post('/login', { form: { email: 'observer@example.test', password: 'fixture-password' }, maxRedirects: 0 })).status()).toBe(303);
      expect((await readOnly.post('/team/select', { form: { workspace }, maxRedirects: 0 })).status()).toBe(303);
      const readOnlyBoard = await readOnly.get(`${root}${episodePath}`);
      expect(readOnlyBoard.ok()).toBe(true);
      const html = await readOnlyBoard.text();
      expect(html).toContain('data-shot-preview="image"');
      expect(html).not.toContain('data-adopt-form=');
      expect(html).not.toContain('data-media-upload');
      expect(html).not.toContain('/shot-structure');
      expect((await readOnly.get(firstSource!)).ok()).toBe(true);
      expect((await readOnly.post(`/api${root}${episodePath}/shot-media`, { data: {} })).status()).toBe(403);
      expect((await readOnly.post(`/api${root}${episodePath}/shot-candidates`, { data: {} })).status()).toBe(403);
      expect((await readOnly.post(`/api${root}${episodePath}/shot-structure`, { data: { action: 'add', parent: payload.board, scene: 0 } })).status()).toBe(403);
      expect((await readOnly.post(`/api${root}${episodePath}/timeline/from-shots`, { data: { board: payload.board, expected: '', audioMode: 'replace' } })).status()).toBe(403);
    } finally {
      await readOnly.dispose();
    }
    const preview = page.getByRole('dialog');
    await page.route(new URL(firstSource!, origin).href, (route) => route.abort(), { times: 1 });
    await firstVersion.click();
    await expect(preview.getByText('素材加载失败')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(preview).toBeHidden();
    await expect(firstVersion).toBeFocused();
    await firstVersion.click();
    await expect(preview.getByRole('img')).toHaveAttribute('src', new URL(firstSource!, origin).href);
    await expect.poll(() => preview.getByRole('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await preview.getByRole('button', { name: '下一版本' }).click();
    await expect(preview.getByRole('img')).toHaveAttribute('src', new URL(secondSource!, origin).href);
    await expect(preview.getByRole('button', { name: '下一版本' })).toBeDisabled();
    await page.keyboard.press('ArrowLeft');
    await expect(preview.getByRole('img')).toHaveAttribute('src', new URL(firstSource!, origin).href);
    const [versionDownload] = await Promise.all([page.waitForEvent('download'), preview.getByRole('link', { name: '下载素材' }).click()]);
    expect(await readFile((await versionDownload.path())!)).toEqual(png);
    const [adoptedVersion] = await Promise.all([
      page.waitForResponse((response) => response.request().method() === 'POST' && response.url().endsWith('/shot-media')),
      preview.getByRole('button', { name: '采用此版本' }).click(),
    ]);
    expect(adoptedVersion.status()).toBe(303);
    await expect(row.getByRole('img')).toHaveAttribute('src', firstSource!);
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
    for (const [kind, label, mime, name, bytes] of [
      ['image', '参考图', 'image/png', '补充参考.png', png], ['video', '视频', 'video/mp4', '补拍.mp4', video], ['audio', '音频', 'audio/wav', '配音.wav', audio],
    ] as const) {
      await row.getByText(`上传${label}`, { exact: true }).click();
      const form = row.locator(`form[data-media-upload][action$="kind=${kind}"]`);
      await form.getByLabel(`选择${label}`).setInputFiles({ name, mimeType: mime, buffer: bytes });
      const [response] = await Promise.all([
        page.waitForResponse((res) => res.request().method() === 'POST' && res.url().includes('/shot-candidates?')),
        form.getByRole('button', { name: '上传候选' }).click(),
      ]);
      expect(response.status()).toBe(201);
      const uploaded = row.getByRole('link', { name, exact: true });
      await expect(uploaded).toBeVisible();
      const { media } = await getEpisode();
      const item = media.candidates.find((file: { name: string }) => file.name === name);
      expect(item).toMatchObject({ shot_index: shot, kind, asset_version: 1 });
      expect(media.adopted.some((file: { asset_id: string }) => file.asset_id === item.asset_id)).toBe(false);
      const crossShot = await post(`${episodePath}/shot-media`, { board: payload.board, shot: 0, asset: `${item.asset_id}:${item.asset_version}`, expected: '' });
      expect(crossShot.status()).toBe(409);
      expect((await crossShot.json()).error).toBe('上传候选不属于当前镜头版本');
      if (kind === 'image') continue;
      await uploaded.click();
      await expect(preview.getByRole('button', { name: '采用此版本' })).toBeVisible();
      const [adopted] = await Promise.all([
        page.waitForResponse((res) => res.request().method() === 'POST' && res.url().endsWith('/shot-media')),
        preview.getByRole('button', { name: '采用此版本' }).click(),
      ]);
      expect(adopted.status()).toBe(303);
      await expect(row.getByRole('link', { name: `预览${label}` })).toBeVisible();
    }
    await page.reload();
    await expect(row.getByRole('img')).toBeVisible();
    await row.getByRole('link', { name: '预览视频' }).click();
    const videoPlayer = preview.locator('video');
    await expect.poll(() => videoPlayer.evaluate((element) => element.videoWidth)).toBe(64);
    await videoPlayer.evaluate((element) => { element.muted = true; return element.play(); });
    await expect.poll(() => videoPlayer.evaluate((element) => element.currentTime)).toBeGreaterThan(0);
    await expect(preview.getByRole('button', { name: '采用此版本' })).toHaveCount(0);
    const playerBox = await preview.boundingBox();
    expect(playerBox!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await page.screenshot({ path: testInfo.outputPath('shot-preview.png') });
    await preview.getByRole('button', { name: '关闭预览' }).click();
    await expect(page.locator('#shot-preview video')).toHaveCount(0);
    await row.getByRole('link', { name: '预览音频' }).click();
    await expect.poll(() => preview.locator('audio').evaluate((element) => element.duration)).toBeGreaterThan(0);
    await preview.getByRole('button', { name: '关闭预览' }).click();
    const [single] = await Promise.all([page.waitForEvent('download'), row.getByRole('link', { name: '下载参考图' }).click()]);
    expect(await readFile((await single.path())!)).toEqual(png);
    const [archive] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: '批量下载已采用素材' }).click()]);
    expect(archive.suggestedFilename()).toBe('episode-1-assets.zip');
    const extracted = unzipSync(await readFile((await archive.path())!));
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
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await page.screenshot({ path: testInfo.outputPath('episode.png'), fullPage: true });
    await page.getByRole('button', { name: '从已采用镜头创建时间线' }).click();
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
    await page.reload();
    const update = page.getByRole('button', { name: '从镜头更新轨道' });
    const replace = page.getByRole('checkbox', { name: '用镜头音频替换现有音轨' });
    await expect(replace).not.toBeChecked();
    await update.click();
    const preservedEdit = (await getTimeline()).current;
    expect(preservedEdit.tracks).toEqual(manual);
    await replace.check();
    await update.click();
    const timeline = (await getTimeline()).current;
    expect(timeline.id).not.toBe(preservedEdit.id);
    expect(timeline.tracks).toEqual({ ...imported.tracks, subtitles: manual.subtitles });
    await page.getByRole('link', { name: '返回分镜' }).click();
    await page.getByRole('button', { name: '生成预览' }).click();
    if (useS3) {
      const { rows } = await db.query<{ storage_key: string }>('SELECT DISTINCT storage_key FROM story_media_assets');
      for (const row of rows) await rm(store.path(row.storage_key), { force: true });
    }
    expect(await runExportJob(db, store)).toBe(true);
    await page.reload();
    await expect(page.locator('video').first()).toBeVisible();
    await page.getByRole('link', { name: '返回分镜' }).click();
    await page.getByRole('button', { name: '导出 MP4' }).click();
    expect(await runExportJob(db, store)).toBe(true);
    await page.reload();
    expect((await getTimeline()).current).toEqual(timeline);
    const download = page.locator('li:target').getByRole('link', { name: '下载 MP4' });
    await expect(download).toBeVisible();
    const exportUrl = new URL((await download.getAttribute('href'))!, origin).href;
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
    const [exported] = await Promise.all([page.waitForEvent('download'), download.click()]);
    const pcm = await encodeFixture(['-i', (await exported.path())!, '-map', '0:a:0', '-ac', '1', '-ar', '8000', '-f', 's16le']);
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

    await page.getByRole('link', { name: '返回分镜' }).click();
    await expect(page.locator('#shot-0').getByRole('button', { name: '上移镜头' })).toBeDisabled();
    const firstScene = page.locator('.shot-scene').first();
    await firstScene.getByText('新增镜头', { exact: true }).click();
    await firstScene.getByLabel('画面描述', { exact: true }).filter({ visible: true }).fill('Insert shot');
    await firstScene.getByRole('button', { name: '新增并保存为草稿' }).click();
    await expect(page).toHaveURL(/\?board=[^#]+#shot-1$/);
    const added = new URL(page.url()).searchParams.get('board')!;
    const draft = await savedBoard(added);
    expect(draft.episode.adopted_board).toBe(payload.board);
    expect(draft.media).toMatchObject({ adopted: [], jobs: [], candidates: [] });
    expect(draft.boards.find((board: { id: string }) => board.id === added)).toMatchObject({ parent_id: payload.board });
    await expect(page.locator('#shot-1 .chapter-text')).toHaveText('Insert shot');
    await expect(page.locator('#shot-1').getByRole('button', { name: '下移镜头' })).toBeDisabled();

    await page.locator('#shot-1').getByRole('button', { name: '上移镜头' }).click();
    await expect(page).toHaveURL(/\?board=[^#]+#shot-0$/);
    await expect(page.locator('#shot-0 .chapter-text')).toHaveText('Insert shot');
    await page.locator('#shot-0').getByRole('button', { name: '下移镜头' }).click();
    await expect(page).toHaveURL(/\?board=[^#]+#shot-1$/);
    await page.locator('#shot-1').getByText('移除镜头', { exact: true }).click();
    await page.getByRole('button', { name: '确认移除' }).click();
    await expect(page).toHaveURL(/\?board=[^#]+#shot-0$/);
    const revised = new URL(page.url()).searchParams.get('board')!;
    expect((await savedBoard(revised)).boards.find((board: { id: string }) => board.id === revised).scenes).toEqual(original.scenes);
    await page.getByRole('button', { name: '采用分镜' }).click();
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
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await page.screenshot({ path: testInfo.outputPath('shot-structure.png'), fullPage: true });

    const timelinePath = `${episodePath}/timeline`;
    await page.goto(`${origin.origin}${root}${timelinePath}`);
    const overview = page.getByRole('region', { name: '轨道概览' });
    const firstClip = overview.locator('[data-kind="video"] button').first();
    const firstAsset = page.locator('[data-track="video"] [data-field="asset"]').first();
    await expect(overview.locator('.timeline-lane')).toHaveCount(3);
    await expect(overview.locator('[data-kind="audio"] button').first()).toBeVisible();
    await firstClip.click();
    await expect(firstAsset).toBeFocused();
    const before = await firstClip.getAttribute('title');
    const seconds = page.locator('[data-track="video"] [data-field="duration"]').first();
    const draftDuration = String(timeline.tracks.video[0].duration + 0.5);
    await seconds.fill(draftDuration);
    await expect(firstClip).not.toHaveAttribute('title', before!);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await overview.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath('timeline.png'), fullPage: true });
    const winner = await post(timelinePath, { expected: timeline.id, tracks: timeline.tracks });
    expect(winner.status()).toBe(201);
    await page.getByRole('button', { name: '保存时间线' }).click();
    await expect(page.getByRole('alert')).toContainText('当前修改仍保留在本页');
    await expect(seconds).toHaveValue(draftDuration);
    await expect(page.getByRole('link', { name: '在新标签页打开最新时间线' })).toBeVisible();
    expect((await getTimeline()).current.id).toBe((await winner.json()).id);
    await page.reload();
    const saved = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().endsWith(timelinePath));
    await page.getByRole('button', { name: '保存时间线' }).click();
    expect((await saved).status()).toBe(201);
    await expect(page.getByRole('alert')).toBeHidden();
    await page.getByRole('link', { name: '发行与本地化' }).click();
    await expect(page.getByRole('heading', { name: '成片母版' })).toBeVisible();
    await expect(page.getByRole('link', { name: '下载 MP4' })).toHaveAttribute('href', new URL(exportUrl).pathname + '?download=1');
    await expect(page.getByRole('link', { name: '下载字幕' })).toHaveAttribute('download', 'captions.vtt');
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
