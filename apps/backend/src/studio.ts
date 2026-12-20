import type { Response } from 'express';
import type { Identity } from './accounts.js';
import type { Database } from './db.js';
import type { Project } from './projects.js';
import { escapeHtml as e, frame } from './views.js';
import { writingHistory } from './writing-agent.js';

type Stage = 'overview' | 'writing' | 'production' | 'episodes' | 'board' | 'media' | 'timeline';
type Episode = { id: string; number: number; title: string; adopted_board: string | null; current_timeline: string | null };
type Task = { id: string; episode_id: string; number: number; label: string; status: string; source: string };
type Progress = { script: boolean; drafts: number; assets: number; exports: number };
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

export function studioTasks(root: string, tasks: Task[]) {
  return tasks.length ? `<ul class="studio-tasks">${tasks.map((task) => {
    const target = task.source === 'media' ? `${root}/media?episode=${encode(task.episode_id)}#task-${encode(task.id)}`
      : `${episodePath(root, task.episode_id)}/timeline#task-${encode(task.id)}`;
    return `<li><a href="${target}"><span>${taskLabels[task.label]} · 第 ${task.number} 集</span>
      <span class="task-status" data-status="${e(task.status)}">${status[task.status] ?? e(task.status)}</span></a></li>`;
  }).join('')}</ul>` : '<p class="studio-muted">暂无项目任务</p>';
}

export function studioFrame(response: Response, title: string, body: string, stage: Stage, episodeId?: string) {
  const studio: Studio | undefined = response.locals.studio;
  const identity: Identity = response.locals.identity;
  if (!studio) return frame(title, body, identity);
  const root = `/projects/${encode(studio.project.id)}`;
  const steps: [Stage, string, string][] = [
    ['writing', '剧本大纲', `${root}/writing`], ['production', '资产库', `${root}/production`], ['episodes', '分集视频', `${root}/production/episodes`],
  ];
  const currentStage = stage === 'media' ? 'production' : stage === 'timeline' || stage === 'board' ? 'episodes' : stage;
  const history = studio.history.map((turn) => `<article class="turn"><p><strong>你</strong></p><p>${e(turn.input)}</p><p><strong>写作助理</strong></p><p>${e(turn.output)}</p></article>`).join('');
  const canChat = response.locals.studioModel && ['owner', 'editor'].includes(identity.role);
  const chat = canChat ? `<form id="story-chat" action="/api${root}/writing/chat" class="fields"${stage === 'writing' && episodeId ? ` data-episode="${e(episodeId)}"` : ''}>
      <label>消息<textarea name="message" rows="3" maxlength="8000" required placeholder="从一段创意开始，或调整当前剧本"></textarea></label>
      <div class="actions"><button class="primary">发送</button><button type="button" class="secondary" id="cancel-chat" disabled>取消</button></div>
      <p id="chat-status" role="status"></p></form><script type="module" src="/chat.js"></script>`
    : `<p class="studio-muted">${response.locals.studioModel ? '当前角色只可查看对话' : '写作模型未配置'}</p>`;
  const episodeLinks = studio.episodes.map((item) => {
    const target = episodePath(root, item.id);
    return `<a class="studio-episode" href="${stage === 'writing' ? `${root}/writing?episode=${encode(item.id)}` : stage === 'timeline' ? `${target}/timeline` : stage === 'media' ? `${root}/media?episode=${encode(item.id)}` : target}"
      ${item.id === episodeId ? 'aria-current="true"' : ''}><span>第 ${item.number} 集</span>${e(item.title)}</a>`;
  }).join('');
  return frame(title, `<div class="studio-layout">
    <header class="studio-bar"><a class="studio-project" href="${root}">${e(studio.project.name)}</a><nav class="studio-steps" aria-label="制作阶段">${steps.map(([key, label, href], index) =>
    `<a href="${href}"${currentStage === key ? ' aria-current="page"' : ''}><span aria-hidden="true">${index + 1}</span>${label}</a>`).join('')}</nav></header>
    ${episodeLinks && stage !== 'production' && stage !== 'episodes' ? `<aside class="studio-left"><details class="studio-drawer" open><summary>切换剧集</summary><nav class="studio-episodes" aria-label="切换剧集"><p>剧集</p>${episodeLinks}</nav></details></aside>` : ''}
    <div class="studio-content">${body}</div>
    <aside class="studio-right" aria-label="项目侧栏">
      <details class="studio-inspector"${stage === 'writing' || stage === 'overview' ? ' open' : ''}><summary>写作助理</summary><div class="studio-chat"><div id="turns">${history || '<p class="studio-muted">暂无对话</p>'}</div>${chat}</div></details>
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
  return `<section class="studio-preparation"><header class="heading"><h2>制作进度</h2><span>${steps.filter((step) => step.done).length} / ${steps.length}</span></header>
    <ul>${steps.map((step) => `<li><a href="${step.href}"><span><strong>${step.name}</strong><small>${step.info}</small></span><span class="task-status" data-status="${step.done ? 'succeeded' : 'queued'}">${step.done ? '已完成' : '待完成'}</span></a></li>`).join('')}</ul></section>`;
}
