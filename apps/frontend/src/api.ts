/** 漫剧工坊 · 真实 API 适配层
 * 服务端同源打开时默认 LIVE（共享 story_session，走 /api/projects/:id/workflow/）；
 * `?api=0` 或 file: 协议切回离线 mock。写操作由服务端判定 409 / 402 与幂等。
 */
import { M, S } from './store.js';
import { locale, requestError, t } from './i18n.js';
import type { ApiResult, Project } from './types.js';

export interface ApiLogEntry {
  method: string;
  path: string;
  status: number;
  ok: boolean;
  at: string;
}

export interface QuoteInput {
  count: number;
  kind?: string;
  scope?: string;
  /** 模型 profile id（报价弹窗中选择）；空 = 项目设置/注册表默认 */
  model?: string;
}

export interface QuoteBody {
  episode: string;
  board: string;
  kinds: string[];
  shots: number[];
  model: string;
  unitCredits: number;
}

export interface QuoteResult extends ApiResult {
  body?: QuoteBody;
  preview?: any;
  batch?: any;
}

export class ApiClient {
  enabled: boolean;
  connected = false;
  userEmail = '';
  connecting = false;
  private connectPromise?: Promise<boolean>;
  error = '';
  projectId: string;
  episode: string;
  board: string;
  projects: Project[] = [];
  snapshot: Record<string, any> = {};
  /** 模型注册表：可选模型（按模态）与各模态默认模型；一次生成只请求一个模型 */
  mediaModels: { profiles: Array<{ id: string; key: string; display_name: string; description: string | null; modality: string; status: string; is_default: boolean; provider_model_id: string; version: number }>; canManage: boolean; defaults: { image: string | null; video: string | null; audio: string | null } } | null = null;
  log: ApiLogEntry[] = [];
  bookId: string;
  /** F07-05/06/13/16：当前画布运行历史与 Agent 提案 */
  canvasRuns: any[] = [];
  canvasProposals: any[] = [];

  constructor() {
    const params = new URLSearchParams(location.search);
    const force = params.get('api');
    this.enabled = force !== '0' && location.protocol !== 'file:';
    if (force === '1' && params.has('project')) localStorage.setItem('manju-project', params.get('project') ?? '');
    this.projectId = params.get('project') || (this.enabled ? localStorage.getItem('manju-project') || '' : '');
    this.episode = params.get('episode') || '';
    this.board = params.get('board') || '';
    this.bookId = params.get('book') || '';
  }

  endpoint(path: string): string { return `/api/projects/${encodeURIComponent(this.projectId)}/workflow/${path}`; }
  projectPath(path: string): string { return `/api/projects/${encodeURIComponent(this.projectId)}${path}`; }

  context(): { episode: string; board: string; timeline: string } {
    const c = this.snapshot.context || {};
    return {
      episode: this.episode || c.episode || '',
      board: this.board || c.board || '',
      timeline: c.timeline || '',
    };
  }

  hasContext(): boolean { const c = this.context(); return Boolean(c.episode && c.board); }

  async call(method: string, path: string, body?: unknown): Promise<ApiResult> {
    let status = 0;
    let data: any = null;
    try {
      const response = await fetch(path, {
        method,
        credentials: 'same-origin',
        headers: body instanceof File ? { 'Content-Type': body.type || 'application/octet-stream' }
          : body === undefined ? {} : { 'Content-Type': 'application/json' },
        body: body instanceof File ? body : body === undefined ? undefined : JSON.stringify(body),
      });
      status = response.status;
      try { data = await response.json(); } catch { data = null; }
    } catch (error) {
      status = 0;
      data = { error: error instanceof Error ? error.message : '网络错误' };
    }
    this.log.unshift({ method, path, status, ok: status >= 200 && status < 300, at: new Date().toLocaleTimeString(locale) });
    if (this.log.length > 24) this.log.length = 24;
    return { ok: status >= 200 && status < 300, status, data };
  }

  message(result: ApiResult, fallback = '操作失败'): string {
    const d = result.data || {};
    if (result.status === 401) return t('未登录或会话已失效，请先访问 /login');
    if (result.status === 402) return requestError(d.error || '余额不足，未创建任务、未扣费', 402);
    if (result.status === 409 && Array.isArray(d.blockers) && d.blockers.length) {
      return locale === 'en' ? t('交付检查未通过') : `交付检查阻止：${d.blockers.join('；')}`;
    }
    if (result.status === 409 && Array.isArray(d.changes) && d.changes.length) {
      return locale === 'en' ? t('基线冲突，请刷新重试') : `基线冲突：${d.changes.join('；')}`;
    }
    if (result.status === 0) return locale === 'en' ? requestError(d.error || '网络错误', 0) : `无法连接同源后端：${d.error || '网络错误'}`;
    return d.error ? requestError(d.error, result.status) : `${requestError(fallback, result.status)} (HTTP ${result.status})`;
  }

  /** 只读端点汇总；任一失败只影响对应面板，不阻断其他数据 */
  async refresh(): Promise<void> {
    if (!this.enabled || !this.projectId) return;
    const root = (p: string): string => this.endpoint(p);
    const project = this.projectId;
    const episode = this.episode;
    const context = await this.call('GET', root(`context${episode ? `?episode=${encodeURIComponent(episode)}` : ''}`));
    if (project !== this.projectId || episode !== this.episode) return;
    this.snapshot.context = context.ok ? context.data : null;
    this.snapshot.contextError = context.ok ? '' : this.message(context);
    const c = this.context();
    const specs: Array<[string, string, string]> = [
      ['files', 'GET', this.projectPath('/files')],
      ['readiness', 'GET', root('readiness')],
      ['continue', 'GET', root('continue')],
      ['impacts', 'GET', root('impacts')],
      ['batches', 'GET', root('quotes/batches')],
      ['exports', 'GET', root('exports')],
      ['bible', 'GET', root('bible')],
      ['prompts', 'GET', root('prompts')],
      ['voices', 'GET', root('voices')],
      ['templates', 'GET', root('templates')],
      ['reviews', 'GET', root('reviews')],
      ['locks', 'GET', root('locks')],
      ['agent', 'GET', root('agent')],
      ['mcp', 'GET', root('mcp')],
      ['canvases', 'GET', root('canvases')],
      ['delivery', 'GET', root(`delivery?episode=${encodeURIComponent(c.episode)}`)],
      ['conflict', 'GET', root(`conflict?episode=${encodeURIComponent(c.episode)}&board=${encodeURIComponent(c.board)}`)],
      ['history', 'GET', root('history')],
      /* 书库原文、媒体中心、制作实体、剧集分镜与时间线的既有只读接口 */
      ['books', 'GET', '/api/books'],
      ['media', 'GET', this.projectPath('/media')],
      ['production', 'GET', this.projectPath('/production')],
      ['tasks', 'GET', this.projectPath('/studio/tasks')],
      ['revisions', 'GET', root('history')],
      ['catalog', 'GET', `/api/catalog${this.projectId ? `?project=${encodeURIComponent(this.projectId)}` : ''}`],
      ['team', 'GET', '/api/team'],
      ['activity', 'GET', '/api/workspace/activity'],
      ...(this.bookId ? [['bookDetail', 'GET', `/api/books/${encodeURIComponent(this.bookId)}`]] as Array<[string, string, string]> : []),
      ...(c.episode ? [
        ['episodeBoards', 'GET', this.projectPath(`/production/episodes/${encodeURIComponent(c.episode)}`)],
        ['timeline', 'GET', this.projectPath(`/production/episodes/${encodeURIComponent(c.episode)}/timeline`)],
      ] as Array<[string, string, string]> : []),
    ];
    const results = await Promise.all(specs.map(async ([key, method, path]): Promise<[string, ApiResult]> => [key, await this.call(method, path)]));
    if (project !== this.projectId || episode !== this.episode) return;
    for (const key of ['episodeBoards', 'timeline']) this.snapshot[key] = null;
    for (const [key, result] of results) this.snapshot[key] = result.ok ? result.data : null;
    this.snapshot.filesError = results.find(([key]) => key === 'files')?.[1].ok ? '' : '项目文件读取失败';
    this.apply();
  }

  async connect(): Promise<boolean> {
    if (!this.enabled) return false;
    if (this.connecting) return this.connectPromise ?? this.connected;
    this.connecting = true;
    this.error = '';
    const work = (async () => {
      if (location.protocol === 'file:') {
        this.error = '真实 API 需从服务端同源打开 /';
        return false;
      }
      const health = await this.call('GET', '/health');
      if (!health.ok) { this.error = `后端不可用（HTTP ${health.status}）`; return false; }
      const list = await this.call('GET', '/api/projects');
      if (list.status === 401) { this.error = '未登录：请先访问 /login'; return false; }
      if (!list.ok) { this.error = this.message(list, '项目列表读取失败'); return false; }
      this.projects = (list.data && list.data.items) || [];
      const models = await this.call('GET', '/api/media/models');
      this.mediaModels = models.ok ? models.data : null;
      if (this.projectId && !this.projects.some((p: any) => String(p.id) === this.projectId)) this.projectId = '';
      if (!this.projectId) this.projectId = (this.projects[0] && this.projects[0].id) || '';
      if (!this.projectId) { this.connected = true; this.apply(); return true; }
      localStorage.setItem('manju-project', this.projectId);
      await this.refresh();
      if (!this.bookId && this.snapshot.books && this.snapshot.books.items && this.snapshot.books.items.length) {
        await this.openBook(this.snapshot.books.items[0].id as string);
      }
      if (!this.snapshot.readiness) this.error = '制作准备度读取失败，请检查项目是否存在';
      this.connected = !this.error;
      this.apply();
      return this.connected;
    })();
    this.connectPromise = work;
    try { return await work; } finally { this.connecting = false; this.connectPromise = undefined; }
  }

  async ensureConnected(): Promise<boolean> {
    return this.connectPromise ?? this.connect();
  }

  /** 新建项目（带剧本时走导入接口）并切换到新项目快照 */
  async createProject(input: { name: string; script?: string; style?: string; aspectRatio?: string; plannedEpisodes?: number }): Promise<ApiResult> {
    const settings = { name: input.name, style: input.style, ratio: input.aspectRatio, episodes: input.plannedEpisodes };
    const result = input.script
      ? await this.call('POST', '/api/projects/import-script', { ...settings, body: input.script })
      : await this.call('POST', '/api/projects', settings);
    if (result.ok && result.data && result.data.id) {
      this.projectId = String(result.data.id);
      this.episode = '';
      this.board = '';
      localStorage.setItem('manju-project', this.projectId);
      /* 同步地址栏 ?project=，刷新后仍停留在刚创建的项目 */
      try {
        const url = new URL(location.href);
        url.searchParams.set('project', this.projectId);
        history.replaceState(null, '', url.pathname + url.search + url.hash);
      } catch { /* 非浏览器环境忽略 */ }
      await this.connect();
    }
    return result;
  }

  /** 把服务端快照映射到视图既有字段，视图保持同步渲染 */
  apply(): void {
    const MOCK = M();
    const STATE = S();
    const s = this.snapshot;
    if (this.enabled) {
      MOCK.projects = [];
      MOCK.episodes = [];
      MOCK.entities = [];
      MOCK.scriptScenes = [];
      MOCK.shots = [];
      MOCK.exports = [];
      MOCK.skills = [];
      MOCK.skillCategories = ['All'];
      MOCK.showWorks = [];
      MOCK.team = [];
      MOCK.revisions = [];
      MOCK.templates = [];
    }
    const r = s.readiness;
    if (r) MOCK.credits = r.credits;
    /* 真实生成/导出任务：不再用 readiness.tasks 数量伪造任务条目 */
    if (s.tasks && Array.isArray(s.tasks.tasks)) {
      MOCK.tasks = s.tasks.tasks.map((t: any) => ({
        id: t.id, label: t.label, episode: Number(t.number) || 1, shot: 0,
        status: t.status, percent: t.status === 'succeeded' ? 100 : t.status === 'failed' ? 0 : 60,
        time: t.source === 'timeline' ? '导出任务' : '生成任务', model: t.model || (t.source === 'timeline' ? '成片导出' : '默认模型'),
      }));
    }
    /* 业务示例目录：技能、分类与社区作品均来自 /api/catalog 的数据库记录 */
    const cat = s.catalog;
    if (cat) {
      MOCK.skillCategories = ['All', ...(cat.skillCategories || [])];
      MOCK.skills = (cat.skills || []).map((x: any) => ({
        id: x.id, name: x.name, category: x.category, desc: x.description || '',
        tag: x.tag, featured: Boolean(x.featured), favorite: Boolean(x.favorite),
      }));
      MOCK.showWorks = (cat.showWorks || []).map((x: any) => ({
        id: x.id, tab: x.tab, title: x.title, seed: x.seed, h: Number(x.height ?? x.h) || 150,
        span: Number(x.span) || 1, synopsis: x.synopsis || '', status: x.status || 'published',
        created_at: x.created_at,
      }));
    }
    /* 模板库：来自项目真实的 story_templates 记录 */
    if (Array.isArray(s.templates && s.templates.items) && s.templates.items.length) {
      const tagLabel: Record<string, string> = { style: '风格模板', character: '资产模板', structure: '叙事模板', prompt: '提示词模板' };
      MOCK.templates = s.templates.items.map((x: any) => ({
        id: x.id, name: x.name,
        desc: (x.content_json && (x.content_json.description || x.content_json.text)) || '',
        uses: Number(x.remix_count) || 0, tag: (x.content_json && x.content_json.tag) || tagLabel[x.kind] || '项目模板',
      }));
    }
    /* 团队成员与最近活动：来自 /api/team 与 /api/workspace/activity */
    if (s.team) {
      const roleLabel: Record<string, string> = { owner: '所有者', editor: '编辑', reviewer: '审核员', viewer: '查看者' };
      const rows: any[] = [];
      const members = Array.isArray(s.team.members) ? s.team.members : [];
      for (const m of members) rows.push({
        name: String(m.email || '').split('@')[0] || m.email,
        email: m.email, role: roleLabel[m.role] || m.role, status: m.active ? '在线' : '离线',
      });
      if (s.team.role && !rows.length) rows.push({
        name: '当前成员', email: s.team.workspace || '', role: roleLabel[s.team.role] || s.team.role, status: '在线',
      });
      MOCK.team = rows;
    }
    /* 历史修订：来自 /workflow/history，只读回读真实脚本修订 */
    if (s.revisions) {
      const script = s.revisions.script;
      MOCK.revisions = script ? [{
        id: script.id, label: script.state === 'current' ? '当前稿件' : '历史修订',
        state: script.state, time: script.created_at ? String(script.created_at).slice(0, 19).replace('T', ' ') : '',
        text: script.body || '',
      }] : [];
    }
    /* 项目、剧集、实体与镜头：把真实项目数据映射到视图字段，避免 LIVE 下仍显示 mock 故事 */
    if (this.projects.length) {
      const statusLabel: Record<string, string> = { draft: '草稿', preparing: '筹备中', in_production: '制作中', completed: '已成片', archived: '已归档' };
      const kindLabel: Record<string, string> = { original: '自由创作', script_import: '剧情漫剧', book_adaptation: '书籍改编' };
      MOCK.projects = this.projects.map((p: any) => ({
        id: p.id, name: p.name, kind: kindLabel[p.source_kind] || '剧情漫剧',
        status: statusLabel[p.status] || String(p.status || ''), episodes: Number(p.planned_episodes) || 1,
        ratio: p.aspect_ratio || '9:16', style: p.visual_style || '', updated: p.updated_at ? String(p.updated_at).slice(0, 16).replace('T', ' ') : '',
        progress: p.status === 'completed' ? 100 : p.status === 'draft' ? 12 : 68, featured: Boolean(p.featured), seed: 'xianxia-main',
      }));
      const current = MOCK.projects.find((p) => p.id === this.projectId) || MOCK.projects[0];
      const base = MOCK.activeProject;
      const facts = Array.isArray(s.bible && s.bible.items) ? s.bible.items : [];
      const tone = facts.find((f: any) => f.category === 'tone') || facts[0];
      const epTitles = Array.isArray(s.production && s.production.episodes)
        ? s.production.episodes.map((e: any) => e.title).filter(Boolean).join('；') : '';
      Object.assign(base, current, {
        id: current.id, name: current.name,
        storyType: current.kind, audience: tone ? `Story Bible · ${tone.category}` : '由 Story Bible 维护',
        synopsis: tone ? tone.statement : '项目简介由剧本与 Story Bible 维护。',
        outline: epTitles ? `已登记剧集：${epTitles}` : '分集大纲由剧集与剧本修订维护。',
        scriptCompleted: Boolean(s.context && s.context.scriptRevision),
        needsUpdate: Array.isArray(s.impacts && s.impacts.items) && s.impacts.items.some((x: any) => x.state === 'needs_update' || x.state === 'open'),
        scriptRevision: s.context?.scriptRevision || '',
        configBaseline: s.context?.configBaseline || '',
      });
    }
    if (s.production && Array.isArray(s.production.episodes) && s.production.episodes.length) {
      MOCK.episodes = s.production.episodes.map((ep: any, i: number) => ({
        id: ep.id, number: Number(ep.number) || i + 1, title: ep.title,
        characters: 0, scenes: 1, status: ep.adopted_board ? 'Completed' : '草稿',
        shots: 0, adopted: Boolean(ep.adopted_board), synopsis: ep.current_script ? '已关联剧本修订' : '待采用剧本',
      }));
    }
    if (s.production && Array.isArray(s.production.entities) && s.production.entities.length) {
      MOCK.entities = s.production.entities.map((en: any) => ({
        id: en.id, kind: en.kind, name: en.name, desc: en.description || '',
        variants: 1, adopted: 1, variantsList: ['服务端实体'], affectedShots: 0, usedBy: '当前项目',
      }));
    }
    if (s.episodeBoards && Array.isArray(s.episodeBoards.boards) && s.episodeBoards.boards.length) {
      const adopted: any[] = (s.episodeBoards.media && s.episodeBoards.media.adopted) || [];
      const candidates: any[] = (s.episodeBoards.media && s.episodeBoards.media.candidates) || [];
      const adoptedId = s.episodeBoards.episode && s.episodeBoards.episode.adopted_board;
      const board = s.episodeBoards.boards.find((b: any) => b.id === adoptedId) || s.episodeBoards.boards[0];
      const scenes: any[] = Array.isArray(board.scenes) ? board.scenes : [];
      MOCK.scriptScenes = scenes.map((sc: any, i: number) => ({
        code: '[1-' + (i + 1) + ']', title: sc.title || '', characters: '', text: sc.source || '',
      }));
      const flat: Array<{ scene: any; shot: any }> = [];
      for (const sc of scenes) for (const shot of (Array.isArray(sc.shots) ? sc.shots : [])) flat.push({ scene: sc, shot });
      if (flat.length) {
        MOCK.shots = flat.map(({ scene, shot }, idx) => {
          const takes: Record<'image' | 'video' | 'audio', Array<{ id: string; name: string; model: string; params: string; adopted: boolean }>> = { image: [], video: [], audio: [] };
          const addTake = (kind: string, assetId: string, version: number, name: string, isAdopted: boolean) => {
            if (kind !== 'image' && kind !== 'video' && kind !== 'audio') return;
            takes[kind].push({ id: assetId + ':' + version, name, model: '服务端素材', params: 'v' + version, adopted: isAdopted });
          };
          for (const a of adopted) if (Number(a.shot_index) === idx) addTake(a.kind, a.asset_id, Number(a.asset_version) || 1, a.kind + ' · 已采用', true);
          for (const c of candidates) if (Number(c.shot_index) === idx && !adopted.some((a) =>
            a.shot_index === c.shot_index && a.kind === c.kind && a.asset_id === c.asset_id && a.asset_version === c.asset_version)) {
            addTake(c.kind, c.asset_id, Number(c.asset_version) || 1, c.name || (c.kind + ' · 候选'), false);
          }
          return {
            index: idx, title: '镜头 ' + String(idx + 1).padStart(2, '0'),
            seconds: Number(shot.seconds) || 5, framing: scene.title || '分镜',
            description: shot.description || '', prompt: shot.description || '',
            entities: [], takes,
            board: board.id || '',
          };
        });
      }
    }
    if (s.exports && Array.isArray(s.exports.items)) {
      MOCK.exports = s.exports.items.map((x: any) => ({
        id: x.export_id, episode: Number(x.number) || 1, epId: x.episode_id || '', title: `${x.status} · ${x.mode}`,
        width: x.mode === 'final' ? 720 : 360, height: x.mode === 'final' ? 1280 : 640,
        time: x.created_at ? String(x.created_at).slice(0, 19).replace('T', ' ') : '来自 /api',
        version: x.script_revision || x.config_baseline || '固定输入版本',
      }));
    }
    if (s.batches && Array.isArray(s.batches.items)) {
      STATE.quoteBatches = {};
      s.batches.items.forEach((b: any, i: number) => { (STATE.quoteBatches as Record<string, string>)[`live|${i}|${b.credits}`] = b.id; });
    }
    /* 书库原文/章节：服务端书籍与选中版本的已确认章节，保留既有视图字段形状 */
    if (s.books && Array.isArray(s.books.items)) {
      MOCK.books = s.books.items.map((b: any) => ({
        id: b.id, title: b.title, author: '工作区书库',
        chapters: b.id === this.bookId && s.bookDetail ? (s.bookDetail.chapters || []).length : 0,
        words: b.current_book_version_id ? '原文版本已冻结' : '待导入原文',
        progress: b.id === this.bookId ? '当前查看' : '打开书稿',
        locked: Boolean(b.current_book_version_id),
      }));
    }
    if (s.bookDetail && Array.isArray(s.bookDetail.chapters)) {
      MOCK.chapters = s.bookDetail.chapters.map((c: any, i: number) => ({
        number: c.chapter_number || i + 1, title: c.title,
        words: Array.from(c.content_text || '').length,
        status: c.revision_id ? '已采用' : '待审核',
        evidence: Array.isArray(c.source_section_ids) ? c.source_section_ids.length : 0,
        content: c.content_text || '',
      }));
    }
    STATE.live = {
      connected: this.connected,
      projectId: this.projectId,
      readiness: r || null,
      checks: (r && r.checks) || [],
      impacts: (s.impacts && s.impacts.items) || [],
      impactOpen: (s.impacts && s.impacts.open) || 0,
      delivery: s.delivery || null,
      batches: (s.batches && s.batches.items) || [],
      exports: (s.exports && s.exports.items) || [],
      bible: (s.bible && s.bible.items) || [],
      prompts: (s.prompts && s.prompts.items) || [],
      voices: (s.voices && s.voices.items) || [],
      templates: (s.templates && s.templates.items) || [],
      reviews: (s.reviews && s.reviews.items) || [],
      locks: (s.locks && s.locks.items) || [],
      agent: (s.agent && s.agent.items) || [],
      mcp: (s.mcp && s.mcp.items) || [],
      canvases: (s.canvases && s.canvases.items) || [],
      conflict: s.conflict || null,
      context: s.context || null,
      next: s.continue || null,
      books: (s.books && s.books.items) || [],
      book: (s.bookDetail && s.bookDetail.book) || null,
      bookVersions: (s.bookDetail && s.bookDetail.versions) || [],
      bookVersion: (s.bookDetail && s.bookDetail.version) || '',
      bookReport: (s.bookDetail && s.bookDetail.report) || null,
      bookChapters: (s.bookDetail && s.bookDetail.chapters) || [],
      media: s.media || null,
      production: s.production || null,
      episodeBoards: s.episodeBoards || null,
      timeline: s.timeline || null,
      tasks: (s.tasks && s.tasks.tasks) || [],
      revisions: s.revisions || null,
      catalog: s.catalog || null,
      team: s.team || null,
      activity: (s.activity && s.activity.items) || [],
    };
  }

  /* ============ 写操作：全部交由服务端判定冲突、余额与幂等 ============ */

  async openBook(id: string): Promise<ApiResult> {
    const bookId = String(id || '');
    if (!bookId) return { ok: false, status: 0, data: { error: '缺少书籍 ID' } };
    this.bookId = bookId;
    const result = await this.call('GET', `/api/books/${encodeURIComponent(bookId)}`);
    this.snapshot.bookDetail = result.ok ? result.data : null;
    this.apply();
    return result;
  }

  async previewQuote(input: QuoteInput): Promise<QuoteResult> {
    const c = this.context();
    if (!this.hasContext()) return { ok: false, status: 0, data: { error: '缺少分镜上下文，请先在项目里采用一个分镜' } };
    const kinds = [input.kind === 'video' ? 'video' : input.kind === 'audio' ? 'audio' : 'image'];
    let n = Math.max(1, Math.min(Number(input.count) || 1, 12));
    while (n >= 1) {
      const body: QuoteBody = {
        episode: c.episode, board: c.board, kinds,
        shots: Array.from({ length: n }, (_, i) => i),
        /* 空 = 服务端按「用户选择 → 项目覆盖 → 注册表默认」解析；不得伪造模型名 */
        model: input.model || '', unitCredits: 16,
      };
      const result = await this.call('POST', this.endpoint('quotes/preview'), body);
      if (result.ok) return { ...result, body, preview: result.data };
      if (result.status !== 400 || !/镜头范围/.test((result.data && result.data.error) || '')) return result;
      n = Math.floor(n / 2);
    }
    return { ok: false, status: 400, data: { error: '当前分镜没有可生成的镜头' } };
  }

  async confirmQuote(input: QuoteInput): Promise<QuoteResult> {
    const preview = await this.previewQuote(input);
    if (!preview.ok || !preview.body) return preview;
    const quote = await this.call('POST', this.endpoint('quotes'), preview.body);
    if (!quote.ok) return quote;
    const key = ['prototype', preview.body.board, preview.body.shots.join(','), preview.body.kinds.join(',')].join('|');
    const confirm = await this.call('POST', this.endpoint(`quotes/${encodeURIComponent(quote.data.id)}/confirm`), { idempotencyKey: key });
    return { ...confirm, preview: preview.preview, batch: confirm.data && confirm.data.batch };
  }

  async conflictMerge(): Promise<ApiResult> {
    const c = this.context();
    return this.call('POST', this.endpoint('conflict/merge'), { episode: c.episode, board: c.board });
  }

  async conflictDraft(): Promise<ApiResult> {
    const c = this.context();
    return this.call('POST', this.endpoint('conflict/draft'), { episode: c.episode, board: c.board });
  }

  async decideImpact(id: string, decision: string): Promise<ApiResult> {
    return this.call('POST', this.endpoint(`impacts/${encodeURIComponent(id)}/decision`), { decision });
  }

  async submitExport(): Promise<ApiResult> {
    const c = this.context();
    if (!c.episode) return { ok: false, status: 0, data: { error: '缺少剧集上下文' } };
    const delivery = await this.call('GET', this.endpoint(`delivery?episode=${encodeURIComponent(c.episode)}`));
    if (!delivery.ok) return delivery;
    if (delivery.data && delivery.data.blockers && delivery.data.blockers.length) {
      return { ok: false, status: 409, data: { error: '交付检查未通过', blockers: delivery.data.blockers } };
    }
    return this.call('POST', this.endpoint('delivery/export'), { episode: c.episode, timeline: c.timeline || undefined, mode: 'final' });
  }

  async adoptTake(shot: number, kind: string, asset: string, version: number): Promise<ApiResult> {
    const { episode, board } = this.context();
    return this.call('POST', this.endpoint('takes'), { episode, board, shot, kind, asset, version });
  }

  async uploadFile(file: File): Promise<ApiResult> {
    return this.call('POST', this.projectPath(`/files?name=${encodeURIComponent(file.name)}`), file);
  }

  async syncTimeline(): Promise<ApiResult> {
    const { episode, board, timeline } = this.context();
    return this.call('POST', this.projectPath(`/production/episodes/${encodeURIComponent(episode)}/timeline/from-shots`),
      { board, expected: timeline, audioMode: 'preserve' });
  }

  async deleteFile(id: string): Promise<ApiResult> {
    return this.call('POST', this.projectPath(`/files/${encodeURIComponent(id)}/delete`));
  }

  async savePrompt(body: unknown): Promise<ApiResult> { return this.call('POST', this.endpoint('prompts'), body); }
  async bindVoice(entity: string, voice: string): Promise<ApiResult> { return this.call('POST', this.endpoint('voices'), { entity, voice }); }
  async localVoiceSync(entity: string, decision: string): Promise<ApiResult> {
    return this.call('POST', this.endpoint(`voices/${encodeURIComponent(entity)}/sync`), { decision });
  }
  async toggleLock(entity: string, locked: boolean, style?: string): Promise<ApiResult> {
    return this.call('POST', this.endpoint('locks'), { entity, locked, style });
  }
  async remixTemplate(id: string): Promise<ApiResult> { return this.call('POST', this.endpoint(`templates/${encodeURIComponent(id)}/remix`), {}); }
  async decideReview(id: string, decision: string): Promise<ApiResult> {
    return this.call('POST', this.endpoint(`reviews/${encodeURIComponent(id)}/decision`), { decision });
  }
  async submitSkill(name: string): Promise<ApiResult> { return this.call('POST', this.endpoint('reviews'), { name }); }
  async createAgentPlan(goal: string, steps: string[]): Promise<ApiResult> { return this.call('POST', this.endpoint('agent'), { goal, steps }); }
  async approvePlan(id: string, decision: string): Promise<ApiResult> {
    return this.call('POST', this.endpoint(`agent/${encodeURIComponent(id)}/approval`), { decision });
  }
  async callMcp(tool: string, method: string): Promise<ApiResult> { return this.call('POST', this.endpoint('mcp/call'), { tool, method }); }

  /* ============ 业务示例目录（数据库记录）：技能收藏与作品投稿 ============ */
  async refreshCatalog(): Promise<ApiResult> {
    const result = await this.call('GET', `/api/catalog${this.projectId ? `?project=${encodeURIComponent(this.projectId)}` : ''}`);
    if (result.ok) { this.snapshot.catalog = result.data; this.apply(); }
    return result;
  }

  async toggleSkillFavorite(id: string): Promise<ApiResult> {
    const result = await this.call('POST', `/api/catalog/skills/${encodeURIComponent(id)}/favorite`, {});
    if (result.ok) await this.refreshCatalog();
    return result;
  }

  async decideCatalogSkill(id: string, decision: 'approved' | 'rejected'): Promise<ApiResult> {
    return this.call('POST', `/api/catalog/skill-reviews/${encodeURIComponent(id)}/decision`, { decision });
  }

  async submitShowcase(input: { workTitle: string; episode?: string; synopsis?: string; scriptDescription?: string; publish?: boolean; projectId?: string; episodeId?: string; exportId?: string }): Promise<ApiResult> {
    const result = await this.call('POST', '/api/catalog/submissions', input);
    if (result.ok) await this.refreshCatalog();
    return result;
  }
  /* 积分商品与订阅：真实订单 + 流水入账（模拟支付通道，余额严格对账） */
  async purchaseCredits(packageId: string): Promise<ApiResult> {
    const result = await this.call('POST', '/api/catalog/credits/purchase', { packageId });
    if (result.ok) { await this.refreshCatalog(); this.apply(); }
    return result;
  }
  async subscribePlan(packageId: string): Promise<ApiResult> {
    const result = await this.call('POST', '/api/catalog/subscriptions', { packageId });
    if (result.ok) { await this.refreshCatalog(); this.apply(); }
    return result;
  }
  async submitCatalogSkill(input: { name: string; category: string; description?: string; tag?: string }): Promise<ApiResult> {
    const result = await this.call('POST', '/api/catalog/skills', input);
    if (result.ok) await this.refreshCatalog();
    return result;
  }
  async changeEmail(currentPassword: string, email: string): Promise<ApiResult> {
    return this.call('POST', '/api/account/email', { currentPassword, email });
  }
  /* 制作链路写操作：剧集 / 实体 / 镜头结构与场次草稿 */
  async createEpisode(title: string): Promise<ApiResult> {
    const result = await this.call('POST', this.projectPath('/production/episodes'), { title });
    if (result.ok) await this.refresh();
    return result;
  }
  async addEntity(kind: string, name: string, description: string): Promise<ApiResult> {
    const result = await this.call('POST', this.projectPath('/production/entities'), { kind, name, description });
    if (result.ok) await this.refresh();
    return result;
  }
  async shotStructure(episode: string, parent: string, action: 'add' | 'up' | 'down' | 'remove', shot?: number): Promise<ApiResult> {
    const result = await this.call('POST', this.projectPath(`/production/episodes/${encodeURIComponent(episode)}/shot-structure`),
      { action, parent, ...(shot === undefined ? {} : { shot }) });
    if (result.ok) await this.refresh();
    return result;
  }
  async saveSceneDraft(episode: string, kind: string, body: string): Promise<ApiResult> {
    const result = await this.call('POST', this.projectPath('/writing/drafts'), { kind, body, episode });
    if (result.ok) await this.refresh();
    return result;
  }
  /* 媒体任务操作与团队邀请 */
  async mediaJobAction(job: string, intent: 'retry' | 'cancel' | 'reconcile'): Promise<ApiResult> {
    return this.call('POST', this.projectPath(`/media/jobs/${encodeURIComponent(job)}`), { intent });
  }
  async teamInvite(email: string, role: string): Promise<ApiResult> {
    const result = await this.call('POST', '/api/team/members', { email, role, active: 'true' });
    if (result.ok) await this.refreshTeam();
    return result;
  }
  async refreshTeam(): Promise<ApiResult> {
    const result = await this.call('GET', '/api/team');
    if (result.ok) {
      const data = result.data || {};
      const rows = (data.members || []).map((x: any) => ({ name: x.email, email: x.email, role: x.role, status: x.active ? '已激活' : '已停用' }));
      if (rows.length) { M().team = rows; }
      if (data.me) { this.userEmail = String(data.me); }
    }
    return result;
  }

  /* ============ 批次 C：无限画布 DAG 持久化 ============ */
  async loadCanvas(id = 'main'): Promise<ApiResult> {
    const result = await this.call('GET', this.endpoint(`canvas/${encodeURIComponent(id)}`));
    if (result.ok) this.snapshot.canvas = result.data;
    return result;
  }

  async saveCanvas(id: string, expectedRevision: number, nodes: unknown[], edges: unknown[]): Promise<ApiResult> {
    const result = await this.call('PUT', this.endpoint(`canvas/${encodeURIComponent(id)}`), { expectedRevision, nodes, edges });
    if (result.ok) {
      this.snapshot.canvas = result.data;
      await this.refreshCanvases();
    }
    return result;
  }

  async refreshCanvases(): Promise<ApiResult> {
    const result = await this.call('GET', this.endpoint('canvases'));
    if (result.ok) {
      this.snapshot.canvases = result.data;
      this.apply();
    }
    return result;
  }

  async createCanvas(name: string): Promise<ApiResult> {
    return this.call('POST', this.endpoint('canvases'), { name });
  }

  async renameCanvas(id: string, name: string): Promise<ApiResult> {
    return this.updateCanvasMeta(id, { name });
  }

  /** 画布元信息 PATCH：名称与公开状态可独立更新（公开状态持久化到 story_canvases.is_public） */
  async updateCanvasMeta(id: string, patch: { name?: string; isPublic?: boolean }): Promise<ApiResult> {
    const result = await this.call('PATCH', this.endpoint(`canvas/${encodeURIComponent(id)}`), patch);
    if (result.ok) await this.refreshCanvases();
    return result;
  }

  /** 项目设置 PATCH：视觉风格 / 画幅 / 分集数量（PATCH /api/projects/:id） */
  async updateProjectSettings(id: string, patch: { visualStyle?: string; aspectRatio?: string; plannedEpisodes?: number }): Promise<ApiResult> {
    return this.call('PATCH', `/api/projects/${encodeURIComponent(id)}`, patch);
  }

  /* 模型注册表管理（服务端限 owner）：登记 / 停用启用换版本切默认 / 归档 */
  async createMediaModel(input: { key: string; displayName: string; modality: string; providerModelId: string; isDefault?: boolean }): Promise<ApiResult> {
    return this.call('POST', '/api/media/models', input);
  }

  async patchMediaModel(id: string, patch: { status?: string; displayName?: string; providerModelId?: string; isDefault?: boolean }): Promise<ApiResult> {
    return this.call('PATCH', `/api/media/models/${encodeURIComponent(id)}`, patch);
  }

  async refreshMediaModels(): Promise<void> {
    const models = await this.call('GET', '/api/media/models');
    this.mediaModels = models.ok ? models.data : this.mediaModels;
  }

  async deleteCanvas(id: string): Promise<ApiResult> {
    return this.call('DELETE', this.endpoint(`canvas/${encodeURIComponent(id)}`));
  }

  /** F13-09 结构化 → 画布：把项目实体或镜头发送到画布，建立绑定引用节点 */
  async bindToCanvas(canvasId: string, expectedRevision: number, source: string,
    opts: { title?: string; x?: number; y?: number } = {}): Promise<ApiResult> {
    const result = await this.call('POST', this.endpoint(`canvas/${encodeURIComponent(canvasId)}/bind`), {
      expectedRevision, source, title: opts.title || '', x: opts.x ?? 60, y: opts.y ?? 60,
    });
    if (result.ok) {
      this.snapshot.canvas = result.data;
      await this.refreshCanvases();
    }
    return result;
  }

  /** F13-09 画布 → 结构化：画布结果采纳回项目，绑定到实体或镜头（未采纳节点保持探索中） */
  async adoptCanvasNode(canvasId: string, expectedRevision: number, node: string, target: string): Promise<ApiResult> {
    const result = await this.call('POST', this.endpoint(`canvas/${encodeURIComponent(canvasId)}/adopt`), {
      expectedRevision, node, target,
    });
    if (result.ok) {
      this.snapshot.canvas = result.data;
      await this.refreshCanvases();
    }
    return result;
  }

  /* ============ F07-05/06/13/16：节点级运行、Take 历史与 Agent 提案 ============ */
  async loadCanvasRuns(canvasId: string, node?: string): Promise<ApiResult> {
    const q = node ? `?node=${encodeURIComponent(node)}` : '';
    const result = await this.call('GET', this.endpoint(`canvas/${encodeURIComponent(canvasId)}/runs${q}`));
    if (result.ok) this.canvasRuns = (result.data && result.data.items) || [];
    return result;
  }

  async runCanvasNodes(canvasId: string, expectedRevision: number,
    opts: { node?: string; mode?: 'node' | 'workflow' } = {}): Promise<ApiResult> {
    return this.call('POST', this.endpoint(`canvas/${encodeURIComponent(canvasId)}/runs`), {
      expectedRevision, node: opts.node, mode: opts.mode || 'node',
    });
  }

  async selectCanvasTake(canvasId: string, expectedRevision: number, node: string, runId: string): Promise<ApiResult> {
    const result = await this.call('POST', this.endpoint(`canvas/${encodeURIComponent(canvasId)}/takes/select`), {
      expectedRevision, node, runId,
    });
    if (result.ok) {
      this.snapshot.canvas = result.data?.canvas || result.data;
      await this.refreshCanvases();
    }
    return result;
  }

  async loadCanvasProposals(canvasId: string): Promise<ApiResult> {
    const result = await this.call('GET', this.endpoint(`canvas/${encodeURIComponent(canvasId)}/proposals`));
    if (result.ok) this.canvasProposals = (result.data && result.data.items) || [];
    return result;
  }

  async createCanvasProposal(canvasId: string, expectedRevision: number, goal: string, steps: unknown[]): Promise<ApiResult> {
    const result = await this.call('POST', this.endpoint(`canvas/${encodeURIComponent(canvasId)}/proposals`), {
      expectedRevision, goal, steps,
    });
    if (result.ok) await this.loadCanvasProposals(canvasId);
    return result;
  }

  async decideCanvasProposal(canvasId: string, proposalId: string, decision: 'approved' | 'rejected'): Promise<ApiResult> {
    const result = await this.call('POST',
      this.endpoint(`canvas/${encodeURIComponent(canvasId)}/proposals/${encodeURIComponent(proposalId)}/decision`),
      { decision });
    if (result.ok) {
      if (result.data?.canvas) this.snapshot.canvas = result.data.canvas;
      await Promise.all([this.refreshCanvases(), this.loadCanvasProposals(canvasId)]);
    }
    return result;
  }
}

export const API = new ApiClient();
