import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import { provisionAccount } from '../backend/src/accounts.js';
import { createApp } from '../backend/src/app.js';
import { embeddedDatabase, migrate } from '../backend/src/db.js';
import { LocalMediaStore } from '../backend/src/media-store.js';
import { runExportJob } from '../backend/src/render.js';

test('uses the selected episode to adopt a Take, build a timeline and download the rendered master', async ({ page }) => {
  const directory = await mkdtemp(join(tmpdir(), 'story-spa-'));
  const db = await embeddedDatabase('memory://');
  const store = new LocalMediaStore(directory);
  const origin = new URL('http://127.0.0.1');
  const server = createApp(db, origin, undefined, store).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    origin.port = String((server.address() as AddressInfo).port);
    await migrate(db);
    await provisionAccount(db, 'new-workbench@example.test', 'fixture-password');
    await page.goto(`${origin.origin}/login`);
    await page.getByLabel('邮箱').fill('new-workbench@example.test');
    await page.getByLabel('密码').fill('fixture-password');
    await page.getByRole('button', { name: '登录' }).click();
    await expect(page.getByText('暂无项目')).toBeVisible();
    await page.getByRole('link', { name: '导入剧本' }).click();
    await page.getByLabel('项目名称').fill('新版制作');
    await page.getByLabel('画幅').selectOption('16:9');
    await page.getByLabel('集数').fill('2');
    await page.getByLabel('剧本正文').fill('第1集：日光\nINT. ROOM - DAY\nA lamp flickers.\n第2集：月光\nEXT. GARDEN - NIGHT\nA person enters.');
    await page.getByRole('button', { name: '导入剧本' }).click();
    await expect(page).toHaveURL(/\?project=[^#]+#\/studio\/outline/);
    const project = new URL(page.url()).searchParams.get('project');
    const root = `${origin.origin}/api/projects/${project}`;
    const get = async (path: string) => (await page.request.get(`${root}${path}`)).json();
    const post = (path: string, data: object | Buffer, mime?: string) => page.request.post(`${root}${path}`, {
      data, headers: { Origin: origin.origin, ...(mime ? { 'Content-Type': mime } : {}) },
    });
    const { episodes } = await get('/production');
    expect(episodes).toHaveLength(2);
    const [first, second] = episodes;
    const firstPath = `/production/episodes/${first.id}`;
    const secondPath = `/production/episodes/${second.id}`;
    const { revisions } = await get(`/writing?kind=script&episode=${second.id}`);
    expect(await post('/writing/decision', { kind: 'script', id: revisions[0].id, expected: '', episode: second.id, decision: 'accept' })).toBeOK();
    const created = await post(`${secondPath}/boards`, { seconds: 1 });
    expect(created).toBeOK();
    const { id: board } = await created.json();
    expect(await post(`${secondPath}/adoption`, { id: board, expected: '' })).toBeOK();
    const { stdout: png } = await promisify(execFile)(process.env.FFMPEG_PATH ?? 'ffmpeg', [
      '-v', 'error', '-f', 'lavfi', '-i', 'color=orange:s=64x64', '-frames:v', '1', '-threads', '1', '-f', 'image2pipe', '-c:v', 'png', 'pipe:1',
    ], { encoding: 'buffer', windowsHide: true });
    const boardData = await get(secondPath);
    const shotCount = boardData.boards[0].scenes.flatMap((scene: { shots: unknown[] }) => scene.shots).length;
    for (let shot = 0; shot < shotCount; shot++) {
      expect(await post(`${secondPath}/shot-candidates?kind=image&name=Garden-${shot}&shot=${shot}&board=${board}`, png, 'image/png')).toBeOK();
    }
    expect(await get(`/workflow/context?episode=${first.id}`)).toMatchObject({ episode: first.id, board: null });
    await page.goto(`${origin.origin}/projects/${project}${firstPath}`);
    await expect(page.getByRole('heading', { name: /第 1 集/ }).first()).toBeVisible();
    await page.getByText('切换剧集 ▾', { exact: true }).click();
    await page.getByRole('link', { name: /第 2 集/ }).first().click();
    await expect(page.getByRole('heading', { name: /第 2 集/ }).first()).toBeVisible();
    const adopt = page.getByRole('button', { name: '采用', exact: true });
    for (let shot = 0; shot < shotCount; shot++) {
      await expect(adopt).toHaveCount(shotCount - shot);
      await adopt.first().click();
    }
    await expect.poll(async () => (await get(secondPath)).media.adopted.length).toBe(shotCount);
    await page.reload();
    await expect(page.getByRole('button', { name: '采用', exact: true })).toHaveCount(0);
    await page.goto(`${origin.origin}/projects/${project}${secondPath}/timeline`);
    await expect(page).toHaveURL(new RegExp(`#/studio/timeline/${second.id}$`));
    await page.getByRole('button', { name: '从已采用镜头同步' }).click();
    await expect.poll(async () => (await get(`${secondPath}/timeline`)).current?.id).toBeTruthy();
    await expect(page.getByRole('button', { name: '从已采用镜头同步' })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: '时间线已同步' })).toBeVisible();
    await page.getByRole('button', { name: '导出前检查并导出' }).click();
    await expect.poll(async () => (await get('/workflow/exports')).items[0]).toMatchObject({ episode_id: second.id, width: 1280, height: 720 });
    await runExportJob(db, store);
    await page.getByRole('link', { name: '发行与本地化', exact: true }).click();
    await page.getByRole('button', { name: '刷新状态' }).click();
    const mp4 = page.getByRole('link', { name: '下载 MP4' });
    await expect(mp4).toBeVisible();
    const url = (await mp4.getAttribute('href'))!;
    const response = await page.request.get(`${origin.origin}${url}`);
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toContain('video/mp4');
    expect((await response.body()).subarray(4, 8).toString()).toBe('ftyp');
    const captions = (await page.getByRole('link', { name: '字幕' }).getAttribute('href'))!;
    expect(await (await page.request.get(`${origin.origin}${captions}`)).text()).toContain('WEBVTT');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
    await db.end();
    if (resolve(directory).startsWith(join(resolve(tmpdir()), 'story-spa-'))) await rm(directory, { recursive: true, force: true });
  }
});
