import type { Model } from '@agentic-box/core';
import { Router, type ErrorRequestHandler, type Request, type Response } from 'express';
import type { Identity } from './accounts.js';
import type { Database } from './db.js';
import { getProject } from './projects.js';
import { escapeHtml as escape, problemView } from './views.js';
import { badge, emptyState, noticeBar, panelTitle, segNav } from './ui.js';
import { studioFrame } from './studio.js';
import { creationSettings } from './creation.js';
import { productionData, scriptSections } from './production.js';
import { writingHistory, writingTurn } from './writing-agent.js';
import { decideDraft, documentKind, documentKinds, documentLimit, importScript, revisions, saveDraft, WritingError, writingText } from './writing.js';

function hidden(name: string, value: string) {
  return `<input type="hidden" name="${name}" value="${escape(value)}">`;
}

export function writingRoutes(db: Database, model?: Model) {
  const router = Router();
  const actor = (response: Response): Identity => response.locals.identity;
  const api = (request: Request) => request.path.startsWith('/api/');
  const upload = '/projects/import-script';
  const path = '/projects/:projectId/writing';
  const writingUrl = (project: string, kind: string = 'script', episode?: string) => `/projects/${encodeURIComponent(project)}/writing?kind=${kind}${episode ? `&episode=${encodeURIComponent(episode)}` : ''}`;

  router.get(upload, (_request, response) => response.redirect(303, '/'));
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

  router.get<{ projectId: string }>([path, `/api${path}`], async (request, response) => {
    const identity = actor(response);
    const id = request.params.projectId;
    const kind = documentKind(request.query.kind ?? 'script');
    const episode = request.query.episode === undefined ? undefined : writingText(request.query.episode, 80);
    const drafts = await revisions(db, identity.workspace_id, id, kind, episode);
    if (api(request)) return response.json({ kind, revisions: drafts });
    const base = `/projects/${encodeURIComponent(id)}/writing`;
    const current = drafts.find((draft) => draft.current)?.id ?? '';
    const { episodes } = await productionData(db, identity, id);
    const selected = episodes.find((item) => item.id === episode);
    const episodeField = episode ? hidden('episode', episode) : '';
    const episodeTabs = kind === 'script' ? segNav([['项目剧本', base, !episode],
      ...episodes.map((item): [string, string, boolean] => [`第 ${item.number} 集`, writingUrl(id, 'script', item.id), episode === item.id])], '分集剧本') : '';
    const canEdit = ['owner', 'editor'].includes(identity.role);
    const canReview = ['owner', 'reviewer'].includes(identity.role);
    const seed = kind === 'bible' ? drafts.find((draft) => draft.current) ?? drafts.find((draft) => draft.state === 'draft') : undefined;
    const generate = model && canEdit && (seed || kind === 'script') ? `<div class="composer composer-inline"><form class="fields" method="post" action="${base}/generate">${episodeField}
      ${seed ? hidden('seed', seed.id) : '<label>创作要求<input name="message" maxlength="1000" required></label>'}<button class="primary">${episode ? '生成分集剧本草稿' : '生成剧本草稿'}</button></form></div>` : '';
    const tabs = segNav(Object.entries(documentKinds).map(([key, name]): [string, string, boolean] => [name, `${base}?kind=${key}`, kind === key]), '文档类型');
    const script = selected ? drafts.find((draft) => draft.current) : undefined;
    const scenes = script && canEdit ? `<section class="writing-scenes"><div class="section-head"><h3>场次</h3><span>${scriptSections(script.body).length} 场</span></div>
      <div class="check-list">${scriptSections(script.body).map((scene, index) => `<div class="chapter-item"><details class="chapter"><summary>${escape(scene.title)}</summary>
      <form class="fields book-form" method="post" action="${base}/scenes">${episodeField}${hidden('revision', script.id)}${hidden('scene', String(index))}
      <label>场次正文<textarea name="body" rows="6" maxlength="${documentLimit}" required>${escape(scene.text)}</textarea></label><button class="secondary">保存场次草稿</button></form></details></div>`).join('')}</div></section>` : '';
    const items = drafts.map((draft) => {
      const label = draft.current ? '当前稿件' : ({ draft: '待审核', accepted: '已采用', rejected: '已拒绝' }[draft.state] ?? '');
      const tone = draft.current ? 'accent' : draft.state === 'accepted' ? 'success' : draft.state === 'draft' ? 'warn' : 'muted';
      return `<div class="update-item chapter-item"><details class="chapter"${draft.current ? ' open' : ''}><summary>${badge(label, tone)} <span>${draft.created_at.toISOString().replace('T', ' ').slice(0, 16)} UTC</span></summary>
      <p class="chapter-text">${escape(draft.body)}</p>${draft.state === 'draft' && canReview ? `<form class="actions" method="post" action="${base}/decision">
      ${episodeField}${hidden('kind', kind)}${hidden('id', draft.id)}${hidden('expected', current)}<button class="primary" name="decision" value="accept">采用</button><button class="secondary" name="decision" value="reject">拒绝</button></form>` : ''}</details></div>`;
    }).join('');
    return response.send(studioFrame(response, '写作', `<a class="back" href="/projects/${encodeURIComponent(id)}">← 返回项目</a>
      ${panelTitle(escape(response.locals.project.name), '剧本创作 · 稿件与分集管理', `<a class="btn btn-primary" href="/projects/${encodeURIComponent(id)}/production">下一步：资产库</a>`)}
      <div class="tabs-wrap">${tabs}${episodeTabs}</div>
      <section class="writing-board"><div class="section-head"><h2>${selected ? `第 ${selected.number} 集 · ` : ''}${documentKinds[kind]}</h2><span>${drafts.length} 份稿件</span></div>
      ${generate}${items ? `<div class="update-list">${items}</div>` : emptyState('暂无稿件')}
      ${canEdit ? `<details class="chapter chapter-item composer-inline"><summary>新增草稿</summary><form class="fields book-form" method="post" action="${base}/drafts">
      ${episodeField}${hidden('kind', kind)}<label>稿件正文<textarea name="body" rows="12" maxlength="${documentLimit}" required>${escape(script?.body ?? '')}</textarea></label><button class="primary">保存草稿</button></form></details>` : ''}${scenes}
      ${noticeBar('稿件采用后进入分集制作；未确认草稿不会自动拆镜或触发付费生成。')}</section>`, 'writing', episode));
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

  const errorHandler: ErrorRequestHandler = (error, request, response, next) => {
    if (!(error instanceof WritingError)) return next(error);
    return api(request) ? response.status(error.status).json({ error: error.message, requestId: response.locals.requestId })
      : response.status(error.status).send(problemView(error.message, actor(response)));
  };
  router.use(errorHandler);
  return router;
}
