import type { Model } from '@agentic-box/core';
import { Router, type Request, type Response } from 'express';
import type { Identity } from './accounts.js';
import type { Database } from './db.js';
import { getProject } from './projects.js';
import { creationSettings } from './creation.js';
import { scriptSections } from './production.js';
import { writingHistory, writingTurn } from './writing-agent.js';
import { decideDraft, documentKind, documentLimit, importScript, revisions, saveDraft, WritingError, writingText } from './writing.js';

export function writingRoutes(db: Database, model?: Model) {
  const router = Router();
  const actor = (response: Response): Identity => response.locals.identity;
  const api = (request: Request) => request.path.startsWith('/api/');
  const upload = '/projects/import-script';
  const path = '/projects/:projectId/writing';
  const writingUrl = (project: string, kind: string = 'script', episode?: string) => `/projects/${encodeURIComponent(project)}/writing?kind=${kind}${episode ? `&episode=${encodeURIComponent(episode)}` : ''}`;

  router.post([upload, `/api${upload}`], async (request, response) => {
    const name = writingText(request.body?.name, 120).trim();
    if (/[\u0000-\u001f\u007f]/.test(name)) throw new WritingError(400, '项目名称不能包含控制字符');
    const settings = !api(request) || request.body?.episodes !== undefined ? creationSettings(request.body) : undefined;
    const project = await importScript(db, actor(response), name, writingText(request.body?.body, documentLimit), response.locals.requestId, settings);
    return api(request) ? response.status(201).location(`/api/projects/${project}`).json({ id: project }) : response.redirect(303, writingUrl(project));
  });

  router.param('projectId', async (_request, response, next, id: string) => {
    const project = await getProject(db, actor(response).workspace_id, id);
    if (!project) throw new WritingError(404, '项目不存在');
    response.locals.project = project;
    next();
  });

  router.get<{ projectId: string }>(`/api${path}`, async (request, response) => {
    const identity = actor(response);
    const id = request.params.projectId;
    const kind = documentKind(request.query.kind ?? 'script');
    const episode = request.query.episode === undefined ? undefined : writingText(request.query.episode, 80);
    const drafts = await revisions(db, identity.workspace_id, id, kind, episode);
    return response.json({ kind, revisions: drafts });
  });

  router.post<{ projectId: string }>([`${path}/scenes`, `/api${path}/scenes`], async (request, response) => {
    const identity = actor(response);
    const project = request.params.projectId;
    const episode = writingText(request.body?.episode, 80);
    const revision = writingText(request.body?.revision, 80);
    const raw: unknown = request.body?.scene;
    const index = typeof raw === 'string' && /^\d{1,5}$/.test(raw) ? Number(raw) : raw;
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) throw new WritingError(400, '场次编号无效');
    const body = writingText(request.body?.body, documentLimit);
    const id = await db.transaction(async (client) => {
      await client.query(`SELECT kind FROM story_documents WHERE workspace_id = $1 AND project_id = $2 AND kind = 'script' FOR UPDATE`,
        [identity.workspace_id, project]);
      const { rows: [current] } = await client.query<{ body: string }>(`SELECT r.body FROM story_episodes ep
        JOIN story_revisions r ON r.id = ep.current_script
        WHERE ep.workspace_id = $1 AND ep.project_id = $2 AND ep.id = $3 AND ep.current_script = $4 FOR UPDATE OF ep`,
      [identity.workspace_id, project, episode, revision]);
      if (!current) throw new WritingError(409, '当前分集剧本已变化，请刷新');
      const scenes = scriptSections(current.body);
      if (!scenes[index]) throw new WritingError(404, '场次不存在');
      scenes[index].text = body;
      const revised = writingText(scenes.map((scene) => scene.text).join('\n\n'), documentLimit);
      return saveDraft(client, identity, project, 'script', revised, response.locals.requestId, episode);
    });
    return api(request) ? response.status(201).json({ id }) : response.redirect(303, writingUrl(project, 'script', episode));
  });

  router.post<{ projectId: string }>([`${path}/generate`, `/api${path}/generate`], async (request, response) => {
    if (!model) throw new WritingError(503, '文本模型未配置');
    const identity = actor(response);
    const project = request.params.projectId;
    const episode = request.body?.episode === undefined ? undefined : writingText(request.body.episode, 80);
    const seedId = request.body?.seed === undefined ? undefined : writingText(request.body.seed, 80);
    const seed = seedId ? (await revisions(db, identity.workspace_id, project, 'bible')).find((draft) => draft.id === seedId && draft.state !== 'rejected')?.body : undefined;
    if (seedId && !seed) throw new WritingError(404, '创作构想不存在');
    const message = seed ? '根据创作构想、设定和集数生成短剧剧本草稿。按集、场次分段，包含动作和对白。' : writingText(request.body?.message, 1000);
    const controller = new AbortController();
    response.once('close', () => { if (!response.writableEnded) controller.abort(); });
    const result = await writingTurn(db, model, identity, project, message, response.locals.requestId, controller.signal, undefined, episode, true, seed).catch((error) => {
      if (error instanceof WritingError) throw error;
      throw new WritingError(502, '文本供应商未完成剧本生成，请重试');
    });
    return api(request) ? response.status(201).json(result) : response.redirect(303, writingUrl(project, 'script', episode));
  });

  router.post<{ projectId: string }>([`${path}/drafts`, `/api${path}/drafts`], async (request, response) => {
    const kind = documentKind(request.body?.kind);
    const body = writingText(request.body?.body, documentLimit);
    const episode = request.body?.episode === undefined ? undefined : writingText(request.body.episode, 80);
    const id = await db.transaction((client) => saveDraft(client, actor(response), request.params.projectId, kind, body, response.locals.requestId, episode));
    return api(request) ? response.status(201).json({ id }) : response.redirect(303, writingUrl(request.params.projectId, kind, episode));
  });

  router.post<{ projectId: string }>([`${path}/decision`, `/api${path}/decision`], async (request, response) => {
    const kind = documentKind(request.body?.kind);
    const id = writingText(request.body?.id, 80);
    const expected = request.body?.expected === '' ? '' : writingText(request.body?.expected, 80);
    const decision = request.body?.decision;
    if (decision !== 'accept' && decision !== 'reject') throw new WritingError(400, '请选择采用或拒绝');
    const episode = request.body?.episode === undefined ? undefined : writingText(request.body.episode, 80);
    await decideDraft(db, actor(response), request.params.projectId, kind, id, expected, decision === 'accept', response.locals.requestId, episode);
    return api(request) ? response.status(204).end() : response.redirect(303, writingUrl(request.params.projectId, kind, episode));
  });

  router.get<{ projectId: string }>(`/api${path}/chat`, async (request, response) => {
    response.json({ turns: await writingHistory(db, actor(response).workspace_id, request.params.projectId) });
  });

  router.post<{ projectId: string }>(`/api${path}/chat`, async (request, response) => {
    if (!model) throw new WritingError(503, '文本模型未配置');
    const text = writingText(request.body?.message, 8000);
    const episode = request.body?.episode === undefined ? undefined : writingText(request.body.episode, 80);
    const controller = new AbortController();
    response.once('close', () => { if (!response.writableEnded) controller.abort(); });
    const stream = request.body?.stream === true;
    const send = (event: object) => {
      if (response.destroyed) return;
      if (!response.headersSent) response.type('application/x-ndjson').setHeader('X-Accel-Buffering', 'no');
      response.write(`${JSON.stringify(event)}\n`);
    };
    try {
      const result = await writingTurn(db, model, actor(response), request.params.projectId, text, response.locals.requestId, controller.signal,
        stream ? (delta) => send({ type: 'delta', delta }) : undefined, episode);
      if (stream) {
        send({ type: 'done', ...result });
        return response.end();
      }
      return response.json(result);
    } catch (error) {
      if (response.destroyed) return;
      const problem = error instanceof WritingError ? error : new WritingError(502, '写作服务未完成本次请求');
      if (!response.headersSent) throw problem;
      send({ type: 'error', error: problem.message });
      return response.end();
    }
  });

  return router;
}
