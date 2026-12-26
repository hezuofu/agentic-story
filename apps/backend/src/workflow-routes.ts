import { Router, type ErrorRequestHandler, type Response } from 'express';
import { uiLocale } from './ui-locale.js';
import type { Identity } from './accounts.js';
import type { Database } from './db.js';
import { getProject } from './projects.js';
import { WritingError, writingText } from './writing.js';
import { BaselineConflict, atomicAdoption, conflictDetail, continueStage, drafts, ensureConfigBaseline,
  historyRead, impactList, localUpdate, readinessChecks, recordImpacts, refreshMerge, saveConflictDraft, workflowContext } from './workflow.js';
import { adoptTake, batches, confirmQuote, createQuote, quotePreview, type MediaKind, type QuoteInput } from './quotes.js';
import { DeliveryBlocked, deliveryChecks, exportHistory, submitExport } from './delivery.js';
import { addBibleFact, agentPlans, approvePlan, bibleFacts, bindVoice, callMcpTool, confirmBibleFact,
  createAgentPlan, decideReview, entityLocks, localVoiceSync, mcpTools, promptVersions, remixTemplate,
  reviseBibleFact, savePromptVersion, skillReviews, submitSkill, templates, toggleLock, voiceSlots } from './creative.js';
import { adoptCanvasNode, bindToCanvas, CanvasConflict, createCanvas, DEFAULT_CANVAS_ID, deleteCanvas, getCanvas, listCanvases,
  renameCanvas, saveCanvas } from './canvas.js';
import { listCanvasRuns, runCanvasNodes, selectCanvasTake } from './canvas-runs.js';
import { createCanvasProposal, decideCanvasProposal, listCanvasProposals } from './canvas-agent.js';
import { ensureProjectTemplates } from './business-catalog.js';

const actor = (response: Response): Identity => response.locals.identity;
const arrayOf = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const shotList = (value: unknown): number[] => arrayOf(value).map(Number).filter((n) => Number.isInteger(n));
const kindList = (value: unknown): MediaKind[] => arrayOf(value)
  .filter((k) => k === 'image' || k === 'video' || k === 'audio') as MediaKind[];
const text = (value: unknown, max = 120) => writingText(value, max);

export function workflowRoutes(db: Database, providerId?: string) {
  const router = Router();
  const root = '/api/projects/:workflowProject/workflow';
  router.param('workflowProject', async (_request, response, next, id: string) => {
    const project = await getProject(db, actor(response).workspace_id, id);
    if (!project) throw new WritingError(404, '项目不存在');
    response.locals.workflowProject = project;
    next();
  });
  const project = (response: Response) => (response.locals.workflowProject as { id: string }).id;
  const request = (response: Response) => response.locals.requestId as string;
  const input = (value: unknown): QuoteInput => {
    const body = (value ?? {}) as Record<string, unknown>;
    return {
      episode: text(body.episode, 120), board: text(body.board, 120),
      shots: shotList(body.shots), kinds: kindList(body.kinds),
      model: typeof body.model === 'string' ? body.model.slice(0, 120) : undefined,
      models: Object.fromEntries(['image', 'video', 'audio'].flatMap((kind) => {
        const model = (body.models as Record<string, unknown> | undefined)?.[kind];
        return typeof model === 'string' ? [[kind, model.slice(0, 120)]] : [];
      })),
      provider: providerId,
    };
  };

  /* 增量 1：只读检查与继续制作 */
  router.get(`${root}/context`, async (req, response) =>
    response.json(await workflowContext(db, actor(response), project(response),
      req.query.episode === undefined ? undefined : text(req.query.episode, 120))));
  router.get(`${root}/readiness`, async (request_, response) =>
    response.json(await readinessChecks(db, actor(response), project(response), uiLocale(request_))));
  router.get(`${root}/continue`, async (_request, response) =>
    response.json(await continueStage(db, actor(response), project(response))));

  /* 增量 2：双修订基线、409 原子采用、冲突处理、影响列表、局部更新、历史回读 */
  router.get(`${root}/conflict`, async (request_, response) => response.json({
    ...await conflictDetail(db, actor(response), project(response),
      text(request_.query.episode, 120), text(request_.query.board, 120)),
    drafts: await drafts(db, actor(response), project(response)),
  }));
  router.post(`${root}/adoption`, async (request_, response) => {
    const body = request_.body ?? {};
    response.json(await atomicAdoption(db, actor(response), project(response), {
      episode: text(body.episode, 120), board: text(body.board, 120),
      expected: typeof body.expected === 'string' ? body.expected : '',
      scriptRevision: text(body.scriptRevision, 120), configBaseline: text(body.configBaseline, 120),
      request: request(response),
    }));
  });
  router.post(`${root}/conflict/merge`, async (request_, response) => response.json(
    await refreshMerge(db, actor(response), project(response),
      text(request_.body?.episode, 120), text(request_.body?.board, 120), request(response))));
  router.post(`${root}/conflict/draft`, async (request_, response) => response.status(201).json(
    await saveConflictDraft(db, actor(response), project(response),
      text(request_.body?.episode, 120), text(request_.body?.board, 120), request(response))));
  router.post(`${root}/baselines`, async (request_, response) => response.status(201).json(
    await ensureConfigBaseline(db, actor(response), project(response),
      text(request_.body?.episode, 120), text(request_.body?.scriptRevision, 120), request(response))));
  router.get(`${root}/impacts`, async (_request, response) =>
    response.json(await impactList(db, actor(response), project(response))));
  router.post(`${root}/impacts`, async (request_, response) => {
    const body = request_.body ?? {};
    response.status(201).json(await recordImpacts(db, actor(response), project(response),
      { event: text(body.event, 160), kind: text(body.kind, 40),
        id: typeof body.sourceId === 'string' ? body.sourceId : undefined,
        revision: typeof body.revision === 'string' ? body.revision : undefined },
      arrayOf(body.targets).map((item) => {
        const target = (item ?? {}) as Record<string, unknown>;
        return { targetKind: String(target.targetKind ?? 'shot'), targetId: String(target.targetId ?? ''),
          oldVersion: typeof target.oldVersion === 'string' ? target.oldVersion : undefined,
          newVersion: typeof target.newVersion === 'string' ? target.newVersion : undefined,
          reason: typeof target.reason === 'string' ? target.reason : undefined };
      }).filter((t) => t.targetId), request(response)));
  });
  router.post(`${root}/impacts/:impactId/decision`, async (request_, response) => {
    const decision = request_.body?.decision;
    if (!['retain', 'replace', 'defer'].includes(decision)) throw new WritingError(400, '请选择保留、替换或暂缓');
    response.json(await localUpdate(db, actor(response), project(response), request_.params.impactId, decision, request(response)));
  });
  router.get(`${root}/history`, async (request_, response) => response.json(
    await historyRead(db, actor(response), project(response),
      typeof request_.query.revision === 'string' ? request_.query.revision : undefined)));

  /* 增量 3：只读报价、幂等确认批次、多 Take 唯一采用 */
  router.post(`${root}/quotes/preview`, async (request_, response) =>
    response.json(await quotePreview(db, actor(response), project(response), input(request_.body))));
  router.post(`${root}/quotes`, async (request_, response) => response.status(201).json(
    await createQuote(db, actor(response), project(response), input(request_.body), request(response))));
  router.get(`${root}/quotes/batches`, async (_request, response) =>
    response.json({ items: await batches(db, actor(response), project(response)) }));
  router.post(`${root}/quotes/:quoteId/confirm`, async (request_, response) => response.status(201).json(
    await confirmQuote(db, actor(response), project(response), request_.params.quoteId,
      typeof request_.body?.idempotencyKey === 'string' ? request_.body.idempotencyKey : '', request(response))));
  router.post(`${root}/takes`, async (request_, response) => {
    const body = request_.body ?? {};
    if (!Number.isInteger(body.shot) || !Number.isInteger(body.version)) throw new WritingError(400, '镜头序号与资产版本无效');
    response.json(await adoptTake(db, actor(response), project(response), {
      episode: text(body.episode, 120), board: text(body.board, 120), shot: Number(body.shot),
      kind: body.kind as MediaKind, asset: text(body.asset, 120), version: Number(body.version),
    }, request(response)));
  });

  /* 增量 4：交付检查、失败项阻止导出、固定输入版本回读 */
  router.get(`${root}/delivery`, async (request_, response) => response.json(
    await deliveryChecks(db, actor(response), project(response), text(request_.query.episode, 120),
      typeof request_.query.timeline === 'string' ? request_.query.timeline : undefined, uiLocale(request_))));
  router.post(`${root}/delivery/export`, async (request_, response) => {
    const body = request_.body ?? {};
    response.status(201).json(await submitExport(db, actor(response), project(response), {
      episode: text(body.episode, 120),
      timeline: typeof body.timeline === 'string' ? body.timeline : undefined,
      mode: body.mode === 'preview' ? 'preview' : 'final',
      allowStale: body.allowStale === true,
    }, request(response)));
  });
  router.get(`${root}/exports`, async (_request, response) =>
    response.json({ items: await exportHistory(db, actor(response), project(response)) }));

  /* 增量 5：创作与复用扩展 */
  router.get(`${root}/bible`, async (request_, response) => response.json({ items: await bibleFacts(db, actor(response), project(response),
    typeof request_.query.category === 'string' ? request_.query.category : undefined) }));
  router.post(`${root}/bible`, async (request_, response) => response.status(201).json(
    await addBibleFact(db, actor(response), project(response), request_.body ?? {}, request(response))));
  router.post(`${root}/bible/:factId/confirm`, async (request_, response) =>
    response.json(await confirmBibleFact(db, actor(response), project(response), request_.params.factId, request(response))));
  router.post(`${root}/bible/:factId/revise`, async (request_, response) =>
    response.json(await reviseBibleFact(db, actor(response), project(response), request_.params.factId,
      text(request_.body?.statement, 4000), request(response))));
  router.get(`${root}/prompts`, async (request_, response) => response.json({ items: await promptVersions(db, actor(response), project(response),
    typeof request_.query.shot === 'string' ? request_.query.shot : undefined) }));
  router.post(`${root}/prompts`, async (request_, response) => response.status(201).json(
    await savePromptVersion(db, actor(response), project(response), {
      shotKey: text(request_.body?.shotKey, 120), blocks: arrayOf(request_.body?.blocks),
      mentions: arrayOf(request_.body?.mentions),
    }, request(response))));
  router.get(`${root}/voices`, async (_request, response) =>
    response.json({ items: await voiceSlots(db, actor(response), project(response)) }));
  router.post(`${root}/voices`, async (request_, response) =>
    response.json(await bindVoice(db, actor(response), project(response),
      text(request_.body?.entity, 120), text(request_.body?.voice, 120), request(response))));
  router.post(`${root}/voices/:entity/sync`, async (request_, response) => {
    const decision = request_.body?.decision === 'adopt' ? 'adopt' : 'redo';
    response.json(await localVoiceSync(db, actor(response), project(response), request_.params.entity, decision, request(response)));
  });
  router.get(`${root}/templates`, async (_request, response) => {
    const identity = actor(response), id = project(response);
    await ensureProjectTemplates(db, identity.workspace_id, id);
    return response.json({ items: await templates(db, identity, id) });
  });
  router.post(`${root}/templates/:templateId/remix`, async (request_, response) =>
    response.json(await remixTemplate(db, actor(response), project(response), request_.params.templateId, request(response))));
  router.get(`${root}/reviews`, async (_request, response) =>
    response.json({ items: await skillReviews(db, actor(response), project(response)) }));
  router.post(`${root}/reviews`, async (request_, response) => response.status(201).json(
    await submitSkill(db, actor(response), project(response), text(request_.body?.name, 120), request(response))));
  router.post(`${root}/reviews/:reviewId/decision`, async (request_, response) => {
    const decision = request_.body?.decision === 'approved' ? 'approved' : 'rejected';
    response.json(await decideReview(db, actor(response), project(response), request_.params.reviewId, decision, request(response)));
  });
  router.get(`${root}/locks`, async (_request, response) =>
    response.json({ items: await entityLocks(db, actor(response), project(response)) }));
  router.post(`${root}/locks`, async (request_, response) =>
    response.json(await toggleLock(db, actor(response), project(response), text(request_.body?.entity, 120),
      request_.body?.locked === true, typeof request_.body?.style === 'string' ? request_.body.style : undefined, request(response))));
  router.get(`${root}/agent`, async (_request, response) =>
    response.json({ items: await agentPlans(db, actor(response), project(response)) }));
  router.post(`${root}/agent`, async (request_, response) => response.status(201).json(
    await createAgentPlan(db, actor(response), project(response), text(request_.body?.goal, 800),
      arrayOf(request_.body?.steps), request(response))));
  router.post(`${root}/agent/:planId/approval`, async (request_, response) =>
    response.json(await approvePlan(db, actor(response), project(response), request_.params.planId,
      request_.body?.decision === 'approved' ? 'approved' : 'rejected', request(response))));
  router.get(`${root}/mcp`, async (_request, response) =>
    response.json({ items: await mcpTools(db, actor(response)) }));
  router.post(`${root}/mcp/call`, async (request_, response) =>
    response.json(await callMcpTool(db, actor(response), project(response),
      text(request_.body?.tool, 120), text(request_.body?.method, 120))));

  /* 批次 C：无限画布 DAG 服务端持久化（多画布 + revision 乐观锁） */
  router.get(`${root}/canvases`, async (_request, response) =>
    response.json({ items: await listCanvases(db, actor(response), project(response)) }));
  router.get(`${root}/canvas`, async (request_, response) => response.json(await getCanvas(db, actor(response),
    project(response), typeof request_.query.id === 'string' ? request_.query.id : DEFAULT_CANVAS_ID)));
  router.get(`${root}/canvas/:canvasId`, async (request_, response) => response.json(await getCanvas(db,
    actor(response), project(response), request_.params.canvasId)));
  router.post(`${root}/canvases`, async (request_, response) => response.status(201).json(
    await createCanvas(db, actor(response), project(response),
      typeof request_.body?.name === 'string' ? request_.body.name : '', request(response))));
  router.put(`${root}/canvas/:canvasId`, async (request_, response) => {
    const body = request_.body ?? {};
    response.json(await saveCanvas(db, actor(response), project(response), {
      id: request_.params.canvasId,
      expectedRevision: Number(body.expectedRevision),
      nodes: body.nodes,
      edges: body.edges,
    }, request(response)));
  });
  router.patch(`${root}/canvas/:canvasId`, async (request_, response) => {
    const body = request_.body ?? {};
    response.json(await renameCanvas(db, actor(response), project(response), request_.params.canvasId,
      typeof body.name === 'string' ? body.name : '', request(response),
      typeof body.isPublic === 'boolean' ? body.isPublic : undefined));
  });
  router.delete(`${root}/canvas/:canvasId`, async (request_, response) => response.json(
    await deleteCanvas(db, actor(response), project(response), request_.params.canvasId, request(response))));

  /* F13-09 双轨双向回流：结构化实体发送到画布（绑定引用）/ 画布结果采纳回项目（绑定到实体或镜头） */
  router.post(`${root}/canvas/:canvasId/bind`, async (request_, response) => {
    const body = request_.body ?? {};
    response.json(await bindToCanvas(db, actor(response), project(response), {
      canvasId: request_.params.canvasId,
      expectedRevision: Number(body.expectedRevision),
      source: text(body.source, 200),
      title: typeof body.title === 'string' ? body.title : '',
      x: body.x, y: body.y,
    }, request(response)));
  });
  router.post(`${root}/canvas/:canvasId/adopt`, async (request_, response) => {
    const body = request_.body ?? {};
    response.json(await adoptCanvasNode(db, actor(response), project(response), {
      canvasId: request_.params.canvasId,
      expectedRevision: Number(body.expectedRevision),
      node: text(body.node, 80),
      target: text(body.target, 200),
    }, request(response)));
  });

  /* F07-05/06/13/16：节点级运行、Take 历史与采用、画布 Agent 提案（人工批准后执行） */
  router.get(`${root}/canvas/:canvasId/runs`, async (request_, response) => response.json({ items: await listCanvasRuns(
    db, actor(response), project(response), request_.params.canvasId,
    typeof request_.query.node === 'string' ? request_.query.node : undefined) }));
  router.post(`${root}/canvas/:canvasId/runs`, async (request_, response) => {
    const body = request_.body ?? {};
    response.status(201).json(await runCanvasNodes(db, actor(response), project(response), {
      canvasId: request_.params.canvasId,
      expectedRevision: Number(body.expectedRevision),
      node: typeof body.node === 'string' ? body.node : undefined,
      mode: body.mode === 'workflow' ? 'workflow' : 'node',
    }, request(response)));
  });
  router.post(`${root}/canvas/:canvasId/takes/select`, async (request_, response) => {
    const body = request_.body ?? {};
    response.json(await selectCanvasTake(db, actor(response), project(response), {
      canvasId: request_.params.canvasId,
      expectedRevision: Number(body.expectedRevision),
      node: text(body.node, 80),
      runId: text(body.runId, 80),
    }, request(response)));
  });
  router.get(`${root}/canvas/:canvasId/proposals`, async (request_, response) =>
    response.json({ items: await listCanvasProposals(db, actor(response), project(response), request_.params.canvasId) }));
  router.post(`${root}/canvas/:canvasId/proposals`, async (request_, response) => {
    const body = request_.body ?? {};
    response.status(201).json(await createCanvasProposal(db, actor(response), project(response), {
      canvasId: request_.params.canvasId,
      expectedRevision: Number(body.expectedRevision),
      goal: text(body.goal, 800),
      steps: arrayOf(body.steps),
    }, request(response)));
  });
  router.post(`${root}/canvas/:canvasId/proposals/:proposalId/decision`, async (request_, response) =>
    response.json(await decideCanvasProposal(db, actor(response), project(response), {
      canvasId: request_.params.canvasId,
      proposalId: request_.params.proposalId,
      decision: request_.body?.decision === 'approved' ? 'approved' : 'rejected',
    }, request(response))));

  const errors: ErrorRequestHandler = (error, _request, response, next) => {
    if (error instanceof BaselineConflict) return response.status(409).json({ error: error.message, changes: error.changes });
    if (error instanceof DeliveryBlocked) return response.status(409).json({ error: error.message, blockers: error.blockers });
    if (error instanceof CanvasConflict) return response.status(409).json({ error: error.message, revision: error.revision });
    return next(error);
  };
  router.use(errors);
  return router;
}
