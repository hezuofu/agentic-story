import { html, t } from './i18n.js';
/* 创作效率与 Agent 生态界面（批次 B / C，全部 mock 驱动，不连接后端） */
import { M, S } from './store.js';
import { art, badge, esc } from './format.js';
import { API } from './api.js';

  function pt(title: string, sub = '', actions = '') {
    return html`<div class="panel-title"><div><h2>${title}</h2>${sub ? html`<p>${sub}</p>` : ''}</div><div class="panel-actions">${actions || ''}</div></div>`;
  }
  function pills(items: string[][], action: string, active: string) {
    return html`<div class="tabs-bar">${items.map(([k, label]) => `<button class="count-tab${active === k ? ' data-active' : ''}" data-action="${action}" data-value="${esc(k)}">${esc(label)}</button>`).join('')}</div>`;
  }
  /* LIVE 模式：显示本页对应的服务端只读数据与条目数，避免 mock 文案与真实基线混淆 */
  function liveBar(key: string, path?: string) {
    if (!API || !API.enabled) return '';
    const items = (S().live && S().live[key]) || [];
    const latest = items[0] ? String(items[0].id || items[0].entity_id || items[0].name || '').slice(0, 8) : '';
    return html`<div class="notice-bar api-source">数据源：GET /workflow/${esc(path || key)} · 服务端 ${items.length} 项${latest ? `（最新 ${esc(latest)}）` : '，暂无记录'}；写操作由服务端判定 409 / 402 与幂等。</div>`;
  }

  /* ============ F02 证据级 Story Bible / 原文修订可追溯 ============ */
  const bibleCats: [string, string][] = [['character', '人物'], ['location', '场景'], ['rule', '世界规则'], ['timeline', '时间线']];
  const bibleItems = [
    { cat: 'character', name: '林歌', fact: '散修，误填心魔誓被判违约三百年；性格克制但执拗', chapter: '第 1 章', evidence: 6, confirmed: true },
    { cat: 'character', name: '敖光', fact: '回访专员，坚持「按官方模板，一个字都不能改」', chapter: '第 2 章', evidence: 9, confirmed: true },
    { cat: 'character', name: '阿九', fact: '档案员，知道模板上个月刚被改过', chapter: '第 3 章', evidence: 4, confirmed: false },
    { cat: 'location', name: '天庭客服中心底层工位', fact: '成排工位、叫号屏红光、卷宗架与玉简印章', chapter: '第 1 章', evidence: 7, confirmed: true },
    { cat: 'location', name: '第七十二号工单窗口', fact: '叫号屏 A-0072，四周工位同时安静', chapter: '第 2 章', evidence: 5, confirmed: false },
    { cat: 'rule', name: '心魔誓官方模板', fact: '模板字面即判定依据，一个字都不能改；上月被改过一次', chapter: '第 3 章', evidence: 8, confirmed: true },
    { cat: 'rule', name: '违约三百年', fact: '误填触发系统自动判定，需撤销记录才能解除', chapter: '第 1 章', evidence: 6, confirmed: true },
    { cat: 'timeline', name: '投诉受理日', fact: '林歌提交心魔誓 → 系统判定违约 → 敖光回访', chapter: '第 1 章', evidence: 3, confirmed: true },
    { cat: 'timeline', name: '模板修订日', fact: '上月官方模板被改，阿九在档案室发现留档', chapter: '第 3 章', evidence: 4, confirmed: false },
  ];

  function renderBible() {
    const s = S(), cat = s.bibleTab || 'character';
    const list = bibleItems.filter((x) => x.cat === cat);
    const selected = list.find((x) => x.name === s.bibleItem) || list[0];
    return html`<div class="page wf-page">
      ${liveBar('bible', 'bible')}
      ${pt(t('Story Bible · 证据级故事知识库'), t('每条事实绑定原文证据与章节修订；人工确认内容受保护，原文修订可追溯'),
        html`<a class="btn btn-ghost btn-sm" href="#/books">← 书库</a><button class="btn btn-quiet btn-sm" data-action="wf-evidence" data-value="${esc(selected.name)}">查看原文证据</button>`)}
      ${pills(bibleCats, 'wf-bible-tab', cat)}
      <div class="wf-2col">
        <div class="card card-pad"><h3 style="font-size:14px;margin-bottom:10px">${esc(bibleCats.find((x) => x[0] === cat)?.[1] ?? '')} · ${list.length} 条事实</h3>
          <div class="list">${list.map((x) => `<div class="list-item${selected && selected.name === x.name ? ' wf-selected' : ''}" data-action="wf-bible-item" data-value="${esc(x.name)}" style="cursor:pointer">
            <div class="grow"><div class="t">${esc(x.name)}</div><div class="d">${esc(x.chapter)} · ${x.evidence} 条原文证据</div></div>
            ${x.confirmed ? badge('已确认', 'success') : badge('待审核', 'warn')}</div>`).join('')}</div></div>
        <div class="card card-pad"><div class="row"><h3 style="font-size:15px">${esc(selected.name)}</h3><span class="chip">${esc(selected.chapter)}</span></div>
          <p class="muted small" style="margin:12px 0">${esc(selected.fact)}</p>
          <div class="quote-grid"><div class="quote-cell"><label>证据条数</label><b class="num">${selected.evidence}</b></div>
            <div class="quote-cell"><label>人工确认</label><b>${selected.confirmed ? '受保护' : '待审核'}</b></div>
            <div class="quote-cell"><label>来源修订</label><b>rev-2026-12-24-03</b></div>
            <div class="quote-cell"><label>冻结快照</label><b>已冻结</b></div></div>
          <h4 style="font-size:13px;margin:16px 0 8px">原文证据片段</h4>
          <div class="wf-quote">「按官方模板，一个字都不能改。」敖光把盖章文件推过来，玉简上的朱印还没干透。</div>
          <div class="notice-bar" style="margin-top:14px">原文修订只追加新版本，不改写冻结快照；人工确认内容在重排与复用中受保护。</div></div>
      </div>
      ${pt(t('原文修订可追溯'), t('章节乐观锁：并发编辑返回 409，不覆盖他人修改'))}
      <div class="list">${M().chapters.map((c) => html`<div class="list-item"><span class="rev num">${String(c.number).padStart(2, '0')}</span>
        <div class="grow"><div class="t">${esc(c.title)}</div><div class="d">${c.words} 字 · ${c.evidence} 条原文证据 · 快照 rev-${String(c.number).padStart(2, '0')}</div></div>
        ${badge(c.status, c.status === '已采用' ? 'success' : c.status === '待审核' ? 'warn' : 'muted')}
        <button class="btn btn-quiet btn-sm" data-action="wf-evidence" data-value="${esc(c.title)}">回读证据</button></div>`).join('')}</div>
    </div>`;
  }

  /* ============ F03/F05 组合式提示词工作台与 @角色名 映射 ============ */
  const promptBlocks: [string, string, string][] = [
    ['subject', '主体', '林歌 @角色名 近景'], ['action', '动作', '手指悬在确认键上'],
    ['framing', '景别', '近景 / 过肩'], ['light', '光线', '冷白屏幕反光'],
    ['style', '风格', '国风水墨动态漫'], ['motion', '镜头运动', '缓慢推镜'],
  ];
  function renderPromptLab() {
    const m = M(), s = S();
    const blocks = s.promptBlocks || ['subject', 'framing', 'light', 'style'];
    const mention = s.promptMention || '林歌';
    const shot = m.shots.find((x) => x.index === (s.promptShot || 0)) || m.shots[0];
    const composed = `${shot.framing}，${shot.prompt}｜@${mention} · ${blocks.map((b) => (promptBlocks.find((x) => x[0] === b) || [])[1]).join(' / ')}`;
    return html`<div class="page wf-page">
      ${liveBar('prompts', 'prompts')}
      ${pt(t('组合式提示词工作台'), t('把提示词拆成可组合块，@角色名 映射到固定资产版本；保存后生成不可变版本，避免重排后串镜'),
        html`<a class="btn btn-ghost btn-sm" href="#/studio/prompt">← 提示词设定</a><button class="btn btn-primary btn-sm" data-action="wf-prompt-save">保存为不可变版本</button>`)}
      <div class="wf-3col">
        <div class="card card-pad"><h3 style="font-size:14px;margin-bottom:10px">提示词块</h3>
          <div class="wf-blocks">${promptBlocks.map(([k, label, sample]) => `<button class="wf-block${blocks.includes(k) ? ' on' : ''}" data-action="wf-block" data-value="${k}">
            <b>${esc(label)}</b><span class="muted small">${esc(sample)}</span></button>`).join('')}</div>
          <p class="muted small" style="margin-top:12px">已选 ${blocks.length} / ${promptBlocks.length} 块 · 点击添加或移除</p></div>
        <div class="card card-pad"><div class="row"><h3 style="font-size:14px">组合结果</h3><span class="chip">${esc(m.activeProject.configBaseline)}</span></div>
          <div class="wf-compose">${esc(composed)}</div>
          <h4 style="font-size:13px;margin:16px 0 8px">@角色名 映射</h4>
          <div class="wf-mentions">${['林歌', '敖光', '阿九'].map((n) => `<button class="wf-mention${mention === n ? ' on' : ''}" data-action="wf-mention" data-value="${esc(n)}">@${esc(n)}</button>`).join('')}</div>
          <div class="notice-bar" style="margin-top:12px">@${esc(mention)} 绑定到角色 v1 与场景 v1；输入快照不可变，采用新版本只影响后续镜头。</div>
          <div class="row" style="margin-top:14px"><button class="btn btn-ghost btn-sm" data-action="wf-prompt-submit">生成预览</button>
            <button class="btn btn-quiet btn-sm" data-action="quote-modal" data-count="1" data-scope="${esc(shot.title)} · 提示词预览">按此生成（报价）</button></div></div>
        <div class="card card-pad"><h3 style="font-size:14px;margin-bottom:10px">镜头与固定版本</h3>
          <div class="list">${m.shots.map((x) => `<div class="list-item${shot.index === x.index ? ' wf-selected' : ''}" data-action="wf-prompt-shot" data-value="${x.index}" style="cursor:pointer">
            <div class="grow"><div class="t">${esc(x.title)} · ${esc(x.framing)}</div><div class="d">${esc(x.prompt.slice(0, 26))}…</div></div><span class="chip num">${x.seconds}s</span></div>`).join('')}</div>
          <div class="wf-versionlist">${(s.promptVersions || ['pv-01 · 近景冷白屏幕反光']).map((v) => html`<span class="version-chip">${esc(v)}</span>`).join('')}</div></div>
      </div>
      ${pt(t('提示词库'), t('已保存的不可变版本可在模板与技能中复用'))}
      <div class="list">${(s.promptLibrary || []).length ? (s.promptLibrary || []).map((x, i) => html`<div class="list-item"><span class="rev num">${String(i + 1).padStart(2, '0')}</span>
        <div class="grow"><div class="t">${esc(x.name)}</div><div class="d">${esc(x.text.slice(0, 70))}…</div></div>${badge('不可变', 'accent')}</div>`).join('')
        : html`<div class="empty-state"><p>尚未保存版本，点击右上角「保存为不可变版本」</p></div>`}</div>
    </div>`;
  }

  /* ============ F09 角色声线槽与局部同步 ============ */
  const voiceChars = [
    { name: '林歌', voice: '青年男声 · 克制', model: 'Voice Clone v2', status: '已绑定' },
    { name: '敖光', voice: '沉稳男声 · 官方口吻', model: 'Voice Clone v1', status: '已绑定' },
    { name: '阿九', voice: '低声女声 · 谨慎', model: '待绑定', status: '待绑定' },
    { name: '旁白', voice: '中性叙述', model: 'TTS zh-CN', status: '已绑定' },
  ];
  function renderVoices() {
    const s = S(), slots = s.voiceSlots || {};
    return html`<div class="page wf-page">
      ${liveBar('voices', 'voices')}
      ${pt(t('角色声线槽与逐句重做'), t('每个角色绑定固定声线；逐句重做只影响选中句子，局部同步保留其他剪辑、音频与字幕'),
        html`<a class="btn btn-ghost btn-sm" href="#/studio/timeline">← 时间线</a><button class="btn btn-primary btn-sm" data-action="wf-local-sync">局部同步选中镜头</button>`)}
      <div class="wf-2col">
        <div class="card card-pad"><h3 style="font-size:14px;margin-bottom:10px">角色声线槽</h3>
          <div class="list">${voiceChars.map((v) => html`<div class="list-item"><div class="grow"><div class="t">${esc(v.name)} · ${esc(v.voice)}</div><div class="d">${esc(slots[v.name] || v.model)}</div></div>
            ${badge(v.status, v.status === '已绑定' ? 'success' : 'warn')}
            <button class="btn btn-quiet btn-sm" data-action="wf-voice-bind" data-value="${esc(v.name)}">${slots[v.name] ? '更换' : '绑定声线'}</button></div>`).join('')}</div>
          <div class="notice-bar" style="margin-top:14px">声线槽绑定到固定输入版本；更换一个镜头后可局部同步，其他轨保持不变。</div></div>
        <div class="card card-pad"><h3 style="font-size:14px;margin-bottom:10px">第 1 集逐句对白</h3>
          <div class="list">${[
            ['镜头 01', '林歌', '（无声）手指悬在确认键上'],
            ['镜头 02', '敖光', '「按官方模板，一个字都不能改。」'],
            ['镜头 03', '阿九', '「可这份模板，上个月刚被改过。」'],
          ].map(([shot, who, line], i) => html`<div class="list-item"><span class="rev num">${String(i + 1).padStart(2, '0')}</span>
            <div class="grow"><div class="t">${esc(shot)} · ${esc(who)}</div><div class="d">${esc(line)}</div></div>
            <button class="btn btn-quiet btn-sm" data-action="wf-line-redo" data-value="${i + 1}">逐句重做</button></div>`).join('')}</div>
          <p class="muted small" style="margin-top:12px">逐句重做进入待审候选，不覆盖已采用音轨、不创建任务、不扣费。</p></div>
      </div>
      ${pt(t('导出交付检查联动'), t('字幕时间点与音轨位置由三轨时间线校验'))}
      <div class="grid-3">${[['视频轨', '4 个镜头 · 720×1280'], ['音频轨', '3 句对白 · 声线槽已绑定'], ['字幕轨', '起止时间已校验']].map(([a, b]) =>
        html`<div class="card card-pad"><b style="font-size:14px">${a}</b><p class="muted small" style="margin-top:8px">${b}</p></div>`).join('')}</div>
    </div>`;
  }

  /* ============ F12 模板 Remix / 技能导入审核 / 提示词库 ============ */
  const pendingSkills = [
    { id: 'sk-1', name: '反转短剧开场设计', from: 'SKILL.md 导入', desc: '前 3 秒钩子 + 第 5 秒悬念 + 回切主线' },
    { id: 'sk-2', name: '古风服饰一致性', from: '团队共享', desc: '基于已有角色图改换服装，保持身份稳定' },
  ];
  function renderTemplateHub() {
    const m = M(), s = S(), reviews = s.skillReviews || {}, remix = s.remixCount || 0;
    return html`<div class="page wf-page">
      ${liveBar('templates', 'templates')}${liveBar('reviews', 'reviews')}
      ${pt(t('模板 Remix 与技能生态'), t('模板复用写回原项目并通过审核；导入技能先进入待审列表；提示词版本沉淀为可复用条目'),
        html`<a class="btn btn-ghost btn-sm" href="#/skills">← 技能墙</a><a class="btn btn-ghost btn-sm" href="#/skills/new">导入技能</a>`)}
      ${pt(t('模板库 · Remix'), `已 Remix ${remix} 次；复用候选写回原项目，通过审核后才生效`)}
      <div class="grid-2">${m.templates.map((t) => html`<article class="card card-pad"><div class="row"><h3 style="font-size:15px">${esc(t.name)}</h3>${badge(t.tag, 'accent')}</div>
        <p class="muted small" style="margin:8px 0 14px">${esc(t.desc)}</p>
        <div class="row"><span class="small muted">被使用 <b class="num">${t.uses}</b> 次</span>
          <button class="btn btn-ghost btn-sm" style="margin-left:auto" data-action="wf-remix" data-value="${esc(t.id)}">Remix 到本项目</button></div></article>`).join('')}</div>
      ${pt(t('技能导入审核'), t('导入与共享技能先进入待审列表，审核通过才出现在技能墙'))}
      <div class="list">${pendingSkills.map((x) => html`<div class="list-item"><div class="grow"><div class="t">${esc(x.name)} · ${esc(x.from)}</div><div class="d">${esc(x.desc)}</div></div>
        ${reviews[x.id] ? badge(reviews[x.id] === 'approve' ? '已通过' : '已驳回', reviews[x.id] === 'approve' ? 'success' : 'danger')
          : `<button class="btn btn-ghost btn-sm" data-action="wf-skill-review" data-value="${x.id}:approve">通过</button><button class="btn btn-quiet btn-sm" data-action="wf-skill-review" data-value="${x.id}:reject">驳回</button>`}</div>`).join('')}</div>
      ${pt(t('提示词库'), t('不可变版本可在模板、技能与镜头间复用'))}
      <div class="list">${(s.promptLibrary || []).length ? (s.promptLibrary || []).map((x) => html`<div class="list-item"><div class="grow"><div class="t">${esc(x.name)}</div><div class="d">${esc(x.text.slice(0, 80))}…</div></div>${badge('不可变', 'accent')}</div>`).join('')
        : html`<div class="empty-state"><p>暂无条目，可在「组合式提示词工作台」保存</p></div>`}
        <div class="list-item"><div class="grow"><div class="t">提示词工作台</div><div class="d">保存组合结果并绑定 @角色名 与固定输入版本</div></div>
          <a class="btn btn-quiet btn-sm" href="#/prompt-lab">打开 →</a></div></div>
    </div>`;
  }

  /* ============ F04 Entity Lock 与风格墙 ============ */
  function renderEntityLock() {
    const m = M(), s = S(), locks = s.entityLocks || {}, wall = s.styleWall || '国风水墨动态漫';
    const picked = m.entities.slice(0, 6);
    return html`<div class="page wf-page">
      ${liveBar('locks', 'locks')}
      ${pt(t('Entity Lock 与风格墙'), t('锁定实体后重排与复用保持身份一致；风格墙统一材质、光线与镜头语言'),
        html`<a class="btn btn-ghost btn-sm" href="#/studio/assets">← 资产库</a><a class="btn btn-ghost btn-sm" href="#/assets/main">全局资产</a>`)}
      <div class="wf-2col">
        <div class="card card-pad"><h3 style="font-size:14px;margin-bottom:10px">实体锁定 · ${Object.keys(locks).filter((k) => locks[k]).length} / ${picked.length} 已锁定</h3>
          <div class="list">${picked.map((e) => html`<div class="list-item"><span class="wf-avatar"><div class="art">${art('asset-' + String((e.name.length % 40) + 1).padStart(2, '0'))}</div></span>
            <div class="grow"><div class="t">${esc(e.name)} · ${esc(m.entityKinds[e.kind])}</div><div class="d">v${e.adopted} 已采用 · ${e.affectedShots} 处镜头引用</div></div>
            ${badge(locks[e.id] ? '已锁定' : '未锁定', locks[e.id] ? 'success' : 'muted')}
            <button class="btn btn-quiet btn-sm" data-action="wf-lock" data-value="${esc(e.id)}">${locks[e.id] ? '解锁' : '锁定'}</button></div>`).join('')}</div>
          <div class="notice-bar" style="margin-top:14px">锁定后镜头输入版本固定；上游变更只标记 needsUpdate，既有镜头引用不变。</div></div>
        <div class="card card-pad"><h3 style="font-size:14px;margin-bottom:10px">风格墙 · ${esc(wall)}</h3>
          <div class="asset-tiles">${Array.from({ length: 12 }, (_, i) => `<div class="asset-tile" title="风格参考 ${i + 1}"><div class="art">${art('skill-' + String((i % 16) + 1).padStart(2, '0'))}</div></div>`).join('')}</div>
          <div class="wf-styles">${['国风水墨动态漫', '赛博仙侠', '写实电影感', '日系动画'].map((x) => `<button class="wf-style${wall === x ? ' on' : ''}" data-action="wf-style" data-value="${esc(x)}">${esc(x)}</button>`).join('')}</div>
          <p class="muted small" style="margin-top:12px">风格切换仅写入制作配置基线草稿，不改写已生成镜头。</p></div>
      </div>
    </div>`;
  }

  /* ============ F15 导演 Agent / 一键出集 / MCP 开放接口 ============ */
  const agentPlan = [
    ['解析剧本与 Evidence', '读取 Story Bible 与章节证据，识别角色、场景与规则'],
    ['编排分集与镜头', '按叙事节拍生成镜头表，保留事件、对白与空间连续性'],
    ['绑定资产与风格', 'Entity Lock + 风格墙，固定输入版本'],
    ['生成候选与人工拍板', '所有生成结果进入待审草稿，由人类确认后采用'],
  ];
  const mcpTools = [
    ['project.list', '列出工作区项目与修订基线'],
    ['script.read', '只读回读指定修订的稿件快照'],
    ['shot.list', '列出镜头、固定输入版本与 needsUpdate 状态'],
    ['quote.create', '进入报价确认；确认前不创建任务、不扣费'],
    ['export.check', '只读交付检查，返回缺失项'],
  ];
  function renderDirectorAgent() {
    const s = S(), step = s.agentStep == null ? -1 : s.agentStep;
    const videoModels = (API.mediaModels?.profiles || []).filter((p) => p.modality === 'video' && p.status === 'enabled');
    const defaultVideo = API.mediaModels?.defaults?.video || null;
    const defaultName = videoModels.find((p) => p.provider_model_id === defaultVideo)?.display_name || null;
    const modelText = defaultName ? `${esc(defaultName)}（可在报价确认时改选）` : videoModels.length ? '报价确认弹窗中选择' : '暂无视频模型（提示词页可登记）';
    return html`<div class="page wf-page">
      ${liveBar('agent', 'agent')}${liveBar('mcp', 'mcp')}
      ${pt(t('导演 Agent 与开放平台'), t('Agent 只做规划与待审草稿，人类拍板后才采用；模型渠道解耦，MCP 工具只读或进入确认流程'),
        html`<a class="btn btn-ghost btn-sm" href="#/cli">漫剧 CLI</a><button class="btn btn-primary btn-sm" data-action="wf-one-click">一键出集（报价确认）</button>`)}
      <div class="wf-2col">
        <div class="card card-pad"><h3 style="font-size:14px;margin-bottom:12px">导演 Agent 规划</h3>
          <div class="wf-plan">${agentPlan.map(([t, d], i) => `<div class="wf-plan-step${i <= step ? ' done' : ''}" data-action="wf-agent-step" data-value="${i}">
            <span class="wf-plan-dot">${i <= step ? '✓' : i + 1}</span><div><b>${esc(t)}</b><p class="muted small">${esc(d)}</p></div></div>`).join('')}</div>
          <div class="row" style="margin-top:16px"><span class="muted small">已推进 ${step + 1} / ${agentPlan.length} 步</span>
            <button class="btn btn-ghost btn-sm" style="margin-left:auto" data-action="wf-agent-approve">人类拍板 · 采用规划</button></div>
          <div class="notice-bar" style="margin-top:12px">Agent 规划结果写入待审草稿，不直接改动已采用剧本与已生成镜头，不调用供应商。</div></div>
        <div class="card card-pad"><h3 style="font-size:14px;margin-bottom:10px">一键出集</h3>
          <p class="muted small">把第 1 集 4 个镜头打包成一次生成请求，先展示范围 / 模型 / 数量 / 单价 / 总价，确认后才创建任务。</p>
          <div class="quote-grid" style="margin-top:14px"><div class="quote-cell"><label>范围</label><b>第 1 集 · 镜头 1–4</b></div>
            <div class="quote-cell"><label>模型</label><b>${modelText}</b><a href="#/studio/prompt" class="small" style="margin-left:6px;text-decoration:underline">${videoModels.length ? '改选' : '去登记'}</a></div><div class="quote-cell"><label>单价</label><b class="num">16 积分 / 次</b></div>
            <div class="quote-cell"><label>总价</label><b class="num">64 积分</b></div></div>
          <button class="btn btn-primary btn-sm" style="width:100%;margin-top:14px" data-action="wf-one-click">进入报价确认</button>
        </div>
      </div>
      ${pt(t('MCP 开放接口注册表'), t('工具按权限分级；写操作必须进入报价或人工确认流程'))}
      <div class="list">${mcpTools.map(([name, desc]) => html`<div class="list-item"><span class="rev">TOOL</span><div class="grow"><div class="t">${esc(name)}</div><div class="d">${esc(desc)}</div></div>
        <button class="btn btn-quiet btn-sm" data-action="wf-mcp-tool" data-value="${esc(name)}">试调用（只读）</button></div>`).join('')}</div>
    </div>`;
  }

  export const WORKFLOW = {
    renderBible, renderPromptLab, renderVoices, renderTemplateHub, renderEntityLock, renderDirectorAgent,
  };
