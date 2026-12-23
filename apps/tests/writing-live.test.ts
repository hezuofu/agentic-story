import { expect, it } from 'vitest';
import { provisionAccount, sessionIdentity, startSession } from '../backend/src/accounts.js';
import { embeddedDatabase, migrate } from '../backend/src/db.js';
import { createProject } from '../backend/src/projects.js';
import { configuredTextModel } from '../backend/src/text-model.js';
import { writingHistory, writingTurn } from '../backend/src/writing-agent.js';
import { revisions } from '../backend/src/writing.js';

it.runIf(process.env.STORY_TEST_LIVE_WRITING === '1')('streams a live tool turn and restores the saved reply', async () => {
  const model = configuredTextModel();
  if (!model || !process.env.STORY_TEXT_API_KEY) throw new Error('Live acceptance requires a configured STORY_TEXT model and API key');
  const db = await embeddedDatabase('memory://');
  try {
    await migrate(db);
    const email = 'live-writing@example.test';
    const password = 'test-fixture-password';
    await provisionAccount(db, email, password);
    const actor = (await sessionIdentity(db, (await startSession(db, email, password))!))!;
    const project = await createProject(db, actor, 'Live writing acceptance', 'create');
    const marker = 'STORY-LIVE-4821';
    const message = `Use propose_draft exactly once with kind script and body INT. ROOM - DAY: ${marker}. Then reply with a short confirmation.`;
    const deltas: string[] = [];
    const result = await writingTurn(db, model, actor, project.id, message, 'live', AbortSignal.timeout(75_000), (delta) => deltas.push(delta));
    expect(deltas.join('').trim()).not.toBe('');
    expect(result.output.trim()).not.toBe('');
    expect(result.draftId).toEqual(expect.any(String));
    expect(await revisions(db, actor.workspace_id, project.id, 'script')).toEqual([expect.objectContaining({
      id: result.draftId, body: expect.stringContaining(marker), state: 'draft', current: false,
    })]);
    expect(await writingHistory(db, actor.workspace_id, project.id)).toEqual([{ input: message, output: result.output }]);
  } finally {
    await db.end();
  }
}, 90_000);
