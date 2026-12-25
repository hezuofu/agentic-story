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
    await expect(page.getByRole('heading', { name: '第一部短剧' })).toBeVisible();
    const projectPath = new URL(page.url()).pathname;
    const adoptAndProduce = async () => {
      await page.getByText(/待审核/).click();
      await page.getByRole('button', { name: '采用', exact: true }).click();
      await page.getByRole('link', { name: '下一步：资产库' }).click();
      await page.getByRole('link', { name: '下一步：分集视频' }).click();
      const listing = page.locator('.episode-list a');
      if (await listing.count()) {
        await listing.first().click();
      } else {
        await expect(page.getByText('暂无剧集', { exact: true })).toBeVisible();
        await page.getByLabel('剧集名称').fill('试播集');
        await page.getByRole('button', { name: '新建剧集' }).click();
      }
      await page.getByRole('button', { name: '从已采用剧本拆分' }).click();
      await expect(page.getByRole('heading', { name: '场次与镜头' })).toBeVisible();
      await page.getByRole('button', { name: '采用分镜' }).click();
      await expect(page.getByRole('link', { name: '已采用版本' })).toBeVisible();
      await expect(page.getByText('媒体模型未配置', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: '生成预览' })).toHaveCount(0);
    };
    const writeDraft = async () => {
      await page.getByRole('link', { name: '进入写作' }).click();
      await page.getByText('新增草稿', { exact: true }).click();
      await page.getByLabel('稿件正文').fill('第一场 外景 广场 白天\n角色入场');
      await page.getByRole('button', { name: '保存草稿' }).click();
    };
    await writeDraft();
    await adoptAndProduce();
    await page.goto(`${origin}${projectPath}`);
    await page.getByRole('link', { name: '返回项目' }).click();
    await expect(page.getByRole('link', { name: '第一部短剧' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await page.screenshot({ path: testInfo.outputPath('projects.png'), fullPage: true });
    await page.getByRole('link', { name: '书库' }).click();
    await page.getByRole('link', { name: '导入原文' }).click();
    await page.getByLabel('书名').fill('改编原著');
    await page.getByLabel('原文').fill('第一章 初见\n初版正文\n第二章 回家\n第二章原文');
    await page.getByRole('button', { name: '导入', exact: true }).click();
    await expect(page.getByRole('heading', { name: '改编原著' })).toBeVisible();
    const bookPath = new URL(page.url()).pathname;
    await page.getByRole('button', { name: '创建改编项目' }).click();
    await expect(page.getByRole('heading', { name: '改编来源' })).toBeVisible();
    const adapted = page.url();
    await page.goto(`${origin}${bookPath}`);
    await page.getByText('第一章 初见', { exact: true }).click();
    await page.getByLabel('正文').first().fill('修改后正文');
    await page.getByRole('button', { name: '保存章节修订' }).first().click();
    await expect(page.getByRole('link', { name: '版本 2' })).toBeVisible();
    await page.goto(adapted);
    await page.getByText('第一章 初见', { exact: true }).click();
    await expect(page.getByText('初版正文', { exact: true })).toBeVisible();
    await expect(page.getByText('修改后正文', { exact: true })).toHaveCount(0);
    await writeDraft();
    await adoptAndProduce();
    await page.goto(adapted);
    await page.getByRole('link', { name: '进入写作' }).click();
    await expect(page.getByText(/当前稿件/)).toBeVisible();
    await page.getByLabel('消息').fill('测试恢复');
    await page.getByRole('button', { name: '发送' }).click();
    await expect(page.locator('#turns').getByText('工作台回复')).toBeVisible();
    await page.reload();
    await expect(page.locator('#turns').getByText('测试恢复')).toBeVisible();
    const taskUrl = `${origin}/api${projectPath}/studio/tasks`;
    expect((await page.request.get(taskUrl)).status()).toBe(200);
    await page.goto(origin);
    await expect(page.getByRole('heading', { name: '今天，想拍什么故事？' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: '创作入口' }).getByRole('link', { name: /书籍改编/ })).toHaveAttribute('href', '/books');
    const theme = page.getByRole('button', { name: '浅色主题' });
    await theme.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.reload();
    await expect(theme).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await page.screenshot({ path: testInfo.outputPath('studio-home-light.png'), fullPage: true });
    await theme.click();
    await page.screenshot({ path: testInfo.outputPath('studio-home-dark.png'), fullPage: true });
    await expect(page.getByRole('link', { name: /上传我的剧本/ })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('navigation', { name: '项目分类' })).toBeVisible();
    await page.getByRole('link', { name: 'AI 生成剧本' }).click();
    await expect(page.getByRole('navigation', { name: '项目分类' })).toBeVisible();
    await page.getByLabel('项目名称').fill('构想入口验证');
    await page.getByLabel('故事构想').fill('一位剪辑师收到了一段没有时间戳的录像。');
    await page.getByRole('button', { name: '开始创作' }).click();
    await expect(page).toHaveURL(/\/writing\?kind=bible$/);
    await page.getByText(/待审核/).click();
    await expect(page.getByText('一位剪辑师收到了一段没有时间戳的录像。')).toBeVisible();
    await page.getByRole('button', { name: '生成剧本草稿', exact: true }).click();
    await expect(page).toHaveURL(/kind=script$/);
    await expect(page.locator('.chapter-text').filter({ hasText: '剪辑师打开录像。' })).toHaveCount(1);
    await adoptAndProduce();
    await page.goto(`${origin}/projects/new`);
    await page.getByRole('link', { name: '导入剧本' }).click();
    await page.getByLabel('上传剧本', { exact: true }).setInputFiles({ name: '已有剧本.md', mimeType: 'text/markdown', buffer: Buffer.from('INT. ROOM - DAY\nA enters.') });
    await expect(page.getByLabel('项目名称')).toHaveValue('已有剧本');
    await expect(page.getByLabel('剧本正文')).toHaveValue('INT. ROOM - DAY\nA enters.');
    await page.getByRole('button', { name: '导入草稿' }).click();
    await expect(page.getByText(/待审核/)).toBeVisible();
    await adoptAndProduce();
    await page.getByLabel('账号', { exact: true }).click();
    await page.getByRole('button', { name: '退出' }).click();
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
    const projectPath = new URL(page.url()).pathname;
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
    const uploaded = await page.request.post(`${origin.origin}/api${projectPath}/files?name=production-notes.md`, {
      headers: { Origin: origin.origin, 'Content-Type': 'text/markdown' }, data: content,
    });
    const uploadText = await uploaded.text();
    expect(uploaded.status()).toBe(201);
    const file = JSON.parse(uploadText);
    const listing = await page.request.get(`${origin.origin}/api${projectPath}/files`);
    expect(listing.status()).toBe(200);
    expect((await listing.json()).files[0].name).toBe('production-notes.md');
    const download = await page.request.get(`${origin.origin}${projectPath}/files/${file.id}`);
    expect(download.status()).toBe(200);
    expect(await download.body()).toEqual(content);
    expect(download.headers()['content-disposition']).toContain('production-notes.md');
    const deleted = await page.request.post(`${origin.origin}${projectPath}/files/${file.id}/delete`, {
      headers: { Origin: origin.origin }, maxRedirects: 0,
    });
    expect(deleted.status()).toBe(303);
    expect((await page.request.get(`${origin.origin}${projectPath}/files/${file.id}`)).status()).toBe(404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await db.end();
  }
});
