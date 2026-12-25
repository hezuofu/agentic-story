# Pavo 短剧创作链路拆解与落地对照手册

> 用途：把 `pavo-static-reference/` 中实测抓到的 Pavo 短剧创作链路，整理成可照着执行的页面、字段、交互与验收清单，并逐项对照当前项目「剧场工作台」的已有能力，标出差异与落地动作。
> 证据来源：`E:/WorkBuddy/agentic-box/pavo-static-reference/` 下的 `pages/sd-*.html` 与 `screenshots/sd-*.png`（详见文末证据索引）。
> 配套文档：[漫剧与短剧平台系统详细设计](drama-system-detailed-design.md) · [AI 短剧创作平台整体架构](short-drama-platform.md) §19–20 · [开发计划](development-plan.md) · [工作台运行说明](../../apps/README.md)

---

## 1. 结论先行

Pavo 的短剧创作不是独立子产品，而是**首页入口卡 → 剧集列表 → 三段式项目工作台**的一条固定流水线：

```text
首页「Short Drama」入口卡
  └─ /playlet/list  AI Script Creator（上传剧本 / AI 生成剧本 / 我的项目）
       └─ 点击项目 → /playlet/review/<id>
            ├─ 1. Script Outline    剧本大纲、分集与分集剧本
            ├─ 2. Asset Library     角色 / 场景 / 道具与形象变体
            └─ 3. Episode Videos    分集卡片与分镜脚本生成
```

当前项目**已经实现了同一条主链路**（`/projects/:id/writing` → `/projects/:id/production` → `/projects/:id/production/episodes` → 时间线），且在版本基线、生成确认、候选比较与固定版本导出上更严格。因此本手册的重点不是「从零重做」，而是**按 Pavo 的字段与交互逐格对齐，补齐阶段引导、状态信号与数量/一致性提示**，不削弱现有严谨约束。

---

## 2. 阶段总览与对照

| 阶段 | Pavo 页面 / 关键文案 | 当前项目对应 | 状态 |
| --- | --- | --- | --- |
| 入口 | 首页卡 `Short Drama` / `Spatial storytelling, a new paradigm for short drama` | 首页「开始创作 / 导入剧本 / 书籍改编」三种入口 | 已有，当前项目入口更全 |
| 剧集列表 | `/playlet/list`，`AI Script Creator`；`Upload My Script` / `Generate Script with AI`；`My Projects` / `Featured Projects` | 首页项目列表；`POST /api/projects`；管理员可设工作区精选 | 已有 |
| 1. 剧本大纲 | `/playlet/review/<id>` 步骤 1；`Script Outline`、`Completed`、`Next` | `/projects/:id/writing`：剧本导入、故事圣经、大纲、分集稿件与采用 | 已有；缺阶段完成信号与「继续制作」引导 |
| 2. 资产库 | 步骤 2；`Characters List` / `Scenes List` / `Props List`、`Auto Sync`、`Variant Added` | `/projects/:id/production`：人物、地点、道具、造型候选与采用 | 已有；缺数量角标、变体计数与自动同步语义 |
| 3. 分集视频 | 步骤 3；`5 Episodes`、`+ New Episode`、`Bulk Select`、`Generate Storyboard Script` | `/projects/:id/production/episodes`：分镜拆分、采用、单镜/批量提交生成 | 已有；缺「角色数 \| 场景数」前置提示 |
| 剪辑与成片 | Pavo 此链路未展开（由 Infinite Canvas 承接） | 时间线、360×640 预览、720×1280 MP4 与独立字幕 | 当前项目更强 |
| 技能与发布 | `Short Dramas & Comics` 技能分类；`Publish Short Drama` 投稿弹窗 | 写作助理 + 发行与本地化页 | 部分；可补短剧专用技能与站内投稿 |

---

## 3. 逐阶段「照着做」规格

### 阶段 0：进入短剧创作台 `/playlet/list`

**页面元素（实测文案）**

- 主标题：`AI Script Creator`；副标题：`Create Your Next Hit Short Drama with AI`
- 两个创作 Tab：`Upload My Script`（默认激活）、`Generate Script with AI`
- 上传区按钮：`Upload My Script`、`Paste Script`
- 格式说明：`Supports TXT/DOCX/Markdown formats; script length up to 100,000 characters. Drag and drop here to upload`
- 项目区：`My Projects` / `Featured Projects` 切换、右上 `Manage`
- 项目卡：封面图、标题、集数（`1 Episodes`、`5 Episodes`）、日期、`...` 菜单

**落地动作**

1. 首页提供明确入口卡，点击后进入创作台；不要藏在侧栏二级菜单里（Pavo 侧栏 `Short Drama` 实际只回首页，这是它的导航缺陷，不要照抄）。
2. 同一页面同时容纳「新建」与「已有项目」，支持上传文件 / 粘贴原文 / AI 生成三种来源；上限 100,000 字符可作为参考值。
3. 项目卡必须展示集数与最近编辑时间，并支持「继续制作」定位到上次有效阶段（对应 §19.1 制作检查与续做）。

**当前项目映射**：已有三种来源统一进入制作路径；`POST /api/projects` 与项目列表已验收。补「继续制作」入口与集数/成片数角标即可。

---

### 阶段 1：Script Outline（剧本大纲）

**页面骨架**

```text
← 修仙界投诉客服中心        1. Script Outline  >  2. Asset Library  >  3. Episode Videos        Credit Store  0  Upgrade  [头像]
```

- 顶部三步进度条：当前步骤绿色描边胶囊，已完成步骤显示 `✓`
- 项目元信息：`Video Style: realpeople ancient-style xianxia romance`、`Aspect Ratio: 16:9`
- `Synopsis` 卡片：`Synopsis`、`Episodes 5`、`Story Type`、`Target Audience`、`Synopsis Outline`（完整梗概）
- `Script Content` 卡片：右上 `...`；每集折叠块 `Episode 1 心魔誓写与官方模板` + `Completed` 徽章；集内为大纲正文与场次
- 场次格式：`[1-1]`，下含 `时空：日 内 天庭客服中心底层工位`、`出场角色：林歌, 敖光, 阿九`、对白正文
- 底部浮条：`Script organized. Assets are ready to be generated.` + `Next`

**落地动作**

1. 项目创建时固化 `Video Style`、`Aspect Ratio`、`Episodes`、`Story Type`、`Target Audience`，作为后续所有生成与导出的输入基线。
2. 剧本采用后按 `第 1 集：标题` / `Episode 1: Title` 拆集，每集生成场次 `[1-1]` 结构，显式带时空与出场角色。
3. 剧本就绪时给出明确的阶段完成信号（如 `剧本已就绪，可进入资产库`），并提供下一步按钮；缺少剧本时阻止拆镜并给出回到稿件的入口。
4. 分集状态至少有 `草稿 / 待审核 / Completed`，`Completed` 才作为下游资产抽取的依据。

**当前项目映射**：`/projects/:id/writing` 已支持导入、故事圣经、大纲、分集草稿与人工采用；多集导入自动分集已实现。需补顶部三段进度条、阶段完成浮条与「继续制作」检查（增量排期 1）。

---

### 阶段 2：Asset Library（资产库）

**页面元素（实测文案）**

- 顶部三类切换（带数量角标）：`Characters List (4)`、`Scenes List (5)`、`Props List (3)`
- 右上：`Sync Assets`、`Auto Sync` 开关（默认开）
- 引导条：`Add New Character — Create a Blank Character or Add from Library.` + `+ Add`
- 角色卡（如 `林歌`、`敖光`、`阿九`、`天道高层投影`）：
  - `Variant Added 1/1` 或 `2/2` 变体计数
  - 变体缩略图（如 `基础形象`、`头像特写`）
  - `Generate` 按钮与 `...` 菜单
- 底部浮条：`The assets on this page will be used throughout ...` + `Generate All Character Images` + `Next`

**落地动作**

1. 资产按 **人物 / 地点 / 道具 / 造型** 分类，每类标签显示数量；候选图片经审核采用后才成为当前资产。
2. 每个资产保留多个版本/变体，显示 `当前采用版本 / 版本数`；可指定某个版本为后续默认，但**既有镜头继续引用已保存的具体版本**，避免改形象导致全剧串镜。
3. 明确 `Auto Sync` 的语义：只同步「尚未生成的后续镜头」还是全量替换；默认不做静默覆盖，写入操作走生成确认与人工采用。
4. 提供「批量生成该类资产」入口，但单镜/单资产生成与批量生成共用同一确认、估价与预算校验流程（增量排期 3）。

**当前项目映射**：`/projects/:id/production` 已支持人物/地点/道具/造型筛选与候选采用；§19.1 已设计「当前采用版本、同实体版本、受影响镜头」。需补数量角标、变体计数与 Auto Sync 语义说明。

---

### 阶段 3：Episode Videos（分集视频）

**页面元素（实测文案）**

- 标题：`5 Episodes`
- 右上：`+ New Episode`、`Bulk Select`
- 每集卡片：集序号、`心魔誓写与官方模板` 等集标题、`3 Characters | 1 Scene`（角色数 \| 场景数）、`Generate Storyboard Script` 按钮、`...` 菜单

**落地动作**

1. 分集列表显式展示每集 **角色数 \| 场景数**，作为拆镜前的一致性检查；缺角色或缺场景时提示回到剧本/资产库。
2. 每集先采用分镜，才能勾选或全选镜头提交媒体生成；支持分镜草稿独立版本，重复拆分不覆盖人工修改。
3. 生成前展示确认页：镜头范围、生成类型、模型、参考版本、预计次数、剩余额度与可取得价格；确认前不创建任务（增量排期 3）。
4. 单镜可保留多个图片/视频/音频 Take，比较面板展示输入版本、模型、参数与播放结果；每镜每类型仅一个采用版本。
5. 所有镜头采用画面后可创建时间线；已有时间线时导出使用当前保存的剪辑，不同步镜头则需到时间线页显式更新画面轨（保留音轨、字幕与手工剪辑）。

**当前项目映射**：`/projects/:id/production/episodes` 已实现镜头拆分/编辑、采用、单镜或批量生成、候选审片、ZIP 下载与时间线导出；结构草稿不继承素材、固定输入版本导出已验收。需补角色数/场景数提示与阶段引导。

---

### 配套 A：短剧技能墙 `Short Dramas & Comics`

**实测分类与技能**

- 顶部：`Featured Skills` / `Favorite` / `My`；分类 `All / Commercials / Filmmaking / Anime & Gaming / Short Dramas & Comics / Creator Content / Effects / Music Videos / Education`；搜索框 + `+ New Skill`
- 短剧/漫剧相关技能：
  - `AI Comic Drama Opening Hook Design`：为同一故事序列产出 3 个可制作开场（含前 3 秒画面、后 10 秒分镜、第 5 秒悬念问题、回切主线的精确切点）
  - `AI Comic Drama Character Costume Design`：为已有漫剧角色图设计/改服装，保持角色身份与构图
  - `Comic Drama Scene & World Design`：设计场景环境
  - `Drama Script to Storyboard`：把剧本按叙事节拍转成可制作镜头表，保留事件、对白与空间连续性
  - `Casting Director & Character Sheet`：从剧本识别角色、合并别名、排序角色并补全视觉细节
  - `Script Localization`：按目标受众改编剧本
  - 通用辅助：`Dialogue Scene Direction`、`Impact Frame`、`Emotional Short Film`、`Script Localization`

**落地动作**：把这类能力做成写作助理的**可审草稿工具**，只写入待审核稿件，不直接改动已采用剧本；对应增量排期 5「创作与复用扩展」。

### 配套 B：发布弹窗 `Publish Short Drama`

- 标题 `My Work`；说明 `Publish your work, and outstanding creations will receive exclusive exposure on the homepage`
- 左：`Select Works *`，`Supports resolutions of 720p and higher only`
- 右：`Artwork: Cover`（默认首帧图，可上传）、`Title of the work * (0/30)`、`Synopsis * (0/500)`、`Script Description`
- 按钮：`Publish Short Drama`

**落地动作**：当前项目「发行与本地化」面向母版与渠道包，不冲突；如需站内作品展示，可增加独立投稿表单并复用已完成成片校验（仅 720p 以上可投稿），属于可选增强。

---

## 4. 必须守住的硬约束（不要为对齐 Pavo 而放宽）

以下规则来自当前项目已验收的设计，Pavo 静态页看不到但工程上必须保留：

1. **双修订基线**：分镜草稿同时记录 `script_revision` 与制作配置基线；采用时事务内校验当前指针与两个基线，冲突返回 `409` 且不产生部分写入。
2. **结构草稿不继承素材**：重新拆分/调整镜头不按镜头编号继承已采用素材、候选或任务，防止重排后串镜。
3. **生成确认与预算原子性**：确认前无任务；重复确认返回同一批次；并发用尽预算只有一个成功；任务重启按供应商任务 ID 恢复，状态未知转对账。
4. **固定输入版本导出**：每次导出记录时间线、片段、画幅与输入素材版本；历史成片始终从原导出版本播放，不受后续改动影响。
5. **采用与权限**：写作助理、制片助手只能产出待审草稿；项目采用、生成确认、批量替换沿用编辑/审核员权限与审计。
6. **交付前检查**：画面缺失、旧素材引用、时长、音频和字幕越界在导出前定位；缺失或无效轨道阻止提交。

---

## 5. 可执行落地清单（按优先级）

| 批次 | 任务 | 对应现有排期 | 验收要点 |
| --- | --- | --- | --- |
| P0 | 三个制作阶段加统一进度条 + 阶段完成浮条 + 「继续制作」定位 | 增量 1 制作检查与续做 | 三种入口进入同一路径；缺剧本阻止拆镜且检查只读；桌面/移动均可操作 |
| P0 | 资产库补分类数量角标、变体计数、当前采用版本与受影响镜头 | 增量 1 / 增量 2 | 新版可设为后续默认，既有镜头仍引用具体版本 |
| P1 | 分集卡补「角色数 \| 场景数」与拆镜前一致性提示 | 增量 1 / 增量 2 | 缺角色或场景可定位到来源，不产生静默错误 |
| P1 | 双修订基线、409 冲突、待更新状态与局部更新 | 增量 2 版本基线与更新中心 | 两客户端并发采用返回 409；重排后素材不串镜；不触发供应商调用 |
| P1 | 生成确认弹窗、多 Take 比较与采用 | 增量 3 生成确认与候选管理 | 确认前无任务；重复确认幂等；真实供应商至少跑通一条 |
| P2 | 局部同步时间线、导出前检查与可追溯导出 | 增量 4 交付检查与可追溯导出 | 换一镜后其余剪辑/音轨/字幕保留；历史导出固定版本 |
| P2 | 短剧专用技能（Opening Hook / Costume / Scene & World / Script to Storyboard / Casting / Localization） | 增量 5 创作与复用扩展 | 仅产出待审草稿；带原文证据与人工确认 |
| P3 | 站内作品投稿（Publish Short Drama 表单） | 可选 | 复用 720p 以上成片校验，与渠道发行互不干扰 |

---

## 6. 验收对照表（照着逐条打勾）

- [ ] 从首页进入短剧创作台，能在同一页选择「上传 / 粘贴 / AI 生成」并查看已有项目与集数
- [ ] 项目顶部显示 `1. Script Outline → 2. Asset Library → 3. Episode Videos` 三段进度与完成态
- [ ] 剧本页显示风格、画幅、集数、题材、受众、梗概与分集剧本（场次 `[1-1]`、时空、出场角色、对白）
- [ ] 剧本就绪有明确提示并引导进入资产库；缺剧本阻止拆镜
- [ ] 资产库按人物/地点/道具/造型分类并显示数量，候选经采用才生效
- [ ] 角色卡展示当前采用版本与变体数，可指定后续默认而不影响既有镜头
- [ ] 分集列表显示每集角色数与场景数，支持按集生成分镜脚本
- [ ] 分镜采用后可单镜/批量提交生成；提交前经过估价与次数确认
- [ ] 同镜头可比较多个 Take，每镜每类型仅一个采用版本
- [ ] 时间线保留手工剪辑与音轨字幕，导出固定输入版本，历史成片可回读
- [ ] 并发采用冲突返回 `409` 且无部分写入；重排后素材不串镜
- [ ] 桌面与移动端均完成上述操作

---

## 7. 证据索引

所有文件位于 `E:/WorkBuddy/agentic-box/pavo-static-reference/`：

| 证据 | 页面 HTML | 截图 |
| --- | --- | --- |
| 首页短剧入口卡 | `pages/nav-home.html` | `screenshots/nav-home.png` |
| 侧栏 Short Drama 点击结果 | `pages/sd-sidebar-short-drama.html` | `screenshots/sd-sidebar-short-drama.png` |
| AI Script Creator 列表 | `pages/sd-entry-card.html` | `screenshots/sd-entry-card.png` |
| Generate Script with AI | `pages/sd-generate-script.html` | `screenshots/sd-generate-script.png` |
| 1. Script Outline | `pages/sd-project-detail.html` | `screenshots/sd-project-detail.png` |
| 2. Asset Library | `pages/sd-step-asset-library.html` | `screenshots/sd-step-asset-library.png` |
| 3. Episode Videos | `pages/sd-step-episode-videos.html` | `screenshots/sd-step-episode-videos.png` |
| 短剧技能分类 | `pages/sd-skill-category.html` | `screenshots/sd-skill-category.png` |
| Publish Short Drama 弹窗 | `pages/sd-publish-form.html` | `screenshots/sd-publish-form.png` |
| 无限画布工作台（对照） | `pages/deep-project-detail.html` | `screenshots/deep-project-detail.png` |

目录页入口：`index.html`（「短剧创作」分组）；完整页面与资源清单：`manifest.json`。
