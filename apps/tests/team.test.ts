import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { expect, it } from 'vitest';
import { provisionAccount } from '../backend/src/accounts.js';
import { createApp } from '../backend/src/app.js';
import { embeddedDatabase, migrate } from '../backend/src/db.js';

it('isolates reviewers and editors and keeps approval notifications unique', async () => {
  const db = await embeddedDatabase('memory://');
  const origin = new URL('http://127.0.0.1');
  const server = createApp(db, origin).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    origin.port = String((server.address() as AddressInfo).port);
    await migrate(db);
    const password = 'team-test-password';
    const workspace = await provisionAccount(db, 'owner@example.test', password);
    await provisionAccount(db, 'editor@example.test', password);
    await provisionAccount(db, 'reviewer@example.test', password);
    const post = (path: string, body: object, cookie?: string) => fetch(new URL(path, origin), { method: 'POST', redirect: 'manual',
      headers: { Origin: origin.origin, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
    const login = async (who: string) => (await post('/login', { email: `${who}@example.test`, password })).headers.get('set-cookie')!.split(';')[0];
    const owner = await login('owner');
    const editor = await login('editor');
    const reviewer = await login('reviewer');
    expect((await post('/team/select', { workspace }, editor)).status).toBe(404);
    for (const role of ['editor', 'reviewer']) expect((await post('/team/members', { email: `${role}@example.test`, role, active: 'true' }, owner)).status).toBe(303);
    expect((await post('/team/select', { workspace }, editor)).status).toBe(303);
    expect((await post('/team/select', { workspace }, reviewer)).status).toBe(303);
    expect((await post('/api/projects', { name: 'Denied' }, reviewer)).status).toBe(403);
    const project = await (await post('/api/projects', { name: 'Shared production' }, editor)).json();
    const path = `/api/projects/${project.id}/writing`;
    const draft = await (await post(`${path}/drafts`, { kind: 'script', body: 'Shared script' }, editor)).json();
    const decision = { kind: 'script', id: draft.id, expected: '', decision: 'accept' };
    expect((await post(`${path}/decision`, decision, editor)).status).toBe(403);
    expect((await post(`${path}/decision`, decision, reviewer)).status).toBe(204);
    expect((await post(`${path}/decision`, decision, reviewer)).status).toBe(409);
    expect((await db.query("SELECT id FROM story_notifications WHERE event = 'script.draft_created'")).rows).toHaveLength(1);
    expect((await post('/team/members', { email: 'editor@example.test', role: 'editor', active: 'false' }, owner)).status).toBe(303);
    expect((await fetch(new URL(`/api/projects/${project.id}`, origin), { headers: { Cookie: editor } })).status).toBe(401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.end();
  }
});
