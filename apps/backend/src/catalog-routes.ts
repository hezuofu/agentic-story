import type { Identity } from './accounts.js';
import type { Database } from './db.js';
import { Router } from 'express';
import { catalogSkillReviews, decideSkillVersion, loadCatalog, purchaseCredits, submitShowcase, submitSkill, subscribePlan, toggleSkillFavorite } from './business-catalog.js';
import { WritingError } from './writing.js';

export function catalogRoutes(db: Database) {
  const router = Router();
  const actor = (response: any): Identity => response.locals.identity;

  router.get('/api/catalog', async (request, response) => {
    const project = typeof request.query.project === 'string' ? request.query.project : undefined;
    return response.json(await loadCatalog(db, actor(response), project));
  });

  router.post('/api/catalog/skills/:skillId/favorite', async (request, response) => {
    return response.json(await toggleSkillFavorite(db, actor(response), request.params.skillId));
  });

  router.get('/api/catalog/skill-reviews', async (_request, response) => {
    const me = actor(response);
    if (me.role !== 'owner' && me.role !== 'reviewer') throw new WritingError(403, '需要审核权限');
    return response.json({ items: await catalogSkillReviews(db, me.workspace_id) });
  });

  router.post('/api/catalog/skill-reviews/:id/decision', async (request, response) => {
    const decision = request.body?.decision;
    if (decision !== 'approved' && decision !== 'rejected') throw new WritingError(400, '审核结果无效');
    return response.json(await decideSkillVersion(db, actor(response), request.params.id, decision));
  });

  router.post('/api/catalog/skills', async (request, response) => {
    const body = request.body ?? {};
    if (typeof body.name !== 'string' || !body.name.trim() || typeof body.category !== 'string' || !body.category.trim()) {
      throw new WritingError(400, '请填写技能名称并选择分类');
    }
    return response.status(201).json(await submitSkill(db, actor(response), {
      name: body.name, category: body.category,
      description: typeof body.description === 'string' ? body.description : '',
      tag: typeof body.tag === 'string' ? body.tag : '',
    }));
  });

  router.post('/api/catalog/credits/purchase', async (request, response) => {
    const packageId = (request.body ?? {}).packageId;
    if (typeof packageId !== 'string' || !packageId.trim()) throw new WritingError(400, '请指定要购买的商品');
    return response.status(201).json(await purchaseCredits(db, actor(response), packageId));
  });

  router.post('/api/catalog/subscriptions', async (request, response) => {
    const packageId = (request.body ?? {}).packageId;
    if (typeof packageId !== 'string' || !packageId.trim()) throw new WritingError(400, '请指定要订阅的方案');
    return response.status(201).json(await subscribePlan(db, actor(response), packageId));
  });

  router.post('/api/catalog/submissions', async (request, response) => {
    const body = request.body ?? {};
    if (typeof body.workTitle !== 'string' || !body.workTitle.trim()) {
      throw new WritingError(400, '请填写作品标题');
    }
    const result = await submitShowcase(db, actor(response), {
      workTitle: body.workTitle,
      episode: typeof body.episode === 'string' ? body.episode : '',
      synopsis: typeof body.synopsis === 'string' ? body.synopsis : '',
      scriptDescription: typeof body.scriptDescription === 'string' ? body.scriptDescription : '',
      publish: body.publish === true,
      projectId: typeof body.projectId === 'string' ? body.projectId : undefined,
      episodeId: typeof body.episodeId === 'string' ? body.episodeId : undefined,
      exportId: typeof body.exportId === 'string' ? body.exportId : undefined,
    });
    return response.status(201).json(result);
  });

  return router;
}
