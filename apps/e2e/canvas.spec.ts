import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { provisionAccount } from '../backend/src/accounts.js';
import { createApp } from '../backend/src/app.js';
import { embeddedDatabase, migrate } from '../backend/src/db.js';

test('persists canvas DAG nodes, edges and tabs through the live workbench', async ({ page }) => {
  const db = await embeddedDatabase('memory://');
  const origin = new URL('http://127.0.0.1');
  const server = createApp(db, origin).listen(0, '127.0.0.1');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await once(server, 'listening');
    origin.port = String((server.address() as AddressInfo).port);
    await migrate(db);
    const email = 'canvas-e2e@example.test';
    const password = 'test-fixture-password';
    await provisionAccount(db, email, password);

    await page.goto(origin.href);
    await page.getByRole('link', { name: 'English' }).click();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Projects', exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'New project', exact: true }).click();
    const projectName = '画布持久化项目';
    await page.getByLabel('Project name').fill(projectName);
    await page.getByRole('button', { name: 'Create project', exact: true }).click();
    await expect(page.getByRole('heading', { name: projectName, exact: true })).toBeVisible();
    const projectId = new URL(page.url()).searchParams.get('project');
    expect(projectId).toBeTruthy();

    /* 真实项目进入画布：首次预置 6 节点并持久化到服务端 */
    await page.goto(`${origin.origin}/?project=${projectId}#/canvas`);
    await expect(page.locator('.cv-home-item')).toHaveCount(1);
    await expect(page.getByText(projectName, { exact: true }).first()).toBeAttached();
    await page.goto(`${origin.origin}/?project=${projectId}#/canvas/project/${projectId}`);
    await expect(page.locator('.cv-node')).toHaveCount(6);
    await expect(page.locator('.cv-save-state')).toHaveAttribute('data-state', 'saved');
    const initialRevision = await page.locator('.cv-save-state').innerText();
    expect(initialRevision).toContain('r1');

    const compact = (await page.viewportSize())!.width < 700;
    if (!compact) {
      /* 双击空白处建节点 -> 自动保存 -> 刷新后仍存在 */
      await page.locator('.cv-world').dblclick({ position: { x: 20, y: 520 } });
      await expect(page.locator('.cv-node')).toHaveCount(7);
      await expect(page.locator('.cv-save-state')).toContainText('r2', { timeout: 10000 });
      const saved = await page.evaluate(async () => {
        const r = await fetch(`/api/projects/${new URL(location.href).searchParams.get('project')}/workflow/canvas/main`);
        return { status: r.status, body: await r.json() };
      });
      expect(saved.status).toBe(200);
      expect(saved.body.revision).toBe(2);
      expect(saved.body.nodes).toHaveLength(7);
      await page.reload();
      await expect(page.locator('.cv-node')).toHaveCount(7);
      await expect(page.locator('.cv-save-state')).toContainText('r2');

      /* 选中并删除节点 -> 连线同步 -> 刷新后不回退 */
      await page.locator('.cv-node').last().click();
      await page.keyboard.press('Delete');
      await expect(page.locator('.cv-node')).toHaveCount(6);
      await expect(page.locator('.cv-save-state')).toContainText('r3', { timeout: 10000 });
      await page.reload();
      await expect(page.locator('.cv-node')).toHaveCount(6);
    } else {
      await expect(page.locator('.cv-node')).toHaveCount(6);
    }

    /* 多画布标签：新建、切换、重命名、删除 */
    await page.locator('[data-action="canvas-tab-new"]').click();
    await expect(page.locator('.cv-tab')).toHaveCount(2);
    await expect(page.locator('.cv-save-state')).toHaveAttribute('data-state', 'saved');
    const tabId = await page.locator('.cv-tab.active').getAttribute('data-value');
    await page.locator('[data-action="canvas-tab-rename"]').click();
    await page.getByLabel('画布名称').fill('角色探索画布');
    await page.getByRole('button', { name: '保存名称' }).click();
    await expect(page.locator('.cv-tab.active')).toContainText('角色探索画布');
    await page.locator('[data-action="canvas-tab-delete"]').click();
    await page.getByRole('button', { name: '确认删除' }).click();
    await expect(page.locator('.cv-tab')).toHaveCount(1);
    expect(await page.locator('.cv-tab.active').getAttribute('data-value')).not.toBe(tabId);

    /* MOCK 路径保留 Pavo 演示项目与本地节点交互 */
    await page.goto(`${origin.origin}/?api=0#/canvas/project/p-canvas-1`);
    await expect(page.locator('.cv-node')).toHaveCount(6);
    if (!compact) {
      await page.locator('.cv-world').dblclick({ position: { x: 20, y: 520 } });
      await expect(page.locator('.cv-node')).toHaveCount(7);
    }
    expect(await page.locator('.cv-tabs').count()).toBe(0);

    /* 390px 移动端无横向溢出 */
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin.origin}/?project=${projectId}#/canvas/project/${projectId}`);
    await expect(page.locator('.cv-node').first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await db.end();
  }
});

test('binds project entities to canvas nodes and adopts results back (F13-09)', async ({ page }) => {
  const db = await embeddedDatabase('memory://');
  const origin = new URL('http://127.0.0.1');
  const server = createApp(db, origin).listen(0, '127.0.0.1');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await once(server, 'listening');
    origin.port = String((server.address() as AddressInfo).port);
    await migrate(db);
    const email = 'canvas-bridge@example.test';
    const password = 'test-fixture-password';
    await provisionAccount(db, email, password);

    /* request 通道登录并创建项目（cookie 与浏览器上下文共享），减少 UI 前置脆弱性 */
    const login = await page.request.post(`${origin.origin}/login`, {
      headers: { Origin: origin.origin, 'Content-Type': 'application/x-www-form-urlencoded' },
      data: `email=${encodeURIComponent(email)}&password=${encodeURIComponent(password)}`, maxRedirects: 0,
    });
    expect(login.status()).toBe(303);
    const createdProject = await page.request.post(`${origin.origin}/api/projects`, {
      headers: { Origin: origin.origin }, data: { name: '双向回流项目' },
    });
    expect(createdProject.status(), await createdProject.text()).toBeLessThan(300);
    const projectId = ((await createdProject.json()) as { id?: string }).id;
    expect(projectId).toBeTruthy();

    const entity = await page.request.post(`${origin.origin}/api/projects/${projectId}/production/entities`, {
      headers: { Origin: origin.origin }, data: { kind: 'character', name: '林歌', description: '主线女主，喜欢旧楼道与信件。' },
    });
    expect(entity.status(), await entity.text()).toBeLessThan(300);

    await page.goto(`${origin.origin}/?project=${projectId}#/canvas/project/${projectId}`);
    await expect(page.locator('.cv-node')).toHaveCount(6);
    await expect(page.locator('.cv-save-state')).toContainText('r1', { timeout: 10000 });

    /* 结构化实体「发送到画布」：侧栏 Project Elements → 绑定节点 r2，刷新保持（移动端侧栏折叠，跳过 UI 断言） */
    const compact = (await page.viewportSize())!.width < 700;
    if (!compact) {
      await expect(page.locator('.cv-proj-elements-head')).toBeVisible();
      await expect(page.locator('[data-action="canvas-bind"]').first()).toBeVisible();
      await page.locator('[data-action="canvas-bind"]').first().click();
      await expect(page.locator('.cv-node')).toHaveCount(7);
      await expect(page.locator('.cv-save-state')).toContainText('r2', { timeout: 10000 });
      await expect(page.locator('.cv-node').last()).toContainText('已绑定');
      await page.reload();
      await expect(page.locator('.cv-node')).toHaveCount(7);
      await expect(page.locator('.cv-node').last()).toContainText('已绑定');

      /* 画布结果「采纳回项目」：dock 采纳按钮 → 弹窗选目标 → r3 且状态已采纳 */
      await page.locator('.cv-node').last().click();
      await expect(page.locator('.cv-dock')).toContainText('来源绑定');
      await page.locator('[data-action="canvas-adopt"]').click();
      await expect(page.locator('#modalRoot')).toContainText('绑定目标');
      await page.locator('#modalRoot select[name="target"]').selectOption({ index: 0 });
      await page.getByRole('button', { name: '确认采纳' }).click();
      await expect(page.locator('.cv-save-state')).toContainText('r3', { timeout: 10000 });
      await expect(page.locator('.cv-node').last()).toContainText('已采纳');
      await page.reload();
      await expect(page.locator('.cv-node').last()).toContainText('已采纳');
      await page.locator('.cv-node').last().click();
      await expect(page.locator('.cv-dock')).toContainText('采纳目标');
    } else {
      await expect(page.locator('.cv-node').first()).toBeVisible();
    }
    expect(errors).toEqual([]);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await db.end();
  }
});
