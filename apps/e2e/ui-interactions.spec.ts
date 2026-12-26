import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { provisionAccount } from '../backend/src/accounts.js';
import { createApp } from '../backend/src/app.js';
import { embeddedDatabase, migrate } from '../backend/src/db.js';

/* UI 交互回归：弹窗可关闭、开关可持久化、表单可保存（对应「假按钮/假开关」修复） */

test('弹窗、开关与表单按预期工作', async ({ page }) => {
  test.setTimeout(120_000);
  const db = await embeddedDatabase('memory://');
  const origin = new URL('http://127.0.0.1');
  const email = 'ui-regression@example.test';
  await migrate(db);
  await provisionAccount(db, email, 'test-fixture-password');
  const { rows: [account] } = await db.query<{ id: string }>('SELECT id FROM story_users WHERE email = $1', [email]);
  const server = createApp(db, origin, undefined, undefined, undefined, account.id).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    origin.port = String((server.address() as AddressInfo).port);
    await page.goto(origin.href);
    await page.getByLabel('邮箱').fill(email);
    await page.getByLabel('密码').fill('test-fixture-password');
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await expect(page.locator('.rail-btn').first()).toBeVisible({ timeout: 15000 });
    await page.evaluate(() => localStorage.setItem('manju-banner-closed', '1'));

    /* 1. 稿件历史弹窗：应渲染「稿件历史与修订基线」而非被历史回读分支遮蔽 */
    await page.goto(`${origin.origin}/#/studio/outline`);
    await page.waitForTimeout(300);
    const historyBtn = page.locator('[data-action=history-modal]').first();
    if (await historyBtn.count()) {
      await historyBtn.click();
      await expect(page.locator('#modalRoot .modal h2')).toContainText('稿件历史与修订基线');
      await page.keyboard.press('Escape');
      await expect(page.locator('#modalRoot .modal-backdrop')).toHaveCount(0);
    }

    /* 2. 每个弹窗均可用 Escape 关闭（抽查报价弹窗） */
    const quoteBtn = page.locator('[data-action=quote-modal]').first();
    if (await quoteBtn.count()) {
      await quoteBtn.click();
      await expect(page.locator('#modalRoot .modal-backdrop')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(page.locator('#modalRoot .modal-backdrop')).toHaveCount(0);
    }

    /* 3. Public Canvas 开关：状态持久化到画布记录 */
    const createdProject = await page.evaluate(async () => {
      const res = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '发布走查项目' }) });
      const body = await res.json();
      return body.id as string;
    });
    expect(createdProject).toBeTruthy();
    await page.goto(`${origin.origin}/?project=${createdProject}#/canvas/publish`);
    await page.waitForTimeout(400);
    const pubSwitch = page.locator('[data-action=canvas-public]');
    if (await pubSwitch.count()) {
      const before = await pubSwitch.evaluate((el) => el.classList.contains('on'));
      await pubSwitch.click();
      await page.waitForTimeout(400);
      const afterClick = await pubSwitch.evaluate((el) => el.classList.contains('on'));
      expect(afterClick).toBe(!before);
      await page.reload();
      await page.waitForTimeout(400);
      const persisted = await page.locator('[data-action=canvas-public]').evaluate((el) => el.classList.contains('on'));
      expect(persisted).toBe(afterClick);
    }

    /* 4. 项目风格设定表单：保存后写入数据库并回读 */
    await page.goto(`${origin.origin}/#/studio/prompt`);
    await page.waitForTimeout(300);
    const styleInput = page.locator('input[name=visualStyle]');
    if (await styleInput.count()) {
      await styleInput.fill('国风水墨走查测试');
      await page.locator('select[name=aspectRatio]').selectOption('16:9');
      await page.getByRole('button', { name: '保存到项目', exact: true }).click();
      await expect(page.locator('#toast')).toBeVisible();
      await page.reload();
      await page.waitForTimeout(300);
      await expect(page.locator('input[name=visualStyle]')).toHaveValue('国风水墨走查测试');
    }

    /* 5. 画布首页侧栏折叠：点折叠后侧栏收窄，再次点击可展开 */
    await page.goto(`${origin.origin}/#/canvas`);
    await page.waitForTimeout(300);
    const collapse = page.locator('[data-action=canvas-sidebar]');
    if (await collapse.count() && await collapse.isVisible().catch(() => false)) {
      await collapse.click();
      expect(await page.evaluate(() => document.body.classList.contains('canvas-side-collapsed'))).toBe(true);
      await collapse.click();
      expect(await page.evaluate(() => document.body.classList.contains('canvas-side-collapsed'))).toBe(false);
    }

    /* 6. 上传剧本文件：读取文本并预填粘贴输入框 */
    await page.goto(`${origin.origin}/#/creator`);
    await page.waitForTimeout(300);
    const upload = page.locator('input[data-action=upload-script]');
    if (await upload.count()) {
      await upload.setInputFiles({ name: 'script.txt', mimeType: 'text/plain', buffer: Buffer.from('第一场 走查剧本\n走查内容。', 'utf8') });
      await expect(page.locator('textarea[name=script]')).toHaveValue(/走查剧本/);
    }

    /* 7. 创作器底部 Style/画幅/集数为真实控件，且建项目时按所选设置落库 */
    await page.goto(`${origin.origin}/#/playlet`);
    await page.waitForTimeout(300);
    const composerStyle = page.locator('.creator-footer select[name=style]');
    if (await composerStyle.count()) {
      await composerStyle.selectOption('comic');
      await page.locator('.creator-footer select[name=aspectRatio]').selectOption('1:1');
      await page.locator('.creator-footer input[name=plannedEpisodes]').fill('3');
      const name = `走查创作器 ${Date.now() % 100000}`;
      await page.locator('textarea[name=idea]').fill(`${name}\n一个用于走查的故事构想。`);
      await page.getByRole('button', { name: 'Start Creating' }).click();
      await page.waitForTimeout(800);
      await page.goto(`${origin.origin}/#/studio/prompt`);
      await page.waitForTimeout(400);
      await expect(page.locator('select[name=aspectRatio]')).toHaveValue('1:1');
      await expect(page.locator('input[name=plannedEpisodes]')).toHaveValue('3');
    }

    await page.goto(`${origin.origin}/#/studio/prompt`);
    const modelForm = page.locator('form[data-action=model-create-submit]');
    await expect(modelForm).toBeVisible();
    await modelForm.locator('input[name=displayName]').fill('走查视频模型');
    await modelForm.locator('select[name=modality]').selectOption('video');
    await modelForm.locator('input[name=providerModelId]').fill('walkthrough-video-v1');
    await modelForm.locator('input[name=isDefault]').check();
    await modelForm.getByRole('button', { name: '登记模型' }).click();
    await expect(page.getByText('走查视频模型', { exact: false })).toBeVisible();
    await expect(page.locator('select[name=videoModel]')).toHaveCount(0);
  } finally {
    server.close();
    await db.end();
  }
});
