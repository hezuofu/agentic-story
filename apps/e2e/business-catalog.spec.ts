import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { provisionAccount } from '../backend/src/accounts.js';
import { createApp } from '../backend/src/app.js';
import { embeddedDatabase, migrate } from '../backend/src/db.js';

test('serves business sample data from the database through the live workbench', async ({ page }) => {
  const db = await embeddedDatabase('memory://');
  const origin = new URL('http://127.0.0.1');
  const server = createApp(db, origin).listen(0, '127.0.0.1');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await once(server, 'listening');
    origin.port = String((server.address() as AddressInfo).port);
    await migrate(db);
    const email = 'catalog-e2e@example.test';
    const password = 'test-fixture-password';
    await provisionAccount(db, email, password);

    await page.goto(origin.href);
    await page.getByRole('link', { name: 'English' }).click();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Projects', exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'New project', exact: true }).click();
    await page.getByLabel('Project name').fill('业务目录项目');
    await page.getByRole('button', { name: 'Create project', exact: true }).click();
    await expect(page.getByRole('heading', { name: '业务目录项目', exact: true })).toBeVisible();
    const projectId = new URL(page.url()).searchParams.get('project');
    expect(projectId).toBeTruthy();

    /* 1. 技能墙：10 条数据库技能，收藏写库并刷新保持 */
    await page.goto(`${origin.origin}/?project=${projectId}#/skills`);
    await expect(page.locator('.skill-card')).toHaveCount(10);
    await expect(page.getByText('来自数据库 story_skills')).toBeVisible();
    await page.locator('[data-action="skill-favorite"]').first().click();
    await expect(page.locator('[data-action="skill-favorite"]').first()).toHaveText('★');
    const catalog = await page.evaluate(async () => (await fetch('/api/catalog')).json());
    expect(catalog.skills.filter((s: any) => s.favorite)).toHaveLength(1);
    await page.reload();
    await expect(page.locator('[data-action="skill-favorite"]').first()).toHaveText('★');
    await page.locator('[data-action="skill-favorite"]').first().click();
    await expect(page.locator('[data-action="skill-favorite"]').first()).toHaveText('☆');
    await page.locator('#skillSearch').fill('Storyboard');
    await expect(page.locator('.skill-card:visible')).toHaveCount(1);
    await page.locator('#skillSearch').fill('');

    /* 2. 社区作品与投稿表单：写入 submissions 并出现在展示作品表 */
    await page.goto(`${origin.origin}/?project=${projectId}#/show/discovery`);
    await expect(page.locator('.show-card')).toHaveCount(18);
    await page.locator('[data-action="publish-modal"]').click();
    await page.locator('[data-action="publish-submit"] [name="workTitle"]').fill('业务目录投稿作品');
    await page.locator('[data-action="publish-submit"] [name="synopsis"]').fill('来自浏览器表单的真实投稿记录');
    await page.getByRole('button', { name: 'Publish Short Drama' }).click();
    await expect(page).toHaveURL(/#\/my-work/);
    const afterSubmit = await page.evaluate(async () => (await fetch('/api/catalog')).json());
    expect(afterSubmit.submissions).toHaveLength(1);
    expect(afterSubmit.submissions[0].work_title).toBe('业务目录投稿作品');
    expect(afterSubmit.showWorks).toHaveLength(19);

    /* 3. 积分套餐与流水均来自数据库记录；购买真实入账 */
    await page.goto(`${origin.origin}/?project=${projectId}#/credits`);
    await expect(page.locator('.credit-card')).toHaveCount(12);
    await page.locator('[data-action="credit-buy"][data-value="general-daily"]').first().click();
    await expect(page.getByText('+1500 积分入账')).toBeVisible({ timeout: 10000 });
    const ledger = await page.evaluate(async () => (await fetch('/api/catalog')).json());
    const grant = ledger.ledger.find((r: any) => r.delta === 1500);
    expect(grant).toBeTruthy();
    expect(grant.balance).toBe(2480 + 1500);
    await page.goto(`${origin.origin}/?project=${projectId}#/account/credits`);
    await expect(page.getByText('初始余额', { exact: true })).toBeVisible();
    await expect(page.getByText('+2480')).toBeVisible();
    await expect(page.getByText('积分包购买 · Daily Creation')).toBeVisible();

    /* 3.1 剧集创建：New Episode 写入数据库（新建项目按表单集数播种，默认已含第 1 集） */
    await page.goto(`${origin.origin}/?project=${projectId}#/studio/episodes`);
    await page.locator('[data-action="episode-new"]').click();
    await expect(page.getByText('已创建剧集草稿「第 2 集」')).toBeVisible({ timeout: 10000 });
    const episodes = await page.evaluate(async (id) =>
      (await fetch(`/api/projects/${id}/production`)).json(), projectId);
    expect(episodes.episodes.length).toBeGreaterThanOrEqual(2);
    expect(episodes.episodes[0].title).toBe('第 1 集');

    /* 4. 模板库：数据库项目模板 + Remix 计数 */
    await page.goto(`${origin.origin}/?project=${projectId}#/templates`);
    await expect(page.locator('.card-pad')).toHaveCount(4);
    await page.locator('[data-action="wf-remix"]').first().click();
    const templates = await page.evaluate(async (id) =>
      (await fetch(`/api/projects/${id}/workflow/templates`)).json(), projectId);
    expect(templates.items).toHaveLength(4);
    expect(templates.items.some((t: any) => t.remix_count > 300)).toBe(true);

    /* 5. 工作区页面不再出现虚构成员/活动；数据源面板展示目录行数 */
    await page.goto(`${origin.origin}/?project=${projectId}#/team`);
    await expect(page.getByText('来自工作区通知与审计记录')).toBeVisible();
    await expect(page.getByText('墨白', { exact: true })).toHaveCount(0);
    await page.locator('[data-action="api-panel"]').click();
    await expect(page.getByText('业务目录（技能/作品）')).toBeVisible();
    await expect(page.getByText('10 / 19')).toBeVisible();

    /* 6. ?api=0 MOCK 路径仍可独立演示 */
    await page.goto(`${origin.origin}/?api=0#/skills`);
    await expect(page.locator('.skill-card')).toHaveCount(10);
    await page.locator('[data-action="skill-favorite"]').first().click();
    await expect(page.locator('[data-action="skill-favorite"]').first()).toHaveText('★');

    expect(errors).toEqual([]);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await db.end();
  }
});
