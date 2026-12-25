import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { provisionAccount } from '../backend/src/accounts.js';
import { createApp } from '../backend/src/app.js';
import { embeddedDatabase, migrate } from '../backend/src/db.js';
import { assistant, Usage, type Model } from '@agentic-box/core';

test('signs in, creates an audited project, and protects it from another workspace', async ({ page }, testInfo) => {
  const db = await embeddedDatabase('memory://');
  const publicOrigin = new URL('http://127.0.0.1');
  const planModel: Model = {
    async getResponse() { return { output: [assistant('第一场 外景 广场 白天\n剪辑师打开录像。')], usage: new Usage() }; },
    async *getStreamedResponse() {
      yield { type: 'response_started' };
      yield { type: 'output_text_delta', delta: '工作台回复' };
      yield { type: 'response_done', response: { id: 'browser-model', output: [assistant('工作台回复')], usage: { requests: 1, inputTokens: 1, outputTokens: 1, totalTokens: 2 } } };
    },
  };
  const server = createApp(db, publicOrigin, planModel).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    publicOrigin.port = String((server.address() as AddressInfo).port);
    const origin = publicOrigin.origin;
    await migrate(db);
    const password = 'test-fixture-password';
    await provisionAccount(db, 'writer@example.test', password);
    await provisionAccount(db, 'neighbor@example.test', password);
    await page.goto(origin);
    await expect(page).toHaveURL(`${origin}/login`);
    await expect(page.getByRole('heading', { name: '登录剧场工作台' })).toBeVisible();
    await expect.poll(() => page.locator('.login-art img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    expect((await page.request.get(`${origin}/api/projects`)).status()).toBe(401);
    await page.getByLabel('邮箱').fill('writer@example.test');
    await page.getByLabel('密码').fill('invalid-password');
    await page.getByRole('button', { name: '登录' }).click();
    await expect(page.getByRole('alert')).toHaveText('邮箱或密码不正确');
    await page.getByLabel('邮箱').fill('writer@example.test');
    await page.getByLabel('密码').fill(password);
    await page.getByRole('button', { name: '登录' }).click();
    await expect(page.getByText('暂无项目')).toBeVisible();
    expect((await page.request.post(`${origin}/api/projects`, { headers: { Origin: 'https://other.example' }, data: { name: 'Blocked' } })).status()).toBe(403);
    await page.getByRole('link', { name: '新建项目' }).click();
    await page.getByLabel('项目名称').fill('第一部短剧');
    await page.getByRole('button', { name: '创建项目' }).click();
    await expect(page).toHaveURL(/\?project=[^#]+#\/studio\/outline/);
    const projectId = new URL(page.url()).searchParams.get('project');
    const projectPath = `/projects/${projectId}`;
    const post = (path: string, data: object) => page.request.post(`${origin}/api${path}`, { headers: { Origin: origin }, data });
    const get = async (path: string) => {
      const result = await page.request.get(`${origin}/api${path}`);
      await expect(result).toBeOK();
      return result.json();
    };
    expect(await get(projectPath)).toMatchObject({ name: '第一部短剧' });
    const audit = await db.query("SELECT id FROM story_audit_events WHERE project_id = $1 AND action = 'project.created'", [projectId]);
    expect(audit.rows).toHaveLength(1);
    const created = await post('/books', { title: '改编原著', text: '第一章 初见\n初版正文\n第二章 回家\n第二章原文' });
    expect(created.status()).toBe(201);
    const bookPath = `/books/${(await created.json()).id}`;
    const { version, chapters } = await get(bookPath);
    const adapted = await post(`${bookPath}/adapt`, { version, name: '改编项目', key: randomUUID() });
    expect(adapted.status()).toBe(201);
    const adaptedPath = `/projects/${(await adapted.json()).id}`;
    const change = await post(`${bookPath}/chapters/${chapters[0].id}`, { expected: version, content: '修改后正文' });
    await expect(change).toBeOK();
    expect((await get(adaptedPath)).source.chapters[0].content_text).toBe('初版正文');
    const chat = await post(`${adaptedPath}/writing/chat`, { message: '测试恢复', stream: true });
    await expect(chat).toBeOK();
    expect(await chat.text()).toContain('工作台回复');
    expect(JSON.stringify((await get(`${adaptedPath}/writing/chat`)).turns)).toContain('测试恢复');
    const taskUrl = `${origin}/api${projectPath}/studio/tasks`;
    expect(await get(`${projectPath}/studio/tasks`)).toEqual({ tasks: [] });
    await page.goto(origin);
    await expect(page.locator('#railNav')).toBeVisible();
    const initialTheme = await page.locator('html').getAttribute('data-theme');
    await page.getByLabel('账号', { exact: true }).click();
    await page.locator('.account-menu').getByRole('button', { name: '切换明暗主题' }).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', initialTheme!);
    await page.reload();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', initialTheme!);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await page.screenshot({ path: testInfo.outputPath('workbench-home.png'), fullPage: true });
    await page.getByLabel('账号', { exact: true }).click();
    await page.getByRole('button', { name: 'Log out' }).click();
    await page.getByLabel('邮箱').fill('neighbor@example.test');
    await page.getByLabel('密码').fill(password);
    await page.getByRole('button', { name: '登录' }).click();
    await expect(page.getByText('暂无项目')).toBeVisible();
    expect((await page.request.get(`${origin}/api${projectPath}`)).status()).toBe(404);
    expect((await page.request.get(`${origin}${projectPath}/production/episodes/unknown/assets.zip?board=unknown`)).status()).toBe(404);
    expect((await page.request.get(`${origin}/api${bookPath}`)).status()).toBe(404);
    expect((await page.request.get(taskUrl)).status()).toBe(404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await db.end();
  }
});

test('stores arbitrary project files in the configured local directory', async ({ page }) => {
  const db = await embeddedDatabase('memory://');
  const origin = new URL('http://127.0.0.1');
  const server = createApp(db, origin).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    origin.port = String((server.address() as AddressInfo).port);
    await migrate(db);
    await provisionAccount(db, 'files@example.test', 'fixture-password');
    await page.goto(`${origin.origin}/login`);
    await page.getByLabel('邮箱').fill('files@example.test');
    await page.getByLabel('密码').fill('fixture-password');
    await page.getByRole('button', { name: '登录' }).click();
    await page.getByRole('link', { name: '新建项目' }).click();
    await page.getByLabel('项目名称').fill('文件目录验证');
    await page.getByRole('button', { name: '创建项目' }).click();
    await expect(page).toHaveURL(/\?project=[^#]+#\/studio\/outline/);
    const projectPath = `/projects/${new URL(page.url()).searchParams.get('project')}`;
    const missingProject = await page.request.get(`${origin.origin}/api/projects/missing-project/files`);
    expect(missingProject.status()).toBe(404);
    const preflight = await page.request.get(`${origin.origin}/api${projectPath}/files`);
    expect(preflight.status()).toBe(200);
    expect((await preflight.json()).files).toEqual([]);
    const invalidName = await page.request.post(`${origin.origin}/api${projectPath}/files?name=%20`, {
      headers: { Origin: origin.origin, 'Content-Type': 'text/plain' }, data: 'notes',
    });
    expect(invalidName.status()).toBe(400);
    const content = Buffer.from('# production notes\\nshot 01\\n');
    await page.goto(`${origin.origin}${projectPath}/files`);
    await expect(page).toHaveURL(/#\/studio\/files$/);
    await page.getByLabel('附件').setInputFiles({ name: 'production-notes.md', mimeType: 'text/markdown', buffer: content });
    const posted = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().includes('/files?name='));
    await page.getByRole('button', { name: '上传文件' }).click();
    expect((await posted).status()).toBe(201);
    const link = page.getByRole('link', { name: '下载 production-notes.md' });
    await expect(link).toBeVisible();
    await page.reload();
    await expect(link).toBeVisible();
    const listing = await page.request.get(`${origin.origin}/api${projectPath}/files`);
    expect(listing.status()).toBe(200);
    expect((await listing.json()).files[0].name).toBe('production-notes.md');
    const downloadUrl = (await link.getAttribute('href'))!;
    const download = await page.request.get(`${origin.origin}${downloadUrl}`);
    expect(download.status()).toBe(200);
    expect(await download.body()).toEqual(content);
    expect(download.headers()['content-disposition']).toContain('production-notes.md');
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: '删除 production-notes.md' }).click();
    await expect(page.getByText('暂无项目文件')).toBeVisible();
    expect((await page.request.get(`${origin.origin}${downloadUrl}`)).status()).toBe(404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await db.end();
  }
});
