import type { Response } from 'express';
import type { Identity } from './accounts.js';
import type { Database } from './db.js';
import type { Project } from './projects.js';
import { badge, escapeHtml as e, galleryHead, noticeBar, panelTitle } from './ui.js';
import { frame } from './views.js';
import { writingHistory } from './writing-agent.js';

type Stage = 'overview' | 'writing' | 'production' | 'episodes' | 'board' | 'media' | 'timeline' | 'release';
type Episode = { id: string; number: number; title: string; adopted_board: string | null; current_timeline: string | null };
type Task = { id: string; episode_id: string; number: number; label: string; status: string; source: string };
type Progress = { script: boolean; drafts: number; assets: number; exports: number; generated: boolean };
const status: Record<string, string> = {
  queued: '排队', submitting: '提交中', running: '处理中', succeeded: '完成', failed: '失败', cancelled: '已取消', needs_review: '待核对',
};
const encode = encodeURIComponent;

export async function studioContext(db: Database, identity: Identity, project: Project) {
  const scope = [identity.workspace_id, project.id];
  const [episodes, progress, tasks, history] = await Promise.all([
    db.query<Episode>('SELECT id, number, title, adopted_board, current_timeline FROM story_episodes WHERE workspace_id = $1 AND project_id = $2 ORDER BY number', scope),
    db.query<Progress>(`SELECT
      (EXISTS (SELECT 1 FROM story_documents WHERE workspace_id = $1 AND project_id = $2 AND kind = 'script' AND current_revision IS NOT NULL)
        OR EXISTS (SELECT 1 FROM story_episodes WHERE workspace_id = $1 AND project_id = $2 AND current_script IS NOT NULL)) AS script,
      (SELECT count(*)::int FROM story_revisions WHERE workspace_id = $1 AND project_id = $2 AND state = 'draft') AS drafts,
      (SELECT count(*)::int FROM story_media_assets WHERE workspace_id = $1 AND project_id = $2) AS assets,
      EXISTS (SELECT 1 FROM story_generation_jobs WHERE workspace_id = $1 AND project_id = $2 AND status = 'succeeded') AS generated,
      (SELECT count(*)::int FROM story_exports WHERE workspace_id = $1 AND project_id = $2 AND status = 'succeeded' AND mode = 'final') AS exports`, scope),
    recentTasks(db, identity.workspace_id, project.id),
    writingHistory(db, identity.workspace_id, project.id),
  ]);
  return { project, episodes: episodes.rows, progress: progress.rows[0], tasks, history };
}

export async function recentTasks(db: Database, workspace: string, project: string) {
  const { rows } = await db.query<Task>(`SELECT t.id, t.episode_id, ep.number, t.label, t.status, t.source FROM (
      SELECT id, episode_id, kind AS label, status, created_at, 'media' AS source FROM story_generation_jobs WHERE workspace_id = $1 AND project_id = $2
      UNION ALL
      SELECT id, episode_id, mode AS label, status, created_at, 'timeline' AS source FROM story_exports WHERE workspace_id = $1 AND project_id = $2
    ) t JOIN story_episodes ep ON ep.workspace_id = $1 AND ep.project_id = $2 AND ep.id = t.episode_id
    ORDER BY CASE WHEN t.status IN ('queued', 'submitting', 'running', 'needs_review') THEN 0 ELSE 1 END, t.created_at DESC, t.id LIMIT 8`, [workspace, project]);
  return rows;
}

type Studio = Awaited<ReturnType<typeof studioContext>>;
const taskLabels: Record<string, string> = { image: '图片生成', video: '视频生成', audio: '音频生成', preview: '预览渲染', final: '成片导出' };
const episodePath = (root: string, id: string) => `${root}/production/episodes/${encode(id)}`;

export async function releaseView(db: Database, response: Response) {
  const studio: Studio = response.locals.studio;
  const identity: Identity = response.locals.identity;
  const root = `/projects/${encode(studio.project.id)}`;
  const { rows } = await db.query<{ id: string; episode_id: string; width: number; height: number; created_at: Date; number: number; title: string }>(`
    SELECT x.id, x.episode_id, x.width, x.height, x.created_at, ep.number, ep.title
    FROM story_exports x JOIN story_episodes ep
      ON (ep.workspace_id, ep.project_id, ep.id) = (x.workspace_id, x.project_id, x.episode_id)
    WHERE x.workspace_id = $1 AND x.project_id = $2 AND x.mode = 'final' AND x.status = 'succeeded'
    ORDER BY ep.number, x.created_at DESC, x.id`, [identity.workspace_id, studio.project.id]);
  const date = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' });
  const entries = rows.map((item) => {
    const timeline = `${episodePath(root, item.episode_id)}/timeline`;
    const file = `${timeline}/exports/${encode(item.id)}`;
    return `<div class="update-item"><div class="update-info"><div class="t">第 ${item.number} 集 · ${e(item.title)}</div>
      <div class="d">${item.width} × ${item.height} · ${date.format(item.created_at)} UTC</div></div>
      <div class="card-actions"><a class="btn btn-ghost btn-sm" href="${timeline}#task-${encode(item.id)}">查看成片</a><a class="btn btn-ghost btn-sm" href="${file}/captions" download="captions.vtt">下载字幕</a><a class="btn btn-primary btn-sm" href="${file}?download=1">下载 MP4</a></div></div>`;
  }).join('');
  return studioFrame(response, '发行与本地化', `${galleryHead('发行与本地化', '一次母版，多语种字幕与配音，输出各渠道规格')}
    <div class="page">${panelTitle('成片母版', `${rows.length} 个导出版本`, `<a class="btn btn-ghost btn-sm" href="${root}/production/episodes">前往分集视频</a>`)}
    ${entries ? `<div class="update-list">${entries}</div>` : `<div class="empty-state"><p>暂无成片母版。</p><a class="btn btn-primary" href="${root}/production/episodes">前往分集视频</a></div>`}</div>`, 'release');
}

export function studioTasks(root: string, tasks: Task[]) {
  return tasks.length ? `<div class="task-list">${tasks.map((task) => {
    const target = task.source === 'media' ? `${root}/media?episode=${encode(task.episode_id)}#task-${encode(task.id)}`
      : `${episodePath(root, task.episode_id)}/timeline#task-${encode(task.id)}`;
    const tone = task.status === 'succeeded' ? 'success' : task.status === 'failed' ? 'danger' : ['queued', 'submitting', 'running', 'needs_review'].includes(task.status) ? 'warn' : 'muted';
    const percent = task.status === 'succeeded' ? 100 : task.status === 'running' ? 64 : task.status === 'queued' ? 12 : 100;
    return `<div class="task-item"><a href="${target}"><div class="row"><span>${taskLabels[task.label] ?? task.label} · 第 ${task.number} 集</span>
      ${badge(status[task.status] ?? task.status, tone)}</div><div class="meta">${task.source === 'media' ? '媒体生成' : '时间线导出'} · ${e(task.id.slice(0, 8))}</div>
      <div class="task-bar"><i style="width:${percent}%"></i></div></a></div>`;
  }).join('')}</div>` : '<p class="muted small">暂无项目任务</p>';
}

export function studioFrame(response: Response, title: string, body: string, stage: Stage, episodeId?: string) {
  const studio: Studio | undefined = response.locals.studio;
  const identity: Identity = response.locals.identity;
  if (!studio) return frame(title, body, identity);
  const root = `/projects/${encode(studio.project.id)}`;
  const episode = studio.episodes.find((item) => item.id === episodeId) ?? studio.episodes[0];
  const episodeList = `${root}/production/episodes`;
  const steps: [Stage, string, string][] = [
    ['overview', '项目概览', root], ['writing', '剧本大纲', `${root}/writing`], ['production', '资产库', `${root}/production`],
    ['episodes', '分集视频', episodeList], ['media', '媒体生成', `${root}/media${episode ? `?episode=${encode(episode.id)}` : ''}`],
    ['timeline', '多轨时间轴', episode ? `${episodePath(root, episode.id)}/timeline` : episodeList], ['release', '发行与本地化', `${root}/release`],
  ];
  const currentStage = stage === 'board' ? 'episodes' : stage;
  const stageNames = ['准备', '资产', '分镜', '生成', '成片'];
  const stageIndex = { overview: 0, writing: 0, production: 1, episodes: 2, board: 2, media: 3, timeline: 4, release: 4 }[stage];
  const stageProgress = [studio.progress.script, studio.progress.assets > 0, studio.episodes.some((item) => item.adopted_board),
    studio.progress.generated, studio.progress.exports > 0];
  const history = studio.history.map((turn) => `<article class="turn"><p><strong>你</strong></p><p>${e(turn.input)}</p><p><strong>写作助理</strong></p><p>${e(turn.output)}</p></article>`).join('');
  const canChat = response.locals.studioModel && ['owner', 'editor'].includes(identity.role);
  const chat = canChat ? `<form id="story-chat" action="/api${root}/writing/chat" class="fields"${stage === 'writing' && episodeId ? ` data-episode="${e(episodeId)}"` : ''}>
      <label>消息<textarea name="message" rows="3" maxlength="8000" required placeholder="从一段创意开始，或调整当前剧本"></textarea></label>
      <div class="actions"><button class="primary">发送</button><button type="button" class="secondary" id="cancel-chat" disabled>取消</button></div>
      <p id="chat-status" role="status"></p></form><script type="module" src="/chat.js"></script>`
    : `<p class="studio-muted small">${response.locals.studioModel ? '当前角色只可查看对话' : '写作模型未配置'}</p>`;
  const episodeLinks = studio.episodes.map((item) => {
    const target = episodePath(root, item.id);
    return `<a class="studio-episode" href="${stage === 'writing' ? `${root}/writing?episode=${encode(item.id)}` : stage === 'timeline' ? `${target}/timeline` : stage === 'media' ? `${root}/media?episode=${encode(item.id)}` : target}"
      ${item.id === episodeId ? ' aria-current="true"' : ''}><span>第 ${item.number} 集</span>${e(item.title)}</a>`;
  }).join('');
  const sidebarItems: [string, string, string][] = [
    ['剧本创作', `${root}/writing`, '▤'], ['故事知识库', root, '◈'], ['漫剧生产', `${root}/production`, '◫'],
    ['一键出集', episodeList, '⑂'], ['媒体中心', `${root}/media`, '▶'], ['时间线工作台', episode ? `${episodePath(root, episode.id)}/timeline` : episodeList, '◷'],
    ['发行中心', `${root}/release`, '✓'],
  ];
  const pending = studio.progress.drafts;
  return frame(title, `<div class="studio-head">
    <a class="back" href="/#projects">← 项目库</a><span class="pname">${e(studio.project.name)}</span>
    <span class="rev num">${e(studio.project.aspect_ratio)}</span><span class="rev num">${studio.episodes.length} 集</span>
    <div class="right">${pending ? badge(`${pending} 项草稿`, 'warn') : ''}
      <a class="btn btn-ghost btn-sm" href="#project-tasks">生成任务</a>
      <span class="credit-pill"><span class="dot-accent"></span><b class="num">${studio.progress.assets}</b> 素材</span></div></div>
    <div class="stage-bar" aria-label="制作进度">${stageNames.map((label, index) => {
      const classes = ['stage', index < stageIndex ? 'done' : '', index === stageIndex ? 'current' : '', stageProgress[index] ? 'done' : ''].filter(Boolean).join(' ');
      return `<div class="${classes}"><span class="node"></span>${label}${index < stageNames.length - 1 ? '<span class="line"></span>' : ''}</div>`;
    }).join('')}</div>
    <div class="studio-body"><aside class="sidebar">
      <div class="side-label">项目内容</div>
      ${sidebarItems.map(([label, href, icon]) => `<a class="side-item" href="${href}"${currentStage === 'overview' && label === '故事知识库' ? ' data-active' : ''}><span class="side-ico" aria-hidden="true">${icon}</span><span>${label}</span></a>`).join('')}
      ${episodeLinks ? `<details class="studio-drawer" open><summary class="side-label">切换剧集</summary><nav class="studio-episodes" aria-label="切换剧集">${episodeLinks}</nav></details>` : ''}
      <div class="side-foot">单一数据源<br/>上游变更只标记，不覆盖下游结果</div>
    </aside>
    <div class="studio-main"><nav class="tabs-wrap studio-steps" aria-label="制作阶段">${steps.map(([key, label, href]) =>
      `<a class="tab" href="${href}"${currentStage === key ? ' data-active aria-current="page"' : ''}>${label}</a>`).join('')}</nav>${body}</div>
    <aside class="studio-right" aria-label="项目侧栏" id="project-tasks">
      <details class="studio-inspector"${stage === 'writing' || stage === 'overview' ? ' open' : ''}><summary>写作助理</summary>
        <div class="studio-chat"><div id="turns">${history || '<p class="studio-muted small">暂无对话</p>'}</div>${chat}</div></details>
      <details class="studio-inspector" open><summary>项目任务</summary><div id="studio-tasks" data-url="/api${root}/studio/tasks">${studioTasks(root, studio.tasks)}</div><p id="studio-task-error" role="status" hidden>任务状态暂不可用</p></details>
      <script type="module" src="/studio.js"></script>
    </aside></div>`, identity, `studio stage-${stage}`);
}

export function preparation(response: Response) {
  const studio: Studio = response.locals.studio;
  const root = `/projects/${encode(studio.project.id)}`;
  const { progress, episodes } = studio;
  const steps = [
    { name: '采用剧本', done: progress.script, info: progress.drafts ? `${progress.drafts} 份待审核稿件` : '故事、分集大纲与剧本', href: `${root}/writing` },
    { name: '建立剧集', done: episodes.length > 0, info: `${episodes.length} 集`, href: `${root}/production` },
    { name: '确认分镜', done: episodes.some((episode) => episode.adopted_board), info: `${episodes.filter((episode) => episode.adopted_board).length} 集已采用`, href: episodes.length ? episodePath(root, episodes[0].id) : `${root}/production` },
    { name: '准备素材', done: progress.assets > 0, info: `${progress.assets} 个素材版本`, href: `${root}/media` },
    { name: '导出成片', done: progress.exports > 0, info: `${progress.exports} 个成片交付版本`, href: episodes.length ? `${episodePath(root, episodes[0].id)}/timeline` : `${root}/production` },
  ];
  return `<section class="studio-preparation">${panelTitle('制作进度', `${steps.filter((step) => step.done).length} / ${steps.length} 项已完成`)}
    <div class="check-list">${steps.map((step) => `<a class="check-row" href="${step.href}"><span class="state ${step.done ? 'ok' : 'miss'}"></span>
      <span>${step.name}</span><span class="desc">${step.info}</span>${badge(step.done ? '已完成' : '待完成', step.done ? 'success' : 'muted')}</a>`).join('')}</div>
    ${noticeBar('每一步保留版本与来源记录；继续制作不会自动拆镜或触发付费生成。')}</section>`;
}
