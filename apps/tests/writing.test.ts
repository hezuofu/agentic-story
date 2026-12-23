import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { provisionAccount, sessionIdentity, startSession, type Identity } from '../backend/src/accounts.js';
import { embeddedDatabase, migrate, type Database } from '../backend/src/db.js';
import { createProject } from '../backend/src/projects.js';
import { adoptBoard, createBoard, createEntity, createEpisode, episodeBoards } from '../backend/src/production.js';
import { textModel } from '../backend/src/text-model.js';
import { writingHistory, writingTurn } from '../backend/src/writing-agent.js';
import { decideDraft, importScript, revisions } from '../backend/src/writing.js';

let db: Database;
let actor: Identity;
beforeAll(async () => {
  db = await embeddedDatabase('memory://');
  await migrate(db);
  await provisionAccount(db, 'author@example.test', 'fixture-password');
  actor = (await sessionIdentity(db, (await startSession(db, 'author@example.test', 'fixture-password'))!))!;
});
afterAll(async () => { await db?.end(); });

it('imports a draft and adopts it only after a valid human decision', async () => {
  const project = await importScript(db, actor, 'Imported', 'INT. ROOM - DAY', 'import');
  const [draft] = await revisions(db, actor.workspace_id, project, 'script');
  expect(draft).toMatchObject({ body: 'INT. ROOM - DAY', state: 'draft', current: false });
  await expect(decideDraft(db, actor, project, 'script', draft.id, 'stale', true, 'stale')).rejects.toMatchObject({ status: 409 });
  await decideDraft(db, actor, project, 'script', draft.id, '', true, 'accept');
  expect((await revisions(db, actor.workspace_id, project, 'script'))[0]).toMatchObject({ state: 'accepted', current: true });
});

it('traces a board to its adopted script and preserves manual revisions during re-splitting', async () => {
  const project = await importScript(db, actor, 'Production', 'INT. ROOM - DAY\nA enters.\n\nEXT. CITY - NIGHT\nLights turn on.', 'import');
  const [script] = await revisions(db, actor.workspace_id, project, 'script');
  const episode = await createEpisode(db, actor, project, 'Pilot', 'episode');
  await expect(createBoard(db, actor, project, episode, {}, 'no-script')).rejects.toMatchObject({ status: 409 });
  await decideDraft(db, actor, project, 'script', script.id, '', true, 'adopt');
  const first = await createBoard(db, actor, project, episode, {}, 'split');
  const [board] = (await episodeBoards(db, actor, project, episode)).boards;
  expect(board.script_revision).toBe(script.id);
  expect(board.scenes.map(({ title }) => title)).toEqual(['INT. ROOM - DAY', 'EXT. CITY - NIGHT']);
  const entity = await createEntity(db, actor, project, 'character', 'A', 'Lead', 'entity');
  board.scenes[0].shots[0].description = 'Manual shot';
  board.scenes[0].shots[0].entities = [entity];
  const edited = await createBoard(db, actor, project, episode, { parent: first, scenes: board.scenes }, 'edit');
  await adoptBoard(db, actor, project, episode, edited, '', 'adopt-board');
  const replacement = await createBoard(db, actor, project, episode, { seconds: 6 }, 're-split');
  const data = await episodeBoards(db, actor, project, episode);
  expect(data.episode.adopted_board).toBe(edited);
  expect(data.boards[0].scenes[0].shots[0]).toMatchObject({ description: 'Manual shot', entities: [entity] });
  expect(data.boards.find((item) => item.id === replacement)?.scenes[0].shots[0].seconds).toBe(6);
  await expect(adoptBoard(db, actor, project, episode, replacement, '', 'conflict')).rejects.toMatchObject({ status: 409 });
  const other = await createProject(db, actor, 'Other production', 'other');
  const foreign = await createEntity(db, actor, other.id, 'character', 'B', 'Other', 'other-entity');
  board.scenes[0].shots[0].entities = [foreign];
  await expect(createBoard(db, actor, project, episode, { parent: first, scenes: board.scenes }, 'foreign')).rejects.toMatchObject({ status: 400 });
});

const tokens = { prompt_tokens: 5, completion_tokens: 3, total_tokens: 8 };
function compatibleResponse(message: object, finish: string) {
  return Response.json({ id: 'test', created: 0, model: 'fixture', choices: [{ index: 0, message, finish_reason: finish }], usage: tokens });
}

it('executes a real core tool loop through the compatible wire format and resumes stored turns', async () => {
  const project = await createProject(db, actor, 'Tool test', 'create');
  let calls = 0;
  const provider = createOpenAICompatible({ name: 'test', baseURL: 'http://example.test', fetch: async (_url, init) => {
    const request = JSON.parse(String(init?.body));
    calls++;
    if (calls === 1) {
      expect(request.tools[0].function.name).toBe('propose_draft');
      return compatibleResponse({ role: 'assistant', content: null, tool_calls: [{ id: 'call-1', type: 'function',
        function: { name: 'propose_draft', arguments: JSON.stringify({ kind: 'script', body: 'Draft through tool' }) } }] }, 'tool_calls');
    }
    expect(request.messages.some((message: { role: string }) => message.role === 'tool')).toBe(true);
    return compatibleResponse({ role: 'assistant', content: 'Draft ready' }, 'stop');
  } });
  const result = await writingTurn(db, textModel(provider('fixture')), actor, project.id, 'Make a script', 'turn', new AbortController().signal);
  expect(result).toMatchObject({ output: 'Draft ready', draftId: expect.any(String) });
  expect(await writingHistory(db, actor.workspace_id, project.id)).toEqual([{ input: 'Make a script', output: 'Draft ready' }]);
  expect((await revisions(db, actor.workspace_id, project.id, 'script'))[0]).toMatchObject({ body: 'Draft through tool', current: false });
});

function sse(event: string, data: object) {
  return `event: ${event}\ndata: ${JSON.stringify({ type: event, ...data })}\n\n`;
}

it('streams a second protocol through the same Runner and rolls back a cancelled stream', async () => {
  const project = await createProject(db, actor, 'Stream test', 'create');
  const provider = createAnthropic({ apiKey: 'test', baseURL: 'http://example.test', fetch: async (_url, init) => {
    const { messages } = JSON.parse(String(init?.body));
    const toolResult = messages.at(-1).content.find((part: { type: string }) => part.type === 'tool_result');
    if (toolResult) expect(toolResult.tool_use_id).toBe('toolu_draft');
    const block = toolResult ? { type: 'text', text: '' } : { type: 'tool_use', id: 'toolu_draft', name: 'propose_draft', input: {} };
    const delta = toolResult ? { type: 'text_delta', text: 'Second protocol' }
      : { type: 'input_json_delta', partial_json: JSON.stringify({ kind: 'script', body: 'Anthropic tool draft' }) };
    const stream = sse('message_start', { message: { id: 'msg_test', type: 'message', role: 'assistant', model: 'fixture', content: [], stop_reason: null,
      stop_sequence: null, usage: { input_tokens: 5, output_tokens: 0 } } }) +
      sse('content_block_start', { index: 0, content_block: block }) +
      sse('content_block_delta', { index: 0, delta }) +
      sse('content_block_stop', { index: 0 }) + sse('message_delta', { delta: { stop_reason: toolResult ? 'end_turn' : 'tool_use', stop_sequence: null }, usage: { output_tokens: 2 } }) +
      sse('message_stop', {});
    return new Response(stream, { headers: { 'content-type': 'text/event-stream' } });
  } });
  const model = textModel(provider('fixture'));
  const controller = new AbortController();
  await expect(writingTurn(db, model, actor, project.id, 'cancelled message', 'cancel', controller.signal, () => controller.abort())).rejects.toBeDefined();
  expect(controller.signal.aborted).toBe(true);
  expect(await writingHistory(db, actor.workspace_id, project.id)).toEqual([]);
  expect(await revisions(db, actor.workspace_id, project.id, 'script')).toEqual([]);
  const deltas: string[] = [];
  const result = await writingTurn(db, model, actor, project.id, 'stream message', 'stream', new AbortController().signal, (delta) => deltas.push(delta));
  expect(deltas.join('')).toBe('Second protocol');
  expect(result.output).toBe('Second protocol');
  expect((await revisions(db, actor.workspace_id, project.id, 'script'))[0]).toMatchObject({
    id: result.draftId, body: 'Anthropic tool draft', state: 'draft', current: false,
  });
  expect(await writingHistory(db, actor.workspace_id, project.id)).toHaveLength(1);
});
