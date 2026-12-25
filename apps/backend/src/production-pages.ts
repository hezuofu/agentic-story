import { createHash } from 'node:crypto';
import { Router, raw, type ErrorRequestHandler, type Response } from 'express';
import type { Identity } from './accounts.js';
import type { Database } from './db.js';
import { getProject } from './projects.js';
import { adoptBoard, createBoard, createEntity, createEpisode, editShotStructure, entityKinds, episodeBoards, parseScenes, productionData } from './production.js';
import { escapeHtml as e, problemView } from './views.js';
import { badge, noticeBar, panelTitle } from './ui.js';
import { studioFrame } from './studio.js';
import { WritingError, writingText } from './writing.js';
import { adoptShotMedia, entityMedia, shotMedia, updateEntityMedia } from './shot-media.js';
import { changeJob, enqueueMediaBatch, mediaList, uploadShotCandidate } from './media.js';
import type { MediaProvider } from './media-provider.js';
import { shotRows, assetCards, shotPreviewDialog } from './production-ui.js';
import { exportActions, timelineImportAction } from './timeline-pages.js';
import { mediaLimit, type LocalMediaStore } from './media-store.js';
import { downloadShotMedia } from './shot-download.js';

const url = (value: string) => encodeURIComponent(value);
const hidden = (name: string, value: string) => `<input type="hidden" name="${name}" value="${e(value)}">`;
const assetKind = (value: unknown): keyof typeof entityKinds | undefined =>
  typeof value === 'string' && Object.hasOwn(entityKinds, value) ? value as keyof typeof entityKinds : undefined;

export function productionRoutes(db: Database, store: LocalMediaStore, provider?: MediaProvider) {
  const router = Router();
  const actor = (response: Response): Identity => response.locals.identity;
  const path = '/projects/:productionProject/production';
  const base = (project: string) => `/projects/${url(project)}/production`;
  const episodeUrl = (project: string, episode: string) => `${base(project)}/episodes/${url(episode)}`;
  router.param('productionProject', async (_request, response, next, id: string) => {
    const project = await getProject(db, actor(response).workspace_id, id);
    if (!project) throw new WritingError(404, '项目不存在');
    response.locals.project = project;
    next();
  });
  router.get<{ productionProject: string }>([path, `/api${path}`], async (request, response) => {
    const project = request.params.productionProject;
    const identity = actor(response);
    const data = await productionData(db, identity, project);
    const candidates = await entityMedia(db, identity, project);
    if (request.path.startsWith('/api/')) return response.json({ ...data, candidates });
    const kind = assetKind(request.query.kind);
    const categories = [['', '全部'], ...Object.entries(entityKinds)];
    const options = Object.entries(entityKinds).map(([key, title]) => `<option value="${key}"${kind === key ? ' selected' : ''}>${title}</option>`).join('');
    const canEdit = ['owner', 'editor'].includes(identity.role);
    const media = (await mediaList(db, identity, project)).assets;
    return response.send(studioFrame(response, '资产库', `${panelTitle('视觉资产', '镜头绑定具体资产版本，而非角色名 · 点击版本查看引用镜头',
      `<a class="btn btn-ghost btn-sm" href="/projects/${url(project)}/media">媒体文件</a><a class="btn btn-primary btn-sm" href="${base(project)}/episodes">下一步：分集视频</a>`)}
      <nav class="tabs-wrap production-tabs" aria-label="资产类型">${categories.map(([key, label]) => `<a class="tab" href="${base(project)}${key ? `?kind=${key}` : ''}"${(kind ?? '') === key ? ' aria-current="page" data-active' : ''}>${label}${badge(String(key ? data.entities.filter((item) => item.kind === key).length : data.entities.length))}</a>`).join('')}</nav>
      ${canEdit ? `<details class="chapter chapter-item composer-inline"><summary>添加资产</summary><form class="fields form-view" action="${base(project)}/entities" method="post"><label>类型<select name="kind">${options}</select></label><label>名称<input name="name" maxlength="120" required></label><label>描述<textarea name="description" maxlength="2000" rows="4" required></textarea></label><button class="primary">添加实体</button></form></details>` : ''}
      ${assetCards(project, data.entities.filter((item) => !kind || item.kind === kind), candidates, media, identity.role, kind)}`, 'production'));
  });
  router.get<{ productionProject: string }>(`${path}/episodes`, async (request, response) => {
    const project = request.params.productionProject;
    const identity = actor(response);
    const { episodes, scriptRevision } = await productionData(db, identity, project);
    const canEdit = ['owner', 'editor'].includes(identity.role);
    const listing = episodes.map((episode) => `<li><a href="${episodeUrl(project, episode.id)}"><span class="episode-number num">${String(episode.number).padStart(2, '0')}</span>
      <span class="update-info"><span class="t">${e(episode.title)}</span><span class="d">${episode.adopted_board ? '分镜已采用' : episode.current_script || scriptRevision ? '待制作分镜' : '待采用剧本'}</span></span>
      ${badge(episode.adopted_board ? '已采用' : '待制作', episode.adopted_board ? 'success' : 'warn')}</a></li>`).join('');
    return response.send(studioFrame(response, '分集视频', `${panelTitle('分集视频', `${episodes.length} 集 · 按集数排序`, `<a class="btn btn-ghost btn-sm" href="${base(project)}">返回资产库</a>`)}
      ${canEdit ? `<details class="chapter chapter-item composer-inline"${listing ? '' : ' open'}><summary>新建剧集</summary><form class="fields form-view" action="${base(project)}/episodes" method="post"><label>剧集名称<input name="title" required maxlength="120"></label><button class="primary">新建剧集</button></form></details>` : ''}
      ${listing ? `<ol class="episode-list update-list">${listing}</ol>` : '<p class="empty">暂无剧集</p>'}`, 'episodes'));
  });
  router.post<{ productionProject: string; entity: string }>([`${path}/entities/:entity/media`, `/api${path}/entities/:entity/media`], async (request, response) => {
    const { productionProject: project, entity } = request.params;
    const intent = request.body?.intent;
    if (intent !== 'link' && intent !== 'adopt') throw new WritingError(400, '请选择候选操作');
    if (intent === 'adopt' ? !['owner', 'reviewer'].includes(actor(response).role) : !['owner', 'editor'].includes(actor(response).role)) throw new WritingError(403, '当前角色无权执行此操作');
    const { asset, version } = assetChoice(request.body?.asset);
    await updateEntityMedia(db, actor(response), project, entity, asset, version, intent === 'adopt', response.locals.requestId);
    const kind = assetKind(request.body?.category);
    return request.path.startsWith('/api/') ? response.status(204).end() : response.redirect(303, `${base(project)}${kind ? `?kind=${kind}` : ''}#entity-${url(entity)}`);
  });
  router.post<{ productionProject: string }>([`${path}/episodes`, `/api${path}/episodes`], async (request, response) => {
    const project = request.params.productionProject;
    const id = await createEpisode(db, actor(response), project, writingText(request.body?.title, 120).trim(), response.locals.requestId);
    return request.path.startsWith('/api/') ? response.status(201).json({ id }) : response.redirect(303, episodeUrl(project, id));
  });
  router.post<{ productionProject: string }>([`${path}/entities`, `/api${path}/entities`], async (request, response) => {
    const project = request.params.productionProject;
    const kind = writingText(request.body?.kind, 30);
    const id = await createEntity(db, actor(response), project, kind, writingText(request.body?.name, 120).trim(),
      writingText(request.body?.description, 2000), response.locals.requestId);
    return request.path.startsWith('/api/') ? response.status(201).json({ id }) : response.redirect(303, `${base(project)}?kind=${url(kind)}#entity-${url(id)}`);
  });
  const ep = `${path}/episodes/:episode`;
  router.post<{ productionProject: string; episode: string }>(`/api${ep}/shot-candidates`,
    raw({ type: ['image/*', 'video/*', 'audio/*'], limit: mediaLimit, inflate: false }), async (request, response) => {
      if (!Buffer.isBuffer(request.body)) throw new WritingError(415, '请选择受支持的图片、视频或音频文件');
      const { productionProject: project, episode } = request.params;
      const { kind, board, shot, name } = request.query;
      if (kind !== 'image' && kind !== 'video' && kind !== 'audio') throw new WritingError(400, '媒体类型无效');
      const result = await uploadShotCandidate(db, store, actor(response), project,
        { episode, kind, board: writingText(board, 80), shot: shotNumber(shot) }, writingText(name, 120).trim(), request.get('content-type') ?? '', request.body, response.locals.requestId);
      return response.status(201).json(result);
    });
  router.get<{ productionProject: string; episode: string }>(`${ep}/assets.zip`, async (request, response) => {
    const { productionProject: project, episode } = request.params;
    const board = writingText(request.query.board, 80);
    await downloadShotMedia(db, store, actor(response), project, episode, board, response);
  });
  router.get<{ productionProject: string; episode: string }>([ep, `/api${ep}`], async (request, response) => {
    const { productionProject: project, episode: id } = request.params;
    const identity = actor(response);
    const { episode, boards } = await episodeBoards(db, identity, project, id);
    const data = await productionData(db, identity, project);
    const scriptRevision = episode.current_script ?? data.scriptRevision;
    const here = episodeUrl(project, id);
    const selected = typeof request.query.board === 'string' ? boards.find((board) => board.id === request.query.board) : boards[0];
    if (request.query.board && !selected) throw new WritingError(404, '分镜版本不存在');
    const media = selected ? await shotMedia(db, identity, project, id, selected.id) : { adopted: [], jobs: [], candidates: [] };
    if (request.path.startsWith('/api/')) return response.json({ episode, boards, scriptRevision, media });
    const files = (await mediaList(db, identity, project)).assets.filter((asset) => !asset.job_id && !asset.shot_candidate);
    const versions = boards.map((board, index) => `<li><a href="${here}?board=${url(board.id)}"${selected?.id === board.id ? ' aria-current="page"' : ''}>${board.id === episode.adopted_board ? '已采用版本' : `版本 ${index + 1}`}</a></li>`).join('');
    const canEdit = ['owner', 'editor'].includes(identity.role);
    const canReview = ['owner', 'reviewer'].includes(identity.role);
    const active = selected?.id === episode.adopted_board;
    const { rows: [edit] } = await db.query<{ current_timeline: string | null }>('SELECT current_timeline FROM story_episodes WHERE workspace_id = $1 AND project_id = $2 AND id = $3', [identity.workspace_id, project, id]);
    const shots = selected?.scenes.reduce((count, scene) => count + scene.shots.length, 0) ?? 0;
    const visuals = new Set(media.adopted.filter((file) => file.kind !== 'audio').map((file) => file.shot_index)).size;
    const table = selected ? shotRows({ here, project, board: selected, media, files, entities: data.entities, role: identity.role, adopted: active, models: provider?.models ?? {} }) : '';
    const use = selected && episode.adopted_board !== selected.id && canReview ? `<form method="post" action="${here}/adoption">${hidden('id', selected.id)}${hidden('expected', episode.adopted_board ?? '')}<button class="primary">采用分镜</button></form>` : '';
    const timeline = `${here}/timeline`;
    const output = edit?.current_timeline ? canEdit ? exportActions(timeline, edit.current_timeline) : ''
      : canEdit && active && selected && shots > 0 && visuals === shots ? timelineImportAction(timeline, selected.id, '')
        : `<p class="studio-muted">${canEdit && active ? '所有镜头采用画面后可创建时间线' : '尚未创建时间线'}</p>`;
    return response.send(studioFrame(response, '分镜', `<a class="back" href="${base(project)}/episodes">← 返回分集</a>
      ${panelTitle(`第 ${episode.number} 集 · ${e(episode.title)}`, `${shots} 个镜头 · ${visuals} 个已采用画面`, `<a class="btn btn-ghost btn-sm" href="/projects/${url(project)}/writing?episode=${url(id)}">分集剧本</a><a class="btn btn-ghost btn-sm" href="${timeline}">时间线与导出</a>`)}
      <div class="notice-bar" aria-label="分集成片"><span>${shots} 个镜头 · ${visuals} 个已采用画面</span><span class="spacer"></span><div class="card-actions">${active && selected && media.adopted.length ? `<a class="btn btn-ghost btn-sm" href="${here}/assets.zip?board=${url(selected.id)}">批量下载已采用素材</a>` : ''}${output}</div></div>
      <section><div class="section-head"><h2>分镜版本</h2><span>${boards.length} 个版本</span></div>${versions ? `<ul class="version-links">${versions}</ul>` : '<p class="empty">暂无分镜</p>'}
      ${scriptRevision && canEdit ? `<form class="actions composer-inline" method="post" action="${here}/boards"><label>单镜秒数<input name="seconds" type="number" min="1" max="60" step="0.1" value="5" required></label><button class="btn btn-primary btn-sm">从已采用剧本拆分</button></form>` : !scriptRevision ? `<p><a href="/projects/${url(project)}/writing?episode=${url(id)}">先采用剧本</a></p>` : ''}</section>
      ${selected ? `<section><div class="section-head"><h2>场次与镜头</h2><span>${shots} 镜</span></div>${selected.script_revision !== scriptRevision ? noticeBar('当前剧本已更新，请核对镜头与剧本的一致性') : ''}${use}${table}</section>${shotPreviewDialog()}<script type="module" src="/shot-preview.js"></script>${active && canEdit ? '<script type="module" src="/upload.js"></script>' : ''}` : ''}`, 'board', id));
  });
  router.post<{ productionProject: string; episode: string }>([`${ep}/shot-media`, `/api${ep}/shot-media`], async (request, response) => {
    const { productionProject: project, episode } = request.params;
    const board = writingText(request.body?.board, 80);
    const shot = shotNumber(request.body?.shot);
    const { asset, version } = assetChoice(request.body?.asset);
    const expected = request.body?.expected === '' ? '' : writingText(request.body?.expected, 100);
    await adoptShotMedia(db, actor(response), project, episode, board, shot, asset, version, expected, response.locals.requestId);
    return request.path.startsWith('/api/') ? response.status(204).end() : response.redirect(303, `${episodeUrl(project, episode)}#shot-${shot}`);
  });
  router.post<{ productionProject: string; episode: string }>([`${ep}/generation`, `/api${ep}/generation`], async (request, response) => {
    if (!provider) throw new WritingError(503, '媒体模型未配置');
    const { productionProject: project, episode } = request.params;
    const board = writingText(request.body?.board, 80);
    const kind = request.body?.kind;
    if (kind !== 'image' && kind !== 'video' && kind !== 'audio') throw new WritingError(400, '媒体类型无效');
    const key = writingText(request.body?.key, 36);
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key)) throw new WritingError(400, '请求编号无效');
    const raw = request.body?.shots;
    if (raw === undefined) throw new WritingError(400, '请先选择要生成的镜头');
    const shots = [...new Set((Array.isArray(raw) ? raw : [raw]).map(shotNumber))];
    const jobs = await enqueueMediaBatch(db, actor(response), project, provider, shots.map((shot) => {
      const digest = createHash('sha256').update(`${key.toLowerCase()}:${shot}`).digest('hex');
      return { episode, board, shot, kind, key: `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-8${digest.slice(17, 20)}-${digest.slice(20, 32)}` };
    }), response.locals.requestId);
    return request.path.startsWith('/api/') ? response.status(202).json({ jobs }) : response.redirect(303, `${episodeUrl(project, episode)}#shot-${shots[0]}`);
  });
  router.post<{ productionProject: string; episode: string; job: string }>([`${ep}/generation/:job/retry`, `/api${ep}/generation/:job/retry`], async (request, response) => {
    const { productionProject: project, episode, job } = request.params;
    const identity = actor(response);
    const { rows: [record] } = await db.query<{ shot_index: number }>(`SELECT j.shot_index FROM story_generation_jobs j JOIN story_episodes ep
      ON ep.workspace_id = j.workspace_id AND ep.project_id = j.project_id AND ep.id = j.episode_id AND ep.adopted_board = j.board_id
      WHERE j.workspace_id = $1 AND j.project_id = $2 AND j.episode_id = $3 AND j.id = $4`, [identity.workspace_id, project, episode, job]);
    if (!record) throw new WritingError(409, '请从已采用的分镜重试');
    await changeJob(db, identity, project, job, 'retry', response.locals.requestId);
    return request.path.startsWith('/api/') ? response.status(204).end() : response.redirect(303, `${episodeUrl(project, episode)}#shot-${record.shot_index}`);
  });
  router.post<{ productionProject: string; episode: string }>([`${ep}/shot-edit`, `/api${ep}/shot-edit`], async (request, response) => {
    const { productionProject: project, episode } = request.params;
    const parent = writingText(request.body?.parent, 80);
    const index = shotNumber(request.body?.shot);
    const { boards } = await episodeBoards(db, actor(response), project, episode);
    const scenes = boards.find((board) => board.id === parent)?.scenes;
    const shot = scenes?.flatMap((scene) => scene.shots)[index];
    if (!shot) throw new WritingError(404, '镜头版本不存在');
    shot.description = writingText(request.body?.description, 4000);
    shot.prompt = request.body?.prompt ?? '';
    shot.seconds = Number(request.body?.seconds);
    shot.framing = request.body?.framing ?? '';
    const entities = request.body?.entities;
    shot.entities = Array.isArray(entities) ? entities : entities ? [entities] : [];
    const id = await createBoard(db, actor(response), project, episode, { parent, scenes: parseScenes(scenes), inheritUnchangedMedia: true }, response.locals.requestId);
    return request.path.startsWith('/api/') ? response.status(201).json({ id }) : response.redirect(303, `${episodeUrl(project, episode)}?board=${url(id)}#shot-${index}`);
  });
  router.post<{ productionProject: string; episode: string }>([`${ep}/shot-structure`, `/api${ep}/shot-structure`], async (request, response) => {
    const { productionProject: project, episode } = request.params;
    const { action, parent: rawParent, scene, shot, description, seconds } = request.body ?? {};
    const parent = writingText(rawParent, 80);
    if (action !== 'add' && action !== 'up' && action !== 'down' && action !== 'remove') throw new WritingError(400, '镜头操作无效');
    const { boards } = await episodeBoards(db, actor(response), project, episode);
    const source = boards.find((board) => board.id === parent);
    if (!source) throw new WritingError(404, '分镜版本不存在');
    const { scenes, index } = editShotStructure(source.scenes, action === 'add' ? {
      action, scene: structureIndex(scene, 100, '场次编号无效'), description,
      seconds: typeof seconds === 'number' || typeof seconds === 'string' ? Number(seconds) : NaN,
    } : { action, shot: shotNumber(shot) });
    const id = await createBoard(db, actor(response), project, episode, { parent, scenes }, response.locals.requestId);
    return request.path.startsWith('/api/') ? response.status(201).json({ id, shot: index })
      : response.redirect(303, `${episodeUrl(project, episode)}?board=${url(id)}#shot-${index}`);
  });
  router.post<{ productionProject: string; episode: string }>([`${ep}/boards`, `/api${ep}/boards`], async (request, response) => {
    const { productionProject: project, episode } = request.params;
    const parent = request.body?.parent ? writingText(request.body.parent, 80) : undefined;
    let raw: unknown = request.body?.scenes;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch { throw new WritingError(400, '场次和镜头 JSON 无效'); }
    }
    if (parent && !raw) throw new WritingError(400, '请提供修订后的场次和镜头');
    const scenes = raw === undefined ? undefined : parseScenes(raw);
    const seconds = Number(request.body?.seconds ?? 5);
    if (!Number.isFinite(seconds) || seconds < 1 || seconds > 60) throw new WritingError(400, '单镜时长须在 1 到 60 秒之间');
    const id = await createBoard(db, actor(response), project, episode, { parent, scenes, seconds }, response.locals.requestId);
    return request.path.startsWith('/api/') ? response.status(201).json({ id }) : response.redirect(303, `${episodeUrl(project, episode)}?board=${url(id)}`);
  });
  router.post<{ productionProject: string; episode: string }>([`${ep}/adoption`, `/api${ep}/adoption`], async (request, response) => {
    const { productionProject: project, episode } = request.params;
    const id = writingText(request.body?.id, 80);
    const expected = request.body?.expected === '' ? '' : writingText(request.body?.expected, 80);
    await adoptBoard(db, actor(response), project, episode, id, expected, response.locals.requestId);
    return request.path.startsWith('/api/') ? response.status(204).end() : response.redirect(303, episodeUrl(project, episode));
  });
  const handler: ErrorRequestHandler = (error, request, response, next) => {
    if (!(error instanceof WritingError)) return next(error);
    return request.path.startsWith('/api/') ? response.status(error.status).json({ error: error.message, requestId: response.locals.requestId })
      : response.status(error.status).send(problemView(error.message, actor(response)));
  };
  router.use(handler);
  return router;
}

function structureIndex(raw: unknown, limit: number, message: string) {
  const number = typeof raw === 'string' && /^\d{1,3}$/.test(raw) ? Number(raw) : raw;
  if (typeof number !== 'number' || !Number.isInteger(number) || number < 0 || number >= limit) throw new WritingError(400, message);
  return number;
}

const shotNumber = (raw: unknown) => structureIndex(raw, 250, '镜头编号无效');

function assetChoice(raw: unknown) {
  const value = writingText(raw, 100).match(/^([^:]+):([1-9]\d{0,9})$/);
  if (!value || Number(value[2]) > 2147483647) throw new WritingError(400, '请指定素材版本');
  return { asset: value[1], version: Number(value[2]) };
}
