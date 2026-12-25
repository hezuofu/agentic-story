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

  const shuffleSkills = [
    ['AI Comic Drama Opening Hook Design', 'skill-05'],
    ['High-Energy Screen Transition Ads', 'skill-01'],
    ['Visual Geography Lessons in English', 'skill-09'],
  ];

  /* 画布预置节点：文本 / 图片 / 视频 / 音频，与实测「自由组合图文视频」一致 */
  const presetNodes: BoardNode[] = [
    { id: 'n1', x: 44, y: 62, w: 236, kind: 'text', label: 'Script / Text', title: '主题剧本 · 逝去日子', dot: 'green',
      body: '跟拍《逝去日子》「十个」主题\n## 主题\n城市清晨、旧楼道与一封信。\n镜头跟随人物穿过三处场景，最后停在门口的对视。' },
    { id: 'n2', x: 330, y: 30, w: 212, kind: 'image', label: 'Character Four Views', title: '林歌 · 角色四视图', dot: 'purple', img: 'asset-07' },
    { id: 'n3', x: 592, y: 44, w: 236, kind: 'video', label: 'Reference to generate video', title: '开场跟拍 · 参考视频', dot: 'blue', img: 'show-05', dur: '0:08', model: 'Agnes Video 2.5 Flash' },
    { id: 'n4', x: 98, y: 322, w: 230, kind: 'image', label: 'Image', title: '场景设定 · 旧楼道', dot: 'cyan', img: 'show-12' },
    { id: 'n5', x: 378, y: 306, w: 258, kind: 'video', label: 'Video Generation', title: 'S01-02 · 门口的对视', dot: 'green', img: 'show-03', dur: '0:05', status: '进行中 64%', model: 'Seedance 2.5' },
    { id: 'n6', x: 686, y: 320, w: 214, kind: 'audio', label: 'Voice clone', title: '小满 · 声音克隆 v2', dot: 'orange',
      body: '旁白 + 环境氛围 + 固定人声\n采样：小满_对白_01.wav' },
  ];
  const presetEdges: BoardEdge[] = [['n1', 'n2'], ['n2', 'n3'], ['n1', 'n4'], ['n4', 'n5'], ['n5', 'n6'], ['n5', 'n3']];

  /* 画布节点状态：单一数据源，供选中 / 移动 / 删除 / 连线同步使用 */
  type BoardState = AppState & { boardNodes: BoardNode[]; boardEdges: BoardEdge[]; boardSelection: string | null };
  function ensureBoard(): BoardState {
    const s = S();
    if (!s.boardNodes) {
      s.boardNodes = presetNodes.map((n) => ({ ...n }));
      s.boardEdges = presetEdges.map((e) => [...e] as BoardEdge);
      s.boardSelection = null;
    }
    return s as BoardState;
  }
  function selectNode(id: string | null) { ensureBoard().boardSelection = id || null; }
  function addNode(title: string, x: number, y: number) {
    const s = ensureBoard();
    const n = { id: 'u' + (s.boardNodes.length + 1) + '-' + Date.now().toString(36).slice(-3),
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
    return `<div class="cv-home">
      <aside class="cv-home-side">
        <div class="cv-home-side-top"><span class="cv-projects-menu">All Projects ▾</span><button class="cv-collapse" data-action="toast" data-value="已折叠项目侧栏（mock）" aria-label="折叠">▯</button></div>
        <button class="cv-new-work" data-action="canvas-new-work">✎ &nbsp;New Work</button>
        <div class="cv-home-list">
          ${canvasProjects.map((p, i) => `<a class="cv-home-item${i === 0 ? ' active' : ''}" href="#/canvas/project/${p.id}">
            <div class="cv-home-thumb"><div class="art">${art(p.img)}</div></div>
            <div class="cv-home-item-txt"><b>${esc(p.name)}</b><span class="small muted num">${p.nodes} nodes · ${p.date}</span></div></a>`).join('')}
        </div>
        <div class="cv-home-side-foot"><span class="small muted">0 / 20 Projects</span></div>
      </aside>
      <main class="cv-home-main">
        <h1>What do you want to create today?</h1>
        <form class="cv-composer" data-action="canvas-submit">
          <textarea name="prompt" rows="4" placeholder="Upload reference materials and enter text to freely combine images, text, videos, and more for dynamic creations. For example: @Image1 mimics the movements in @Video1"></textarea>
          <div class="cv-composer-bar">
            <div class="cv-chips">
              <button type="button" class="cv-chip round" data-action="toast" data-value="已打开参考素材上传（mock）" title="添加参考素材">+</button>
              ${chips.map(([label, v]) => `<button type="button" class="cv-chip" data-action="toast" data-value="已选择 ${esc(v)}（mock）">${label} <span class="cv-caret">▾</span></button>`).join('')}
              <button type="button" class="cv-chip round" data-action="toast" data-value="输入 @ 引用画布节点（mock）" title="引用节点">@</button>
            </div>
            <button class="cv-send" type="submit" aria-label="开始创作">↑</button>
          </div>
        </form>
        <div class="cv-home-tips">
          ${[['Freeform creation', 'Just give instructions or upload references, Pavo will handle everything for you', '#/mode/freeform'],
             ['3D previs workspace', 'Agent builds scenes and choreographs precise camera moves before production', '#/mode/3d-previs'],
             ['Infinite Canvas', 'Double-click canvas to freely create nodes and connect your ideas', '#/canvas/project/p-canvas-1'],
             ['Project Studio', 'Script Outline → Asset Library → Episode Videos 三段式流水线', '#/studio/outline']]
            .map(([t, d, href]) => `<a class="cv-tip" href="${href}"><b>${t}</b><span class="small muted">${d}</span><span class="accent">→</span></a>`).join('')}
        </div>
      </main>
    </div>`;
  }

  /* ============ 无限画布项目详情 ============ */
  function renderCanvasBoard(id: string) {
    const p = canvasProjects.find((x) => x.id === id) || canvasProjects[0];
    const s = ensureBoard(), nodes = s.boardNodes;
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
      const head = `<div class="cv-node-head"><span class="cv-node-dot d-${n.dot || 'green'}"></span><span>${esc(n.label)}</span><span class="cv-node-type">${esc(n.kind || 'node')}</span></div>`;
      let body;
      if (n.img) body = `<div class="cv-node-media"><div class="art">${art(n.img)}</div><div class="scrim"></div>
          ${n.dur ? `<span class="cv-dur num">${n.dur}</span>` : ''}${n.status ? `<span class="cv-node-status">${esc(n.status)}</span>` : ''}
          ${n.kind === 'video' ? '<span class="cv-play">▶</span>' : ''}</div>`;
      else body = `<div class="cv-node-text">${esc(n.body || '')}</div>`;
      return `<article class="cv-node" data-action="canvas-node" data-value="${n.id}" data-node-id="${n.id}"${sel && sel.id === n.id ? ' data-selected' : ''} style="left:${n.x}px;top:${n.y}px;width:${n.w || 180}px">${head}${body}
        <div class="cv-node-foot"><b>${esc(n.title)}</b><span class="cv-node-more">···</span></div></article>`;
    };
    const dock = sel ? `<div class="cv-dock">
      <div class="cv-dock-head"><span class="cv-node-dot d-${sel.dot || 'green'}"></span><b>Node Parameters</b>
        <button class="icon-btn-sm" data-action="canvas-node-deselect" title="取消选中">✕</button></div>
      <div class="cv-dock-rows">
        <div><label>节点类型</label><b>${esc(sel.label)}</b></div>
        <div><label>标题</label><b>${esc(sel.title)}</b></div>
        <div><label>坐标 / 宽度</label><b class="num">${sel.x}, ${sel.y} · ${sel.w}px</b></div>
        <div><label>引用 / 模型</label><b>${esc(sel.model || sel.img || (sel.body || '').split('\n')[0] || '—')}</b></div>
        <div><label>连线</label><b class="num">${s.boardEdges.filter(([a, b]) => a === sel.id || b === sel.id).length} 条</b></div>
        ${sel.status ? `<div><label>状态</label><b class="accent">${esc(sel.status)}</b></div>` : ''}
      </div>
      <p class="cv-dock-tip">Enter / Space 选中 · 方向键移动 · Delete 删除 · Esc 取消</p>
      <button class="btn btn-ghost btn-sm" style="width:100%" data-action="canvas-node-delete">删除节点</button></div>` : '';
    return `<div class="canvas-page cv-board">
      <div class="canvas-side cv-side">
        <div class="canvas-side-head"><a class="back" href="#/canvas">←</a><span class="pname" title="${esc(p.name)}">${esc(p.name)}</span><span class="cv-side-ico">▯</span></div>
        <button class="canvas-create-btn" data-action="canvas-new-work">+ Create New Project</button>
        <div class="canvas-elements-head"><span>Canvas Elements ▾</span><span>All ▾</span><span>⌕</span></div>
        <div class="canvas-elements-list">${elements.map(([en, zh, num, c]) =>
          `<div class="canvas-elem"><span class="canvas-elem-dot d-${c}"></span><span class="grow">${esc(en)}</span><span class="num small muted">${num}</span></div>`).join('')}</div>
        <div class="cv-shuffle"><div class="cv-shuffle-head"><span class="small muted">Shuffle</span><button class="icon-btn-sm" data-action="canvas-shuffle" title="换一批">⤨</button></div>
          ${shuffleSkills.map(([name, img], i) => `<button class="cv-shuffle-item" data-action="canvas-skill" data-value="${i}">
            <span class="cv-shuffle-thumb"><div class="art">${art(img)}</div></span><span class="grow">${esc(name)}</span></button>`).join('')}</div>
        <div class="canvas-side-foot"><button class="btn btn-quiet btn-sm" style="width:100%" data-action="assistant-open">▭ New Chat</button><p class="muted small">Each Skill starts a new chat</p></div>
      </div>
      <div class="canvas-surface" id="canvasSurface" title="双击空白处创建节点">
        <div class="cv-world">
          <svg class="cv-edges" viewBox="0 0 960 560" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>
          ${nodes.map(nodeHtml).join('')}
          <div class="cv-hint">✦ Double-click canvas to freely create nodes · ${nodes.length} nodes / ${s.boardEdges.length} edges</div>
        </div>
        ${dock}
        <form class="cv-agent-bar" data-action="canvas-agent"><span class="cv-agent-spark">✦</span>
          <input name="msg" placeholder='Start creating, or use "@" and "/" for quick references'>
          <button class="cv-agent-send" type="submit" aria-label="发送">↑</button></form>
        <div class="canvas-tool-left"><button data-action="toast" data-value="网格视图">▦</button><button data-action="toast" data-value="自动布局">▥</button><button data-action="toast" data-value="语音输入">⚙</button><span class="num">60%</span></div>
        <div class="canvas-tool-center"><button class="primary" data-action="quick-node" data-value="New Node" title="新建节点">+</button><button data-action="reset" title="重置">↺</button><button data-action="assistant-open" title="写作助理">▭</button><button data-action="toast" data-value="协作成员（mock）" title="协作">◎</button></div>
      </div>
      <div class="canvas-top-right"><button class="btn btn-ghost btn-sm" data-action="toast" data-value="分享链接已复制">↗ Share</button>
        <a class="btn btn-ghost btn-sm" href="#/canvas/publish">Publish Short Drama</a>
        <button class="btn btn-primary btn-sm" data-action="assistant-open">✦ Agent</button></div>
    </div>`;
  }

  /* ============ My Work / 发布作品 ============ */
  function renderCanvasPublish() {
    return `<div class="page cv-publish">
      <div class="cv-publish-head"><a class="back" href="#/canvas/project/p-canvas-1">←</a>
        <div><h1>My Work</h1><p class="muted small">Publish your work, and outstanding creations will receive exclusive exposure on the homepage</p></div></div>
      <div class="cv-publish-grid">
        <div class="card card-pad">
          <h3 class="cv-field-label">Select Works <span class="accent">*</span></h3>
          <p class="muted small">Supports resolutions of 720p and higher only</p>
          <div class="cv-work-list">${canvasProjects.map((p, i) => `<label class="cv-work-item${i === 0 ? ' active' : ''}"><input type="radio" name="work" ${i === 0 ? 'checked' : ''}>
            <span class="cv-work-thumb"><div class="art">${art(p.img)}</div></span><span class="grow"><b>${esc(p.name)}</b><span class="small muted num">${p.nodes} nodes · 720p</span></span></label>`).join('')}</div>
          <h3 class="cv-field-label" style="margin-top:20px">Artwork Cover</h3>
          <p class="muted small">The first frame image is used by default; upload is supported</p>
          <div class="cv-cover-up"><div class="art">${art('show-07')}</div><div class="scrim"></div><span>↑ 更换封面</span></div>
        </div>
        <div class="card card-pad">
          <label class="cv-field"><span class="cv-field-label">Title of the work <span class="accent">*</span></span><input placeholder="给作品起个名字" maxlength="20"><span class="cv-count num">0/20</span></label>
          <label class="cv-field"><span class="cv-field-label">Synopsis <span class="accent">*</span></span><textarea rows="4" placeholder="一句话讲清故事" maxlength="200"></textarea><span class="cv-count num">0/200</span></label>
          <label class="cv-field"><span class="cv-field-label">Script Description</span><textarea rows="4" placeholder="补充创作说明、风格与镜头设计"></textarea></label>
          <label class="cv-field"><span class="cv-field-label">Related Canvas</span><select><option>${esc(canvasProjects[0].name)}</option>${canvasProjects.slice(1).map((p) => `<option>${esc(p.name)}</option>`).join('')}</select></label>
          <div class="cv-public"><div><b>Public Canvas</b><p class="muted small">公开后可在 Pavo.Show 首页获得额外曝光</p></div><button class="switch on" data-action="canvas-public" aria-label="公开画布"></button></div>
          <div class="row" style="margin-top:20px"><a class="btn btn-ghost btn-sm" href="#/canvas/project/p-canvas-1">返回画布</a>
            <button class="btn btn-primary btn-sm" style="margin-left:auto" data-action="canvas-publish-submit">Publish Short Drama</button></div>
        </div>
      </div></div>`;
  }

  export const VIEWS_CANVAS = {
    renderCanvasHome, renderCanvasBoard, renderCanvasPublish, canvasProjects,
    ensureBoard, selectNode, addNode, moveSelected, deleteSelected,
  };
