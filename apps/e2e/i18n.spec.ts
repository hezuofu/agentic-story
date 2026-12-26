import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { provisionAccount } from '../backend/src/accounts.js';
import { createApp } from '../backend/src/app.js';
import { embeddedDatabase, migrate } from '../backend/src/db.js';

test('switches the live workbench between Chinese and English without changing project content', async ({ page }) => {
  const db = await embeddedDatabase('memory://');
  const origin = new URL('http://127.0.0.1');
  const server = createApp(db, origin).listen(0, '127.0.0.1');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await once(server, 'listening');
    origin.port = String((server.address() as AddressInfo).port);
    await migrate(db);
    const email = 'i18n@example.test';
    const password = 'test-fixture-password';
    await provisionAccount(db, email, password);

    await page.goto(origin.href);
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    await page.getByRole('link', { name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { name: 'Sign in to the workbench' })).toBeVisible();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill('wrong-password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('The email or password is incorrect.');

    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Projects', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'New project', exact: true }).click();
    const projectName = '原始项目 <sample>';
    await page.getByLabel('Project name').fill(projectName);
    await page.getByRole('button', { name: 'Create project', exact: true }).click();
    await expect(page.getByRole('heading', { name: projectName, exact: true })).toBeVisible();
    const projectId = new URL(page.url()).searchParams.get('project');

    await page.goto(`${origin.origin}/?project=${projectId}#/studio/readiness`);
    await expect(page.getByRole('heading', { name: 'Delivery readiness' })).toBeVisible();
    await expect(page.getByText('No approved script yet', { exact: true })).toBeVisible();
    await page.goto(`${origin.origin}/?project=${projectId}#/studio/files`);
    await expect(page.getByRole('heading', { name: 'Project files' })).toBeVisible();
    await expect(page.getByText('No project files yet')).toBeVisible();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Language' })).toHaveValue('en');
    await page.getByRole('combobox', { name: 'Language' }).selectOption('zh-CN');
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    await expect(page.getByRole('combobox', { name: '界面语言' })).toHaveValue('zh-CN');
    await page.reload();
    await expect(page.getByRole('combobox', { name: '界面语言' })).toHaveValue('zh-CN');
    expect(new URL(page.url()).searchParams.get('project')).toBe(projectId);
    await page.goto(`${origin.origin}/?project=${projectId}#/studio/outline`);
    await expect(page.getByRole('heading', { name: projectName, exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await db.end();
  }
});
