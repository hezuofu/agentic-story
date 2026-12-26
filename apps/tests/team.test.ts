import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { Pool } from 'pg';
import { expect, it } from 'vitest';
import { provisionAccount, sessionIdentity, startSession } from '../backend/src/accounts.js';
import { createApp } from '../backend/src/app.js';
import { database, embeddedDatabase, migrate, type Database } from '../backend/src/db.js';
import { createModelProfile } from '../backend/src/model-registry.js';
import { enqueueMedia, runMediaJob } from '../backend/src/media.js';
import type { MediaProvider } from '../backend/src/media-provider.js';
import { LocalMediaStore } from '../backend/src/media-store.js';
import { adoptBoard, createBoard, createEpisode } from '../backend/src/production.js';
import { setMember } from '../backend/src/team.js';
import { decideDraft, importScript, revisions } from '../backend/src/writing.js';
import { saveTimeline, timelineData } from '../backend/src/timeline.js';

it('isolates reviewers and editors and keeps approval notifications unique', async () => {
  const db = await embeddedDatabase('memory://');
  const origin = new URL('http://127.0.0.1');
  const server = createApp(db, origin).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    origin.port = String((server.address() as AddressInfo).port);
    await migrate(db);
  await createModelProfile(db, { key: 'test-image', displayName: '测试图像模型', modality: 'image', providerModelId: 'test-image-1', isDefault: true }).catch(() => undefined); /* 注册表登记测试图像模型 */
    const password = 'team-test-password';
    const workspace = await provisionAccount(db, 'owner@example.test', password);
    await provisionAccount(db, 'editor@example.test', password);
    await provisionAccount(db, 'reviewer@example.test', password);
    await provisionAccount(db, 'viewer@example.test', password);
    const post = (path: string, body: object, cookie?: string) => fetch(new URL(path, origin), { method: 'POST', redirect: 'manual',
      headers: { Origin: origin.origin, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
    const login = async (who: string) => (await post('/login', { email: `${who}@example.test`, password })).headers.get('set-cookie')!.split(';')[0];
    const owner = await login('owner');
    const editor = await login('editor');
    const reviewer = await login('reviewer');
    const viewer = await login('viewer');
    expect((await post('/team/select', { workspace }, editor)).status).toBe(404);
    for (const role of ['editor', 'reviewer', 'viewer']) expect((await post('/team/members', { email: `${role}@example.test`, role, active: 'true' }, owner)).status).toBe(303);
    expect((await post('/team/select', { workspace }, editor)).status).toBe(303);
    expect((await post('/team/select', { workspace }, reviewer)).status).toBe(303);
    expect((await post('/team/select', { workspace }, viewer)).status).toBe(303);
    const team = async (cookie: string) => {
      const result = await fetch(new URL('/api/team', origin), { headers: { Cookie: cookie } });
      expect(result.status).toBe(200);
      return result.json();
    };
    expect(await team(owner)).toMatchObject({ workspace, role: 'owner', members: expect.arrayContaining([{ email: 'viewer@example.test', role: 'viewer', active: true }]) });
    expect(await team(viewer)).toMatchObject({ workspace, role: 'viewer', members: [] });
    expect((await post('/api/projects', { name: 'Denied' }, reviewer)).status).toBe(403);
    const project = await (await post('/api/projects', { name: 'Shared production' }, editor)).json();
    const filePath = `/api/projects/${project.id}/files`;
    const upload = (cookie: string) => fetch(new URL(`${filePath}?name=notes.txt`, origin), { method: 'POST',
      headers: { Origin: origin.origin, Cookie: cookie, 'Content-Type': 'text/plain' }, body: 'project notes' });
    expect((await upload(editor)).status).toBe(201);
    const files = await fetch(new URL(filePath, origin), { headers: { Cookie: viewer } });
    expect((await files.json()).files.map((file: { name: string }) => file.name)).toEqual(['notes.txt']);
    expect((await upload(viewer)).status).toBe(403);
    const path = `/api/projects/${project.id}/writing`;
    const draft = await (await post(`${path}/drafts`, { kind: 'script', body: 'Shared script' }, editor)).json();
    const decision = { kind: 'script', id: draft.id, expected: '', decision: 'accept' };
    expect((await post(`${path}/decision`, decision, editor)).status).toBe(403);
    expect((await post(`${path}/decision`, decision, reviewer)).status).toBe(204);
    expect((await post(`${path}/decision`, decision, reviewer)).status).toBe(409);
    expect((await db.query("SELECT id FROM story_notifications WHERE event = 'script.draft_created'")).rows).toHaveLength(1);
    expect((await team(viewer)).notices).toEqual(expect.arrayContaining([expect.objectContaining({ event: 'script.draft_created', project_id: project.id })]));
    expect((await post('/team/members', { email: 'editor@example.test', role: 'editor', active: 'false' }, owner)).status).toBe(303);
    expect((await fetch(new URL(`/api/projects/${project.id}`, origin), { headers: { Cookie: editor } })).status).toBe(401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.end();
  }
});

const postgres = process.env.STORY_TEST_POSTGRES;
it.each(postgres ? ['embedded', 'postgres'] : ['embedded'])('%s serializes concurrent timeline edits and reserves the last quota slot once', async (engine) => {
  const schema = `story_team_${randomUUID().replace(/-/g, '')}`;
  const admin = engine === 'postgres' ? new Pool({ connectionString: postgres }) : undefined;
  let db: Database | undefined;
  try {
    if (admin) {
      await admin.query(`CREATE SCHEMA ${schema}`);
      const connection = new URL(postgres!);
      connection.searchParams.set('options', `-c search_path=${schema}`);
      db = await database(connection.href);
    } else db = await embeddedDatabase('memory://');
    const connection = db;
    await migrate(connection);
  await createModelProfile(db, { key: 'test-image', displayName: '测试图像模型', modality: 'image', providerModelId: 'test-image-1', isDefault: true }).catch(() => undefined); /* 注册表登记测试图像模型 */
    const password = 'test-fixture-password';
    await provisionAccount(connection, 'owner@example.test', password);
    await provisionAccount(connection, 'editor@example.test', password);
    const owner = (await sessionIdentity(connection, (await startSession(connection, 'owner@example.test', password))!))!;
    const editor = (await sessionIdentity(connection, (await startSession(connection, 'editor@example.test', password))!))!;
    await setMember(connection, owner, 'editor@example.test', 'editor', true);
    const collaborator = { ...editor, workspace_id: owner.workspace_id, role: 'editor' as const };
    const project = await importScript(connection, owner, 'Production', 'INT. ROOM - DAY\nA lamp lights up.', 'script');
    const [draft] = await revisions(connection, owner.workspace_id, project, 'script');
    await decideDraft(connection, owner, project, 'script', draft.id, '', true, 'accept');
    const episode = await createEpisode(connection, owner, project, 'Pilot', 'episode');
    const board = await createBoard(connection, owner, project, episode, {}, 'board');
    await adoptBoard(connection, owner, project, episode, board, '', 'adopt');
    const asset = randomUUID();
    await connection.query(`INSERT INTO story_media_assets (workspace_id, project_id, id, version, kind, name, mime_type, storage_key, bytes)
      VALUES ($1,$2,$3,1,'image','Lamp','image/png',$4,1)`, [owner.workspace_id, project, asset, 'a'.repeat(64)]);
    const tracks = (duration: number) => ({ video: [{ asset, version: 1, start: 0, duration }], audio: [], subtitles: [] });
    const base = await saveTimeline(connection, owner, project, episode, tracks(2), '', 'base');
    const competing = await Promise.allSettled([saveTimeline(connection, owner, project, episode, tracks(3), base, 'owner-save'),
      saveTimeline(connection, collaborator, project, episode, tracks(4), base, 'editor-save')]);
    const accepted = competing.filter((item) => item.status === 'fulfilled');
    expect(accepted).toHaveLength(1);
    expect(competing.filter((item) => item.status === 'rejected')).toEqual([{ status: 'rejected', reason: expect.objectContaining({ status: 409 }) }]);
    expect((await timelineData(connection, collaborator, project, episode)).current?.id).toBe(accepted[0].value);
    expect((await connection.query('SELECT id FROM story_timelines WHERE parent_id = $1', [base])).rows).toEqual([{ id: accepted[0].value }]);

    await connection.query('UPDATE story_workspaces SET media_daily_limit = 1 WHERE id = $1', [owner.workspace_id]);
    let submissions = 0;
    const provider: MediaProvider = { id: 'team-fixture',
      async submit() { submissions++; return { state: 'pending', id: 'remote-job' }; },
      async poll() { throw new Error('Not part of quota verification'); },
    };
    const input = { episode, board, shot: 0, kind: 'image' as const };
    await enqueueMedia(connection, owner, project, provider, { ...input, key: randomUUID() }, 'owner-job');
    await enqueueMedia(connection, collaborator, project, provider, { ...input, key: randomUUID() }, 'editor-job');
    const store = new LocalMediaStore();
    const results = await Promise.all([runMediaJob(connection, store, provider, 10), runMediaJob(connection, store, provider, 10)]);
    expect(results.sort()).toEqual([false, true]);
    expect(submissions).toBe(1);
    expect((await connection.query('SELECT status FROM story_generation_jobs ORDER BY status')).rows).toEqual([{ status: 'failed' }, { status: 'running' }]);
    expect((await connection.query('SELECT job_id FROM story_generation_attempts')).rowCount).toBe(1);
  } finally {
    try { await db?.end(); } finally {
      if (admin) {
        try { await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); } finally { await admin.end(); }
      }
    }
  }
}, 60_000);
