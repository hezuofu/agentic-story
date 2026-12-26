import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { provisionAccount } from '../backend/src/accounts.js';
import { createApp } from '../backend/src/app.js';
import { embeddedDatabase, migrate } from '../backend/src/db.js';

test('runs canvas nodes, adopts takes and executes human-approved agent proposals (F07-05/06/13/16)', async ({ page }) => {
  const db = await embeddedDatabase('memory://');
  const origin = new URL('http://127.0.0.1');
  const server = createApp(db, origin).listen(0, '127.0.0.1');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await once(server, 'listening');
    origin.port = String((server.address() as AddressInfo).port);
    await migrate(db);
    const email = 'canvas-runs-e2e@example.test';
    const password = 'test-fixture-password';
    await provisionAccount(db, email, password);

    const login = await page.request.post(`${origin.origin}/login`, {
      headers: { Origin: origin.origin, 'Content-Type': 'application/x-www-form-urlencoded' },
      data: `email=${encodeURIComponent(email)}&password=${encodeURIComponent(password)}`, maxRedirects: 0,
    });
    expect(login.status()).toBe(303);
    const created = await page.request.post(`${origin.origin}/api/projects`, {
      headers: { Origin: origin.origin }, data: { name: '画布运行项目' },
    });
    expect(created.status(), await created.text()).toBeLessThan(300);
    const projectId = ((await created.json()) as { id?: string }).id;
    expect(projectId).toBeTruthy();

    const compact = (await page.viewportSize())!.width < 700;
    await page.goto(`${origin.origin}/?project=${projectId}#/canvas/project/${projectId}`);
    await expect(page.locator('.cv-node')).toHaveCount(6);
    await expect(page.locator('.cv-save-state')).toContainText('r1', { timeout: 10000 });

    /* 节点级运行（含上游）→ 生成历史与 Take 采用写回节点 */
    if (!compact) {
      await page.locator('.cv-node').first().click();
      await expect(page.locator('[data-action="canvas-run-node"]')).toBeVisible();
      await page.locator('[data-action="canvas-run-node"]').click();
      await expect(page.locator('.cv-run-notice')).toContainText('已运行');
      await expect(page.locator('.cv-takes')).toContainText('生成历史');
      await page.locator('[data-action="canvas-take-select"]').first().click();
      await expect(page.locator('.cv-save-state')).toContainText('r2', { timeout: 10000 });
      await expect(page.locator('.cv-node').first()).toContainText('已采用 Take');
      await page.reload();
      await expect(page.locator('.cv-save-state')).toContainText('r2');
      await expect(page.locator('.cv-node').first()).toContainText('已采用 Take');
    }

    /* 画布 Agent 自然语言目标 → 半透明提案卡（步骤 + 0 积分费用）→ 人工批准后才执行 */
    await page.getByLabel('画布 Agent 目标').fill('新增分镜节点并连接运行');
    await page.locator('[data-action="canvas-agent"] button[type="submit"]').click();
    const proposal = page.locator('.cv-proposal-card.proposed').first();
    await expect(proposal).toBeVisible();
    await expect(proposal).toContainText('新增分镜节点并连接运行');
    await expect(proposal).toContainText('3 步');
    await expect(proposal).toContainText('预计 0 积分');
    expect(await page.locator('.cv-node').count()).toBe(6); // 批准前不改动画布

    await proposal.getByRole('button', { name: '批准执行' }).click();
    await expect(page.locator('.cv-node')).toHaveCount(7);
    await expect(page.locator('.cv-save-state')).toContainText(compact ? 'r2' : 'r3', { timeout: 10000 });
    await expect(page.locator('.cv-proposal-card').first()).toContainText('已执行');
    await expect(page.locator('.cv-proposal-result')).toContainText('工具结果回传');
    await page.reload();
    await expect(page.locator('.cv-node')).toHaveCount(7);
    await expect(page.locator('.cv-proposal-card').first()).toContainText('已执行');

    /* 整图运行：按拓扑序执行所有节点，0 积分 */
    await page.locator('[data-action="canvas-run-workflow"]').click();
    await expect(page.locator('.cv-run-notice')).toContainText('已运行 7 节点');

    /* MOCK 路径不出现服务端提案面板 */
    await page.goto(`${origin.origin}/?api=0#/canvas/project/p-canvas-1`);
    await expect(page.locator('.cv-node')).toHaveCount(6);
    expect(await page.locator('.cv-proposals').count()).toBe(0);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin.origin}/?project=${projectId}#/canvas/project/${projectId}`);
    await expect(page.locator('.cv-node')).toHaveCount(7);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await db.end();
  }
});
