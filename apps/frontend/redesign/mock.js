/* 全量前端 mock 数据：仅用于离线界面与交互验证，不连接任何后端 */
(function () {
  const palettes = {
    warm: { from: '#332318', to: '#0d0c0b', glow: '#ffa854', line: '#14100d' },
    cyan: { from: '#0d2229', to: '#0a0d13', glow: '#0abccf', line: '#0a1618' },
    violet: { from: '#1a1830', to: '#0b0c12', glow: '#6734e0', line: '#0d0c18' },
    blue: { from: '#17142a', to: '#0b0e14', glow: '#4a6dff', line: '#0b0e14' },
    emerald: { from: '#1c2420', to: '#0c0c0e', glow: '#00efb3', line: '#0a1614' },
  };
  const tones = Object.keys(palettes);
  let seq = 0;
  function hash(seed) {
    let v = 2166136261;
    for (let i = 0; i < seed.length; i++) { v ^= seed.charCodeAt(i); v = Math.imul(v, 16777619); }
    return v >>> 0;
  }
  const IMG = {
    bento: ['assets/bento-1.webp', 'assets/bento-2.webp', 'assets/bento-3.webp'],
    show: Array.from({ length: 32 }, (_, i) => `assets/show-${String(i + 1).padStart(2, '0')}.webp`),
    skill: Array.from({ length: 16 }, (_, i) => `assets/skill-${String(i + 1).padStart(2, '0')}.webp`),
    asset: Array.from({ length: 40 }, (_, i) => `assets/asset-${String(i + 1).padStart(2, '0')}.webp`),
    proj: ['assets/proj-1.webp', 'assets/proj-2.webp', 'assets/proj-3.webp'],
  };
  const skillImg = {
    's-impact': 1, 's-dialogue': 2, 's-anime': 11, 's-ad': 4, 's-hook': 5,
    's-costume': 6, 's-world': 7, 's-storyboard': 12, 's-casting': 13, 's-local': 14,
  };
  function art(seed, variant) {
    const key = String(seed), h = hash(key);
    let src;
    if (key === 'bento-short-drama') src = IMG.bento[0];
    else if (key === 'bento-infinite-canvas') src = IMG.bento[1];
    else if (key === 'bento-skills') src = IMG.bento[2];
    else if (key === 'xianxia-main') src = IMG.proj[2];
    else if (key === 'changan-night') src = IMG.proj[0];
    else if (key === 'fog-letter') src = IMG.proj[1];
    else if (/^show-w(\d+)$/.test(key)) src = IMG.show[(Number(key.match(/\d+/)[0]) - 1) % IMG.show.length];
    else if (/^asset-(\d+)$/.test(key)) src = IMG.asset[(Number(key.match(/\d+/)[0]) - 1) % IMG.asset.length];
    else if (/^skill-(\d+)$/.test(key)) src = IMG.skill[(Number(key.match(/\d+/)[0]) - 1) % IMG.skill.length];
    else if (skillImg[key]) src = IMG.skill[skillImg[key] - 1];
    else if (/^s-|^entry-|^tool-|^3d-|^previs-|^mobile-|^visual-|^preview-|^ghibli|^brand-|^jewelry|^video-edit|^inspiration-hero|^publish-cover/.test(key)) src = IMG.skill[h % IMG.skill.length];
    else if (/^e-|^media-|^Character|^Reference|^Voice|^镜头|^新节点|^林歌|^敖光|^阿九|^天庭|^客服|^档案|^云栈|^心魔|^第 72|^天道/.test(key)) src = IMG.asset[h % IMG.asset.length];
    else src = IMG.show[h % IMG.show.length];
    return `<img src="${src}" alt="" decoding="async">`;
  }
  const icon = (name) => {
    const p = {
      film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16m10-16v16M3 9h4m-4 6h4m10-6h4m-4 6h4"/>',
      grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
      book: '<path d="M4 19V5a2 2 0 0 1 2-2h14v17H6a2 2 0 0 1 0-4h14M8 7h8"/>',
      users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2m1-15a3 3 0 0 1 0 6m2 2a5 5 0 0 1 3 5v2"/>',
      upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
      arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
      spark: '<path d="M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7z"/>',
      layers: '<path d="M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5M3 18l9 5 9-5"/>',
      video: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m16 10 6-3v10l-6-3"/>',
      cube: '<path d="M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 10 9-5M12 12v10M12 12 3 7"/>',
      terminal: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m6 9 3 3-3 3m6 0h5"/>',
      phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
      gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9l2.1 2.1m10 10 2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"/>',
    };
    return `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p[name] || p.grid}</svg>`;
  };

  const projects = [
    { id: 'p-xianxia', name: '修仙界投诉客服中心', kind: '剧情漫剧', status: '制作中', episodes: 5, ratio: '16:9', style: 'realpeople ancient-style xianxia romance', updated: '2026-12-25 13:56', progress: 68, featured: true, seed: 'xianxia-main' },
    { id: 'p-changan', name: '长安夜巡录', kind: '书籍改编', status: '已成片', episodes: 8, ratio: '9:16', style: '国风水墨动态漫', updated: '2026-12-22 21:14', progress: 100, featured: true, seed: 'changan-night' },
    { id: 'p-fog', name: '雾都来信', kind: '自由创作', status: '草稿', episodes: 1, ratio: '9:16', style: '电影写实', updated: '2026-12-20 10:02', progress: 12, featured: false, seed: 'fog-letter' },
  ];

  const activeProject = {
    ...projects[0],
    storyType: '仙侠喜剧 / 职场反差',
    audience: '18–30 岁女性向、短剧情强钩子',
    synopsis: '天庭客服中心接到一桩投诉：散修林歌因「心魔誓」模板写错一个字，被系统判定为违约三百年。为了撤销记录，他必须与负责回访的敖光、阿九一起，重写这份官方模板，并在时限内处理完七十二个平行世界的投诉工单。',
    outline: '全剧以「客服工单」为单元，每集一条主投诉 + 一次反转。第 1 集建立身份与违约危机；第 2–3 集进入工单复核与角色关系；第 4 集天道高层投影介入，暴露模板本身是漏洞；第 5 集以「重写规则」收束并留续集钩子。',
    scriptCompleted: true,
    needsUpdate: true,
    scriptRevision: 'rev-2026-12-24-03',
    configBaseline: 'cfg-16x9-seedance25',
  };

  const episodes = [
    { id: 'ep-1', number: 1, title: '心魔誓写与官方模板', characters: 3, scenes: 1, status: 'Completed', shots: 6, adopted: true, synopsis: '林歌误填心魔誓，被天庭客服中心传唤，第一次见到模板背后的真正条款。' },
    { id: 'ep-2', number: 2, title: '第七十二号工单', characters: 3, scenes: 2, status: 'Completed', shots: 8, adopted: true, synopsis: '敖光带着平行世界工单找上门，阿九发现每条投诉都指向同一处时间戳。' },
    { id: 'ep-3', number: 3, title: '回访与反证', characters: 4, scenes: 2, status: 'Completed', shots: 7, adopted: false, synopsis: '三人回溯签约现场，发现「官方模板」被人为改写过，需要取出原始留档。' },
    { id: 'ep-4', number: 4, title: '天道高层投影', characters: 2, scenes: 1, status: '待审核', shots: 0, adopted: false, synopsis: '高层投影首次现身，要求立刻结案，却无意中暴露了模板漏洞。' },
    { id: 'ep-5', number: 5, title: '重写规则', characters: 4, scenes: 3, status: '草稿', shots: 0, adopted: false, synopsis: '林歌以投诉人身份反向提交工单，逼天庭公开修订规则，留下第二季钩子。' },
  ];

  const scriptScenes = [
    { code: '[1-1]', title: '日 内 天庭客服中心底层工位', characters: '林歌, 敖光, 阿九', text: '林歌盯着屏幕上的红色「违约 300 年」提示，手指悬在确认键上迟迟按不下去。\n\n敖光（推过来一份盖章文件）：「按官方模板，一个字都不能改。」\n\n阿九低声：「可这份模板，上个月刚被改过。」\n\n林歌抬头，屏幕忽然弹出第 72 条待回访工单，编号与自己的心魔誓完全一致。' },
    { code: '[1-2]', title: '日 内 客服大厅 · 叫号屏', characters: '林歌, 阿九', text: '叫号屏跳出「A-0072」，四周工位同时安静。阿九把旧版留档塞进林歌袖中：「别让投影看见。」' },
  ];

  const revisions = [
    { id: 'rev-2026-12-24-03', label: '当前稿件', state: 'current', time: '2026-12-24 16:20', text: '第 1 集 · 心魔誓写与官方模板｜[1-1] 日 内 天庭客服中心底层工位：林歌误填心魔誓，被系统判定违约三百年……' },
    { id: 'rev-2026-12-23-11', label: '已采用', state: 'accepted', time: '2026-12-23 11:05', text: '第 1 集初稿：建立天庭客服中心设定与林歌、敖光、阿九三人关系。' },
    { id: 'rev-2026-12-24-09', label: '待审核', state: 'draft', time: '2026-12-24 19:42', text: '增强第 5 集反转：把「官方模板漏洞」提前到第 1 集尾帧埋线。' },
  ];

  const entityKinds = { character: '人物', location: '地点', prop: '道具', look: '造型' };
  const entities = [
    { id: 'e-linge', kind: 'character', name: '林歌', desc: '散修，误填心魔誓的投诉人，表情克制但执拗', variants: 2, adopted: 1, variantsList: ['基础形象', '头像特写'], affectedShots: 12, usedBy: '第 1–5 集' },
    { id: 'e-aoguang', kind: 'character', name: '敖光', desc: '天庭客服中心回访专员，龙族，讲究流程', variants: 1, adopted: 1, variantsList: ['基础形象'], affectedShots: 9, usedBy: '第 1–3 集' },
    { id: 'e-ajiu', kind: 'character', name: '阿九', desc: '档案室助理，掌握旧版模板留档', variants: 2, adopted: 2, variantsList: ['基础形象', '档案室便装'], affectedShots: 7, usedBy: '第 1–3、5 集' },
    { id: 'e-tiandao', kind: 'character', name: '天道高层投影', desc: '只以光幕形式出现，不露真身', variants: 1, adopted: 0, variantsList: ['光幕投影'], affectedShots: 2, usedBy: '第 4 集' },
    { id: 'e-desk', kind: 'location', name: '天庭客服中心底层工位', desc: '冷白灯、木质柜台与悬浮叫号屏', variants: 1, adopted: 1, variantsList: ['主场景'], affectedShots: 14, usedBy: '第 1–3 集' },
    { id: 'e-hall', kind: 'location', name: '客服大厅', desc: '挑高穹顶、成排叫号屏', variants: 1, adopted: 1, variantsList: ['主场景'], affectedShots: 5, usedBy: '第 1、4 集' },
    { id: 'e-archive', kind: 'location', name: '档案室', desc: '密集卷宗架与旧版模板封存柜', variants: 1, adopted: 0, variantsList: ['主场景'], affectedShots: 3, usedBy: '第 3 集' },
    { id: 'e-cloud', kind: 'location', name: '云栈回廊', desc: '连接工位与档案室的空中通道', variants: 1, adopted: 1, variantsList: ['主场景'], affectedShots: 4, usedBy: '第 2 集' },
    { id: 'e-skyline', kind: 'location', name: '天庭外景', desc: '云海与悬浮殿宇', variants: 1, adopted: 1, variantsList: ['远景'], affectedShots: 2, usedBy: '第 5 集' },
    { id: 'e-template', kind: 'prop', name: '心魔誓官方模板', desc: '会随条款变化的玉简，红色违约印', variants: 2, adopted: 1, variantsList: ['新版玉简', '旧版留档'], affectedShots: 11, usedBy: '第 1–5 集' },
    { id: 'e-ticket', kind: 'prop', name: '第 72 号工单', desc: '编号与林歌心魔誓一致的悬浮工单', variants: 1, adopted: 1, variantsList: ['工单特写'], affectedShots: 6, usedBy: '第 1、2 集' },
    { id: 'e-seal', kind: 'prop', name: '天道印章', desc: '盖章时带金色涟漪', variants: 1, adopted: 0, variantsList: ['印章'], affectedShots: 2, usedBy: '第 4 集' },
    { id: 'e-linge-official', kind: 'look', name: '林歌 · 客服厅制服', desc: '后续镜头默认采用制服造型', variants: 1, adopted: 1, variantsList: ['制服'], affectedShots: 8, usedBy: '第 2–5 集' },
    { id: 'e-aoguang-dragon', kind: 'look', name: '敖光 · 龙鳞官袍', desc: '回访专员正式造型', variants: 1, adopted: 1, variantsList: ['官袍'], affectedShots: 6, usedBy: '第 1–3 集' },
  ];

  const shots = [
    { index: 0, title: '镜头 01', seconds: 5, framing: '近景', description: '林歌盯着屏幕上的红色「违约 300 年」提示，手指悬在确认键上。', prompt: '近景，冷白屏幕反光映在脸上，古风工位，紧张静默', entities: ['林歌', '心魔誓官方模板'], takes: { image: [{ id: 'i1', name: 'Seedance 2.5 · Take 1', model: 'Seedance 2.5', params: '9:16 · 3 refs', adopted: true }, { id: 'i2', name: 'Seedance 2.5 · Take 2', model: 'Seedance 2.5', params: '9:16 · warm rim', adopted: false }], video: [{ id: 'v1', name: 'Kling 2.1 · Take 1', model: 'Kling 2.1', params: '5s · 1080p', adopted: false }], audio: [] } },
    { index: 1, title: '镜头 02', seconds: 6, framing: '中景', description: '敖光推过来一份盖章文件：「按官方模板，一个字都不能改。」', prompt: '中景，两人对坐，玉简与印章在桌面，冷色顶光', entities: ['敖光', '林歌', '天道印章'], takes: { image: [{ id: 'i3', name: 'Seedance 2.5 · Take 1', model: 'Seedance 2.5', params: '3 refs', adopted: true }], video: [], audio: [{ id: 'a1', name: '对白合成 · 敖光', model: 'Voice Clone', params: 'zh-CN · 沉稳', adopted: true }] } },
    { index: 2, title: '镜头 03', seconds: 4, framing: '特写', description: '阿九低声：「可这份模板，上个月刚被改过。」', prompt: '特写，阿九侧脸压低声音，背景虚化的卷宗架', entities: ['阿九'], takes: { image: [{ id: 'i4', name: 'Seedance 2.5 · Take 1', model: 'Seedance 2.5', params: '2 refs', adopted: true }], video: [], audio: [] } },
    { index: 3, title: '镜头 04', seconds: 5, framing: '全景', description: '叫号屏跳出「A-0072」，四周工位同时安静。', prompt: '全景，叫号屏红光扫过整排工位，众人停手', entities: ['天庭客服中心底层工位', '第 72 号工单'], takes: { image: [{ id: 'i5', name: 'Flux Pro · Take 1', model: 'Flux Pro', params: 'wide', adopted: true }, { id: 'i6', name: 'Flux Pro · Take 2', model: 'Flux Pro', params: 'wide · dim', adopted: false }], video: [], audio: [] } },
  ];

  const tasks = [
    { id: 'job-9f2a', label: '视频生成', episode: 1, shot: 1, status: 'running', percent: 64, time: '2 分钟前', model: 'Kling 2.1' },
    { id: 'job-8c11', label: '图片生成', episode: 1, shot: 4, status: 'succeeded', percent: 100, time: '12 分钟前', model: 'Flux Pro' },
    { id: 'job-7b03', label: '配音合成', episode: 1, shot: 2, status: 'needs_review', percent: 100, time: '28 分钟前', model: 'Voice Clone' },
    { id: 'job-6e55', label: '成片导出', episode: 1, shot: 0, status: 'succeeded', percent: 100, time: '昨天 21:40', model: '720×1280 MP4' },
    { id: 'job-5a90', label: '视频生成', episode: 2, shot: 3, status: 'failed', percent: 100, time: '昨天 18:12', model: 'Kling 2.1' },
  ];

  const skillCategories = ['All', 'Short Dramas & Comics', 'Filmmaking', 'Anime & Gaming', 'Commercials', 'Creator Content', 'Effects', 'Music Videos'];
  const skills = [
    { id: 's-impact', name: 'Impact Frame', category: 'Effects', desc: '生成强冲击力的定格与特效帧。', tag: '视觉冲击', featured: false },
    { id: 's-dialogue', name: 'Dialogue Scene Direction', category: 'Filmmaking', desc: '为对白场景设计走位、视线与镜头切换。', tag: '对白调度', featured: false },
    { id: 's-hook', name: 'AI Comic Drama Opening Hook Design', category: 'Short Dramas & Comics', desc: '为同一故事序列产出 3 个可制作开场：前 3 秒画面、后 10 秒分镜、第 5 秒悬念问题与回切主线切点。', tag: '短剧开场', featured: true },
    { id: 's-costume', name: 'AI Comic Drama Character Costume Design', category: 'Short Dramas & Comics', desc: '基于已有角色图设计或改换服装，保持角色身份与构图稳定。', tag: '服装设计', featured: true },
    { id: 's-world', name: 'Comic Drama Scene & World Design', category: 'Short Dramas & Comics', desc: '统一场景环境、光线与道具风格，输出可复用的场景设定。', tag: '场景设定', featured: false },
    { id: 's-anime', name: 'Anime Key Visual', category: 'Anime & Gaming', desc: '二次元主视觉与角色立绘风格统一。', tag: '主视觉', featured: false },
    { id: 's-ad', name: 'Product Hook 3s', category: 'Commercials', desc: '三秒抓注意力的商品开场。', tag: '广告', featured: false },
    { id: 's-storyboard', name: 'Drama Script to Storyboard', category: 'Short Dramas & Comics', desc: '把剧本按叙事节拍转成可制作镜头表，保留事件、对白与空间连续性。', tag: '剧本拆镜', featured: true },
    { id: 's-casting', name: 'Casting Director & Character Sheet', category: 'Short Dramas & Comics', desc: '从剧本识别角色、合并别名、排序角色并补全视觉细节。', tag: '角色表', featured: false },
    { id: 's-local', name: 'Script Localization', category: 'Short Dramas & Comics', desc: '按目标受众与语种改编对白节奏，保留包袱与情绪落点。', tag: '本地化', featured: false },
  ];

  const books = [
    { id: 'b-1', title: '修仙界客服手册', author: '墨上行', chapters: 126, words: '38.2 万字', progress: '已改编 5 集', locked: false },
    { id: 'b-2', title: '长安夜巡录', author: '青衫客', chapters: 84, words: '24.6 万字', progress: '已改编 8 集', locked: true },
    { id: 'b-3', title: '雾都来信', author: '林间', chapters: 42, words: '11.4 万字', progress: '待改编', locked: false },
  ];
  const chapters = [
    { number: 1, title: '第一章 误填心魔誓', words: 2840, status: '已采用', evidence: 6 },
    { number: 2, title: '第二章 第七十二号工单', words: 3160, status: '已采用', evidence: 9 },
    { number: 3, title: '第三章 旧版留档', words: 2980, status: '待审核', evidence: 4 },
    { number: 4, title: '第四章 天道投影', words: 3420, status: '草稿', evidence: 0 },
  ];

  const exports = [
    { id: 'x-1', episode: 1, title: '心魔誓写与官方模板', width: 720, height: 1280, time: '2026-12-24 21:40', version: '固定输入 v3' },
    { id: 'x-2', episode: 2, title: '第七十二号工单', width: 720, height: 1280, time: '2026-12-23 19:12', version: '固定输入 v2' },
  ];

  const team = [
    { name: '墨白', email: 'maker@manju.studio', role: '所有者', status: '在线' },
    { name: '林舟', email: 'editor@manju.studio', role: '编辑', status: '在线' },
    { name: '苏禾', email: 'reviewer@manju.studio', role: '审核员', status: '离开' },
    { name: '陈默', email: 'viewer@manju.studio', role: '查看者', status: '离线' },
  ];

  const templates = [
    { id: 't-1', name: '国风水墨动态漫', desc: '分镜节奏与古风材质统一，适合仙侠与志怪', uses: 312, tag: '风格模板' },
    { id: 't-2', name: '三视图角色设定', desc: '正面 / 侧面 / 背面 + 表情与服装变体', uses: 248, tag: '资产模板' },
    { id: 't-3', name: '反转短剧开场', desc: '前 3 秒钩子 + 第 5 秒悬念 + 回切主线', uses: 196, tag: '叙事模板' },
    { id: 't-4', name: '三段式漫剧流水线', desc: '剧本大纲 → 资产库 → 分集视频标准流程', uses: 154, tag: '流程模板' },
  ];

  // Pavo.Show 瀑布流示例作品，用于首页内容展示与分栏筛选
  const showWorks = [
    { id: 'w1', tab: 'Canvas', title: 'FIRST SHOT · 短片创作赛', seed: 'show-firstshot', h: 210, span: 2 },
    { id: 'w2', tab: 'Canvas', title: 'Return to Leave My Beast Husb...', seed: 'show-beast', h: 168 },
    { id: 'w3', tab: 'Canvas', title: 'The Genius Heiress Is Back', seed: 'show-heiress', h: 168 },
    { id: 'w4', tab: 'Canvas', title: 'Product Concept Showcase', seed: 'show-concept', h: 260 },
    { id: 'w5', tab: 'Discovery', title: 'Sculpture Comes to Life', seed: 'show-sculpture', h: 150 },
    { id: 'w6', tab: 'Discovery', title: 'The Milk Mystery 2.5', seed: 'show-milk', h: 150 },
    { id: 'w7', tab: 'Discovery', title: 'Dress-up Doll', seed: 'show-doll', h: 150 },
    { id: 'w8', tab: 'Discovery', title: 'Amber, Reimagined', seed: 'show-amber', h: 150 },
    { id: 'w9', tab: 'Discovery', title: '3D Animated Poster', seed: 'show-poster', h: 150 },
    { id: 'w10', tab: 'Discovery', title: 'Telekinetic object retrieval', seed: 'show-tele', h: 150 },
    { id: 'w11', tab: 'Short Drama', title: 'God`s Recommendation', seed: 'show-god', h: 150 },
    { id: 'w12', tab: 'Short Drama', title: 'Italian Dining Vlog', seed: 'show-italian', h: 150 },
    { id: 'w13', tab: 'Short Drama', title: 'A Light Left On Late at Night', seed: 'show-light', h: 150 },
    { id: 'w14', tab: 'Short Drama', title: 'Wes Anderson-style red wine', seed: 'show-wine', h: 150 },
    { id: 'w15', tab: 'Marketing', title: 'Beat-synced dancing', seed: 'show-dance', h: 150 },
    { id: 'w16', tab: 'Marketing', title: 'Clean Magic', seed: 'show-clean', h: 150 },
    { id: 'w17', tab: 'Marketing', title: 'TV Commercial for Home Bedding', seed: 'show-bed', h: 150 },
    { id: 'w18', tab: 'Marketing', title: 'Retro Collage VFX Reel', seed: 'show-retro', h: 150 },
  ];

  showWorks.forEach((w, i) => { w.seed = 'show-w' + (i + 1); });

  window.MOCK = {
    art, icon, entityKinds, projects, activeProject, episodes, scriptScenes, revisions,
    entities, shots, tasks, skillCategories, skills, books, chapters, exports, team, templates, showWorks,
    credits: 2480,
  };

  window.STATE = {
    route: 'home',
    projectId: 'p-xianxia',
    stage: 'outline', // outline | assets | episodes
    assetCategory: 'character',
    globalAssetCategory: 'all',
    episodeId: 'ep-1',
    skillCategory: 'All',
    autoSync: true,
    creditStoreTab: 'general',
    homeMode: 'freedom',
    showTab: 'Pavo.Show',
    pasteMode: false,
    projectTab: 'mine',
    composerMode: 'upload',
    theme: localStorage.getItem('manju-theme') || 'dark',
    showStudioRight: false,
    taskDrawerOpen: false,
  };
})();
