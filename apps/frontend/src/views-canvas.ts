import { html } from './i18n.js';
/* 画布 / 项目入口 / 作品发布：对齐 Pavo 实测 nav-canvas 与 deep-project-detail */
import { M, S } from './store.js';
import { esc, art as artWide } from './format.js';
import { API } from './api.js';
import type { AppState, BoardEdge, BoardNode } from './types.js';

  const art = (k: string): string => artWide(k, 'wide');

  const canvasProjects = [
    { id: 'p-canvas-1', name: '好，不生成视频了，下面是这条片子的主题剧本。', date: '2026-11-29 15:36', img: 'show-07', nodes: 12 },
    { id: 'p-canvas-2', name: '一颗草莓 · 3D Animated Poster', date: '2026-12-18 09:12', img: 'show-14', nodes: 8 },
    { id: 'p-canvas-3', name: 'Wes Anderson-style red wine', date: '2026-12-21 20:04', img: 'show-21', nodes: 6 },
  ];

  const elements = [
    ['Character Four Views', '角色四视图', 2, 'purple'],
    ['Reference to generate video', '视频参考', 1, 'blue'],
    ['Voice clone', '声音克隆', 1, 'orange'],
    ['Image', '图片', 3, 'green'],
    ['Video', '视频', 2, 'cyan'],
    ['Audio', '音频', 1, 'pink'],
  ];

  /* 推荐技能来自数据库技能目录（story_skills），每次 Shuffle 轮换一批 */
  function shuffledSkills(): Array<[string, string]> {
    const skills = M().skills;
    if (!skills.length) return [['AI Comic Drama Opening Hook Design', 'skill-05']];
    const seed = S().shuffleSeed || 0;
    return [0, 1, 2].map((i) => {
      const skill = skills[(seed * 3 + i) % skills.length];
      return [skill.name, 'skill-05'] as [string, string];
    });
  }

  /* 画布预置节点：文本 / 图片 / 视频 / 音频，与实测「自由组合图文视频」一致 */
  const presetNodes: BoardNode[] = [
    { id: 'n1', x: 44, y: 62, w: 236, kind: 'text', label: 'Script / Text', title: '主题剧本 · 逝去日子', dot: 'green',
      body: '跟拍《逝去日子》「十个」主题\n## 主题\n城市清晨、旧楼道与一封信。\n镜头跟随人物穿过三处场景，最后停在门口的对视。' },
    { id: 'n2', x: 330, y: 30, w: 212, kind: 'image', label: 'Character Four Views', title: '林歌 · 角色四视图', dot: 'purple', img: 'asset-07' },
    { id: 'n3', x: 592, y: 44, w: 236, kind: 'video', label: 'Reference to generate video', title: '开场跟拍 · 参考视频', dot: 'blue', img: 'show-05', dur: '0:08', model: '默认模型' },
    { id: 'n4', x: 98, y: 322, w: 230, kind: 'image', label: 'Image', title: '场景设定 · 旧楼道', dot: 'cyan', img: 'show-12' },
    { id: 'n5', x: 378, y: 306, w: 258, kind: 'video', label: 'Video Generation', title: 'S01-02 · 门口的对视', dot: 'green', img: 'show-03', dur: '0:05', status: '进行中 64%', model: '默认模型' },
    { id: 'n6', x: 686, y: 320, w: 214, kind: 'audio', label: 'Voice clone', title: '小满 · 声音克隆 v2', dot: 'orange',
      body: '旁白 + 环境氛围 + 固定人声\n采样：小满_对白_01.wav' },
  ];
  const presetEdges: BoardEdge[] = [['n1', 'n2'], ['n2', 'n3'], ['n1', 'n4'], ['n4', 'n5'], ['n5', 'n6'], ['n5', 'n3']];

  /* LIVE 下画布项目来自真实项目；MOCK 保留 Pavo 实测三张演示卡 */
  function canvasEntries() {
    if (API.enabled) {
      if (M().projects.length) {
        return M().projects.map((p) => ({
          id: p.id, name: p.name, date: p.updated || '来自服务端',
          img: p.seed || 'show-07', nodes: 0,
        }));
      }
      if (API.projectId) return [{ id: API.projectId, name: '当前项目', date: '来自服务端', img: 'show-07', nodes: 0 }];
    }
    return canvasProjects;
  }
  function defaultCanvasId(): string {
    const entries = canvasEntries();
    return entries[0] ? entries[0].id : 'p-canvas-1';
  }

  /* F13-09 双轨双向回流：可发送到画布的项目元素（LIVE：真实实体与分镜镜头；MOCK：无） */
  function projectRefs(): Array<{ ref: string; title: string; sub: string; dot: string }> {
    if (!API.enabled) return [];
    const m = M();
    const out: Array<{ ref: string; title: string; sub: string; dot: string }> = [];
    for (const e of m.entities.slice(0, 6)) out.push({ ref: 'entity:' + e.id, title: e.name, sub: e.desc || '制作实体', dot: 'purple' });
    for (const sh of m.shots.slice(0, 6)) if (sh.board) out.push({ ref: `shot:${sh.board}:${sh.index}`, title: sh.title, sub: sh.description || '分镜镜头', dot: 'blue' });
    return out;
  }
  function refLabel(ref?: string): string {
    if (!ref) return '—';
    const m = M();
    if (ref.startsWith('entity:')) {
      const e = m.entities.find((x) => x.id === ref.slice('entity:'.length));
      return e ? `实体 · ${e.name}` : ref;
    }
    const parts = ref.split(':');
    if (parts[0] === 'shot') {
      const sh = m.shots.find((x) => x.board === parts[1] && String(x.index) === parts[2]);
      return sh ? sh.title : `镜头 ${Number(parts[2]) + 1}`;
    }
    return ref;
  }

  /* 画布节点状态：按 项目:画布 隔离，选中 / 移动 / 删除 / 连线同步使用 */
  type BoardState = AppState & {
    boardNodes: BoardNode[]; boardEdges: BoardEdge[]; boardSelection: string | null;
    canvasKey?: string; canvasId?: string; canvasRevision?: number; canvasSaveState?: 'saved' | 'saving' | 'conflict' | 'error';
    canvasRuns?: any[]; canvasProposals?: any[]; canvasRunNotice?: string; canvasDirty?: boolean;
  };
  function resetBoard(s: BoardState, key: string) {
    s.canvasKey = key;
    s.boardNodes = presetNodes.map((n) => ({ ...n }));
    s.boardEdges = presetEdges.map((e) => [...e] as BoardEdge);
    s.boardSelection = null;
    s.canvasRevision = 0;
    s.canvasSaveState = 'saved';
    s.canvasDirty = false;
  }
  function ensureBoard(key?: string): BoardState {
    const s = S() as BoardState;
    const next = key || s.canvasKey || '';
    if (!s.boardNodes || (next && s.canvasKey !== next)) resetBoard(s, next);
    return s;
  }
  function activeCanvasId(): string {
    const s = S() as BoardState;
    return s.canvasId || 'main';
  }
  function setCanvasData(key: string, record: any) {
    const s = ensureBoard(key);
    if (record && Array.isArray(record.nodes) && record.nodes.length) {
      s.canvasKey = key;
      s.canvasId = record.id || 'main';
      s.canvasRevision = Number(record.revision) || 0;
      s.boardNodes = record.nodes.map((n: BoardNode) => ({ ...n }));
      s.boardEdges = Array.isArray(record.edges) ? record.edges.map((e: BoardEdge) => [...e] as BoardEdge) : [];
      s.boardSelection = null;
      s.canvasSaveState = 'saved';
      s.canvasDirty = false;
    } else {
      // 服务端尚无画布内容：保留起始节点草稿，但绑定到当前画布 ID，避免误写主画布
      s.canvasKey = key;
      s.canvasId = key.split(':')[1] || 'main';
      s.canvasRevision = 0;
      s.canvasSaveState = 'saved';
      s.canvasDirty = false;
    }
  }
  function setCanvasSaveState(state: BoardState['canvasSaveState'], revision?: number) {
    const s = S() as BoardState;
    s.canvasSaveState = state;
    if (typeof revision === 'number') s.canvasRevision = revision;
    const label = state === 'saving' ? '● 保存中…' : state === 'conflict' ? '● 修订冲突' : state === 'error' ? '● 保存失败' : `● 已保存 r${s.canvasRevision || 0}`;
    document.querySelectorAll('.cv-save-state').forEach((el) => {
      el.textContent = label;
      el.setAttribute('data-state', state || 'saved');
    });
  }
  function setCanvasRuntime(runs: any[], proposals: any[], notice?: string) {
    const s = S() as BoardState;
    s.canvasRuns = runs || [];
    s.canvasProposals = proposals || [];
    if (notice !== undefined) s.canvasRunNotice = notice;
  }
  const PROPOSAL_STATE: Record<string, string> = {
    proposed: '待批准', executed: '已执行', rejected: '已拒绝', failed: '失败',
  };
  function selectNode(id: string | null) { ensureBoard().boardSelection = id || null; }
  function addNode(title: string, x: number, y: number) {
    const s = ensureBoard();
    let suffix = Date.now().toString(36).slice(-4);
    while (s.boardNodes.some((item) => item.id === 'u-' + suffix)) suffix = Math.random().toString(36).slice(2, 6);
    const n = { id: 'u-' + suffix,
      x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)), w: 180, kind: 'image',
      label: 'New Node', title: title || '新节点', dot: 'green', img: 'asset-' + String((s.boardNodes.length % 40) + 1) };
    s.boardNodes.push(n);
    s.boardSelection = n.id;
    return n;
  }
  function moveSelected(dx: number, dy: number) {
    const s = ensureBoard(), n = s.boardNodes.find((x) => x.id === s.boardSelection);
    if (!n) return false;
    n.x = Math.max(0, Math.min(760, n.x + dx));
    n.y = Math.max(0, Math.min(430, n.y + dy));
    return true;
  }
  function deleteSelected() {
    const s = ensureBoard(), id = s.boardSelection;
    if (!id) return false;
    s.boardNodes = s.boardNodes.filter((x) => x.id !== id);
    s.boardEdges = s.boardEdges.filter(([a, b]) => a !== id && b !== id);
    s.boardSelection = null;
    return true;
  }

  /* ============ Project 入口页 ============ */
  function renderCanvasHome() {
    const chips = [
      ['▣ Video Generation', 'video-generation'],
      ['✦ Agnes Video 2.5 Flash', 'agnes-flash'],
      ['◈ Omni Mode', 'omni-mode'],
      ['✧ Auto · 4s · 720p', 'auto-720p'],
    ];
    return html`<div class="cv-home">
      <aside class="cv-home-side">
        <div class="cv-home-side-top"><span class="cv-projects-menu">All Projects ▾</span><button class="cv-collapse" data-action="canvas-sidebar" aria-label="折叠">▯</button></div>
        <button class="cv-new-work" data-action="canvas-new-work">✎ &nbsp;New Work</button>
        <div class="cv-home-list">
          ${canvasEntries().map((p, i) => `<a class="cv-home-item${i === 0 ? ' active' : ''}" href="#/canvas/project/${esc(p.id)}">
            <div class="cv-home-thumb"><div class="art">${art(p.img)}</div></div>
            <div class="cv-home-item-txt"><b>${esc(p.name)}</b><span class="small muted num">${p.nodes ? `${p.nodes} nodes · ` : ''}${esc(p.date)}</span></div></a>`).join('')}
        </div>
        <div class="cv-home-side-foot"><span class="small muted">${canvasEntries().length} / 20 Projects</span></div>
      </aside>
      <main class="cv-home-main">
        <h1>What do you want to create today?</h1>
        <form class="cv-composer" data-action="canvas-submit">
          <textarea name="prompt" rows="4" placeholder="Upload reference materials and enter text to freely combine images, text, videos, and more for dynamic creations. For example: @Image1 mimics the movements in @Video1"></textarea>
          <div class="cv-composer-bar">
            <div class="cv-chips">
              <label type="button" class="cv-chip round" data-action="ref-upload" title="添加参考素材">${API.enabled ? html`<input type="file" data-action="ref-file" hidden>` : ''}+</label>
              ${chips.map(([label, v]) => `<button type="button" class="cv-chip" data-action="canvas-chip" data-value="${esc(v)}">${label} <span class="cv-caret">▾</span></button>`).join('')}
              <button type="button" class="cv-chip round" data-action="canvas-chip" data-value="@ " title="引用节点">@</button>
            </div>
            <button class="cv-send" type="submit" aria-label="开始创作">↑</button>
          </div>
        </form>
        <div class="cv-home-tips">
          ${[['Freeform creation', 'Just give instructions or upload references, Pavo will handle everything for you', '#/mode/freeform'],
             ['3D previs workspace', 'Agent builds scenes and choreographs precise camera moves before production', '#/mode/3d-previs'],
             ['Infinite Canvas', 'Double-click canvas to freely create nodes and connect your ideas', `#/canvas/project/${defaultCanvasId()}`],
             ['Project Studio', 'Script Outline → Asset Library → Episode Videos 三段式流水线', '#/studio/outline']]
            .map(([t, d, href]) => `<a class="cv-tip" href="${href}"><b>${t}</b><span class="small muted">${d}</span><span class="accent">→</span></a>`).join('')}
        </div>
      </main>
    </div>`;
  }

  /* ============ 无限画布项目详情 ============ */
  function renderCanvasBoard(id: string) {
    const entries = canvasEntries();
    const p = entries.find((x) => x.id === id) || entries[0];
    const key = `${API.enabled ? API.projectId : p.id}:${activeCanvasId()}`;
    const s = ensureBoard(key), nodes = s.boardNodes;
    const sel = nodes.find((n) => n.id === s.boardSelection);
    const byId: Record<string, BoardNode> = {};
    nodes.forEach((n) => { byId[n.id] = n; });
    const paths = s.boardEdges.map(([a, b]) => {
      const A = byId[a], B = byId[b];
      if (!A || !B) return '';
      const x1 = A.x + A.w, y1 = A.y + 90, x2 = B.x, y2 = B.y + 90;
      return `<path d="M${x1} ${y1} C${(x1 + x2) / 2} ${y1},${(x1 + x2) / 2} ${y2},${x2} ${y2}"/>`;
    }).join('');
    const nodeHtml = (n: BoardNode) => {
      const head = html`<div class="cv-node-head"><span class="cv-node-dot d-${n.dot || 'green'}"></span><span>${esc(n.label)}</span><span class="cv-node-type">${esc(n.kind || 'node')}</span></div>`;
      /* F13-09：已采纳 > 已绑定 > 探索中（LIVE 未采纳结果保持探索中） */
      const nodeState = n.adopt ? '已采纳' : n.bind ? '已绑定' : (n.status || (API.enabled ? '探索中' : ''));
      let body;
      if (n.img) body = html`<div class="cv-node-media"><div class="art">${art(n.img)}</div><div class="scrim"></div>
          ${n.dur ? html`<span class="cv-dur num">${n.dur}</span>` : ''}${nodeState ? html`<span class="cv-node-status"${n.adopt ? ' data-adopted="1"' : ''}>${esc(nodeState)}</span>` : ''}
          ${n.kind === 'video' ? html`<span class="cv-play">▶</span>` : ''}</div>`;
      else body = html`<div class="cv-node-text">${esc(n.body || '')}${nodeState && !n.img ? html`<span class="cv-node-status">${esc(nodeState)}</span>` : ''}</div>`;
      return `<article class="cv-node" data-action="canvas-node" data-value="${n.id}" data-node-id="${n.id}"${sel && sel.id === n.id ? ' data-selected' : ''} style="left:${n.x}px;top:${n.y}px;width:${n.w || 180}px">${head}${body}
        <div class="cv-node-foot"><b>${esc(n.title)}</b><span class="cv-node-more">···</span></div></article>`;
    };
    const tabs = Array.isArray(s.live.canvases) && s.live.canvases.length
      ? s.live.canvases : [{ id: activeCanvasId(), name: '主画布', revision: Number(s.canvasRevision) || 0 }];
    const tabBar = API.enabled ? html`<div class="cv-tabs">
      ${tabs.map((c: any) => html`<button class="cv-tab${c.id === activeCanvasId() ? ' active' : ''}" data-action="canvas-tab" data-value="${esc(c.id)}" title="${esc(c.name)}">${esc(c.name)} <span class="num">r${Number(c.revision) || 0}</span></button>`).join('')}
      <button class="cv-tab-add" data-action="canvas-tab-new" title="新建画布">+</button>
      <button class="cv-tab-act" data-action="canvas-tab-rename" data-value="${esc(activeCanvasId())}" title="重命名画布">✎</button>
      <button class="cv-tab-act" data-action="canvas-tab-delete" data-value="${esc(activeCanvasId())}" title="删除画布">✕</button>
      <button class="cv-tab-act" data-action="canvas-run-workflow" title="运行整图（自动解析上游依赖）">⚡</button>
      <button class="cv-tab-act" data-action="canvas-proposals-refresh" title="刷新 Agent 提案">✦</button>
      <span class="cv-save-state" data-state="${esc(s.canvasSaveState || 'saved')}">● 已保存 r${s.canvasRevision || 0}</span>
      ${s.canvasRunNotice ? html`<span class="cv-run-notice">${esc(s.canvasRunNotice)}</span>` : ''}
    </div>` : '';
    const nodeRuns = (s.canvasRuns || []).filter((r: any) => r.node_id === sel?.id);
    const dock = sel ? html`<div class="cv-dock">
      <div class="cv-dock-head"><span class="cv-node-dot d-${sel.dot || 'green'}"></span><b>Node Parameters</b>
        <button class="icon-btn-sm" data-action="canvas-node-deselect" title="取消选中">✕</button></div>
      <div class="cv-dock-rows">
        <div><label>节点类型</label><b>${esc(sel.label)}</b></div>
        <div><label>标题</label><b>${esc(sel.title)}</b></div>
        <div><label>坐标 / 宽度</label><b class="num">${sel.x}, ${sel.y} · ${sel.w}px</b></div>
        <div><label>引用 / 模型</label><b>${esc(sel.model || sel.img || (sel.body || '').split('\n')[0] || '—')}</b></div>
        <div><label>连线</label><b class="num">${s.boardEdges.filter(([a, b]) => a === sel.id || b === sel.id).length} 条</b></div>
        ${sel.bind ? html`<div><label>来源绑定</label><b class="accent">${esc(refLabel(sel.bind))}</b></div>` : ''}
        ${sel.adopt ? html`<div><label>采纳目标</label><b class="accent">${esc(refLabel(sel.adopt))}</b></div>` : ''}
        ${sel.status ? html`<div><label>状态</label><b class="accent">${esc(sel.status)}</b></div>` : ''}
      </div>
      ${API.enabled ? html`<button class="btn btn-primary btn-sm" style="width:100%" data-action="canvas-run-node" data-value="${esc(sel.id)}">⚡ 运行此节点（含上游）</button>` : ''}
      ${API.enabled && nodeRuns.length ? html`<div class="cv-takes">
        <div class="cv-takes-head">生成历史 · ${nodeRuns.length} Take</div>
        ${nodeRuns.slice(0, 5).map((r: any) => html`<div class="cv-take" data-take-id="${esc(r.id)}">
          <div class="cv-take-top"><b class="num">#${Number(r.take_no) || 0}</b><span${r.status === 'failed' ? ' class="cv-take-fail"' : ''}>${r.status === 'completed' ? '已完成' : '失败'}</span></div>
          <p class="cv-take-sum">${esc(r.summary || '')}</p>
          ${r.status === 'completed' ? html`<button class="btn btn-ghost btn-sm" data-action="canvas-take-select" data-value="${esc(r.id)}" data-node="${esc(sel.id)}">采用此 Take</button>` : ''}
        </div>`).join('')}
      </div>` : ''}
      <p class="cv-dock-tip">Enter / Space 选中 · 方向键移动 · Delete 删除 · Esc 取消</p>
      <button class="btn btn-ghost btn-sm" style="width:100%" data-action="canvas-node-delete">删除节点</button>
      ${API.enabled && !sel.adopt ? html`<button class="btn btn-primary btn-sm" style="width:100%;margin-top:8px" data-action="canvas-adopt" data-value="${esc(sel.id)}">采纳回项目</button>` : ''}</div>` : '';
    const proposals = (s.canvasProposals || []).slice(0, 3);
    const proposalPanel = API.enabled && proposals.length ? html`<div class="cv-proposals">
      ${proposals.map((p: any) => html`<div class="cv-proposal-card${p.state === 'proposed' ? ' proposed' : ''}" data-proposal-id="${esc(p.id)}">
        <div class="cv-proposal-head"><b>✦ 画布 Agent 提案</b><span class="cv-proposal-state">${esc(PROPOSAL_STATE[p.state] || p.state)}</span></div>
        <p class="cv-proposal-goal">${esc(p.goal)}</p>
        <div class="cv-proposal-meta num">${(p.steps || []).length} 步 · 预计 ${Number(p.estimated_credits) || 0} 积分（本地执行） · 基线 r${Number(p.expected_revision) || 0}</div>
        ${p.state === 'proposed' ? html`<div class="cv-proposal-acts">
          <button class="btn btn-primary btn-sm" data-action="canvas-proposal-decision" data-value="${esc(p.id)}" data-decision="approved">批准执行</button>
          <button class="btn btn-ghost btn-sm" data-action="canvas-proposal-decision" data-value="${esc(p.id)}" data-decision="rejected">拒绝</button>
        </div>` : ''}
        ${p.state === 'executed' && p.results?.length ? html`<div class="cv-proposal-result small muted">工具结果回传：${esc(p.results.map((r: any) => r.label || r.tool).join('、'))}</div>` : ''}
      </div>`).join('')}
    </div>` : '';
    return html`<div class="canvas-page cv-board">
      <div class="canvas-side cv-side">
        <div class="canvas-side-head"><a class="back" href="#/canvas">←</a><span class="pname" title="${esc(p.name)}">${esc(p.name)}</span><span class="cv-side-ico">▯</span></div>
        <button class="canvas-create-btn" data-action="canvas-new-work">+ Create New Project</button>
        <div class="canvas-elements-head"><span>Canvas Elements ▾</span><span>All ▾</span><span>⌕</span></div>
        <div class="canvas-elements-list">${elements.map(([en, zh, num, c]) =>
          html`<div class="canvas-elem"><span class="canvas-elem-dot d-${c}"></span><span class="grow">${esc(en)}</span><span class="num small muted">${num}</span></div>`).join('')}</div>
        ${API.enabled ? html`<div class="canvas-elements-head cv-proj-elements-head"><span>Project Elements ▾</span><span>Bind ▾</span></div>
        <div class="canvas-elements-list">${projectRefs().length
          ? projectRefs().map((r) => html`<div class="canvas-elem" title="${esc(r.sub)}"><span class="canvas-elem-dot d-${r.dot}"></span><span class="grow">${esc(r.title)}</span>
              <button class="icon-btn-sm" data-action="canvas-bind" data-value="${esc(r.ref)}" title="${esc(r.ref)}">→</button></div>`).join('')
          : html`<div class="canvas-elem"><span class="small muted">项目暂无实体或分镜镜头</span></div>`}</div>` : ''}
        <div class="cv-shuffle"><div class="cv-shuffle-head"><span class="small muted">Shuffle</span><button class="icon-btn-sm" data-action="canvas-shuffle" title="换一批">⤨</button></div>
          ${shuffledSkills().map(([name, img], i) => `<button class="cv-shuffle-item" data-action="canvas-skill" data-value="${esc(name)}">
            <span class="cv-shuffle-thumb"><div class="art">${art(img)}</div></span><span class="grow">${esc(name)}</span></button>`).join('')}</div>
        <div class="canvas-side-foot"><button class="btn btn-quiet btn-sm" style="width:100%" data-action="assistant-open">▭ New Chat</button><p class="muted small">Each Skill starts a new chat</p></div>
      </div>
      <div class="canvas-surface" id="canvasSurface" title="双击空白处创建节点">
        ${tabBar}
        <div class="cv-world">
          <svg class="cv-edges" viewBox="0 0 960 560" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>
          ${nodes.map(nodeHtml).join('')}
          <div class="cv-hint">✦ Double-click canvas to freely create nodes · ${API.enabled ? '服务端持久化 · ' : ''}${nodes.length} nodes / ${s.boardEdges.length} edges</div>
        </div>
        ${dock}
        ${proposalPanel}
        <form class="cv-agent-bar" data-action="canvas-agent"><span class="cv-agent-spark">✦</span>
          <input name="msg" placeholder='描述画布 Agent 提案，如「新增分镜节点并连接运行」' aria-label="画布 Agent 目标">
          <button class="cv-agent-send" type="submit" aria-label="发送">↑</button></form>
        <div class="canvas-tool-left"><button data-action="canvas-grid" title="网格视图">▦</button><button data-action="canvas-layout" title="自动布局">▥</button><span class="num">60%</span></div>
        <div class="canvas-tool-center"><button class="primary" data-action="quick-node" data-value="New Node" title="新建节点">+</button><button data-action="reset" title="重置">↺</button><button data-action="assistant-open" title="写作助理">▭</button><button data-action="canvas-collab" title="协作成员">◎</button></div>
      </div>
      <div class="canvas-top-right"><button class="btn btn-ghost btn-sm" data-action="canvas-share">↗ Share</button>
        <a class="btn btn-ghost btn-sm" href="#/canvas/publish">Publish Short Drama</a>
        <button class="btn btn-primary btn-sm" data-action="assistant-open">✦ Agent</button></div>
    </div>`;
  }

  /* ============ My Work / 发布作品 ============ */
  function renderCanvasPublish() {
    const live = S().live || {};
    const canvases: any[] = live.canvases || [];
    const current = canvases.find((c) => c.id === activeCanvasId());
    const isPublic = Boolean(current?.is_public);
    return html`<div class="page cv-publish">
        <div class="cv-publish-head"><a class="back" href="#/canvas/project/${defaultCanvasId()}">←</a>
        <div><h1>My Work</h1><p class="muted small">Publish your work, and outstanding creations will receive exclusive exposure on the homepage</p></div></div>
      <div class="cv-publish-grid">
        <div class="card card-pad">
          <h3 class="cv-field-label">Select Works <span class="accent">*</span></h3>
          <p class="muted small">Supports resolutions of 720p and higher only</p>
          <div class="cv-work-list">${canvasEntries().map((p, i) => `<label class="cv-work-item${i === 0 ? ' active' : ''}"><input type="radio" name="work" ${i === 0 ? 'checked' : ''}>
            <span class="cv-work-thumb"><div class="art">${art(p.img)}</div></span><span class="grow"><b>${esc(p.name)}</b><span class="small muted num">${p.nodes ? `${p.nodes} nodes · ` : ''}720p</span></span></label>`).join('')}</div>
          <h3 class="cv-field-label" style="margin-top:20px">Artwork Cover</h3>
          <p class="muted small">The first frame image is used by default; upload is supported</p>
          <div class="cv-cover-up"><div class="art">${art('show-07')}</div><div class="scrim"></div><span>↑ 更换封面</span></div>
        </div>
        <div class="card card-pad">
          <label class="cv-field"><span class="cv-field-label">Title of the work <span class="accent">*</span></span><input placeholder="给作品起个名字" maxlength="20"><span class="cv-count num">0/20</span></label>
          <label class="cv-field"><span class="cv-field-label">Synopsis <span class="accent">*</span></span><textarea rows="4" placeholder="一句话讲清故事" maxlength="200"></textarea><span class="cv-count num">0/200</span></label>
          <label class="cv-field"><span class="cv-field-label">Script Description</span><textarea rows="4" placeholder="补充创作说明、风格与镜头设计"></textarea></label>
          <label class="cv-field"><span class="cv-field-label">Related Canvas</span><select>${canvasEntries().map((p) => html`<option>${esc(p.name)}</option>`).join('')}</select></label>
          <div class="cv-public"><div><b>Public Canvas</b><p class="muted small">公开后可在 Pavo.Show 首页获得额外曝光，状态保存到画布记录</p></div><button class="switch${isPublic ? ' on' : ''}" data-action="canvas-public" aria-checked="${isPublic}" aria-label="公开画布"></button></div>
          <div class="row" style="margin-top:20px"><a class="btn btn-ghost btn-sm" href="#/canvas/project/${defaultCanvasId()}">返回画布</a>
            <button class="btn btn-primary btn-sm" style="margin-left:auto" data-action="canvas-publish-submit">Publish Short Drama</button></div>
        </div>
      </div></div>`;
  }

  export const VIEWS_CANVAS = {
    renderCanvasHome, renderCanvasBoard, renderCanvasPublish, canvasProjects,
    canvasEntries, defaultCanvasId, activeCanvasId, setCanvasData, setCanvasSaveState,
    ensureBoard, selectNode, addNode, moveSelected, deleteSelected, projectRefs, refLabel, setCanvasRuntime,
  };
