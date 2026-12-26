# AI 短剧平台开发计划

系统范围和跨模块契约见[漫剧与短剧平台系统详细设计](drama-system-detailed-design.md)；本页记录推进顺序与验收进度。

首版支持自由创作、剧本导入和书籍改编，从剧本采用进入分镜、真实媒体生成、剪辑和 MP4 导出。采用自托管 Web、个人工作区和单种成片模板。业务在 `apps/`，通用 Agent 在 `packages/agentic`。业务单向依赖核心，通过适配器接入供应商，无 OpenAI 公司 npm 运行时依赖。

## 当前进度

代码目录以 [剧场工作台运行文档](../../apps/README.md) 为准。正式页面与样式只维护 `apps/frontend/src/` 和 `apps/frontend/public/`；旧 SSR 业务页和脚本不参与构建或验收，旧 GET 页面地址仅跳转，下载与兼容写入由同一业务路由处理。下方各轮实施记录中的旧文件名为历史记录。

**当前推进到模块 5「媒体与生成」。** 本地交付基线使用内嵌 PGlite 和 `STORY_MEDIA_DIR`，不依赖外部数据库或对象存储；S3 是可选部署适配器，目标桶验收不阻塞本地模块交付。模块 5 的本地基线已完成桌面/移动端生成与导出回归。后续部署若选择 S3，再按[工作台说明](../../apps/README.md)单独验收目标桶、迁移和空缓存读取。

| 模块 | 当前状态 | 交付 | 验收 |
| --- | --- | --- | --- |
| 1. 工作区与项目 | 已验收 | 自托管账号、会话、个人工作区、统一项目主表、项目列表与创建、审计和运行入口 | 空库安装、旧库升级、旧 ID 保留、浏览器登录与创建、跨归属拒绝 |
| 2. 书籍与改编 | 已验收 | 原文导入、章节修订、分析、版本查看、创建改编并冻结逐章修订 | 重复请求可安全重试，原书更新不改写快照，被引用版本受删除保护 |
| 3. 剧本与 Agent | 已通过 Agnes 真实文本模型验证 | 剧本导入、故事圣经、大纲、稿件采用、流式会话及恢复、工具调用和人工确认 | 三种入口可采用剧本，刷新恢复会话，执行中断时写入一致，至少一个真实文本模型通过验收，其他协议走回归 |
| 4. 剧集与分镜 | 已通过分镜版本回归 | 剧集、场次、实体、镜头及分镜版本 | 能形成有序可编辑分镜，镜头可追溯，重新拆分保留人工修改 |
| **5. 媒体与生成** | **本地基线已验收；S3 部署验收可选** | 资产版本、本地存储、各模态适配器、任务尝试、预算、幂等、租约及恢复；S3 为可选适配器 | PGlite + 本地目录下验证真实生成、重启恢复、重复通知去重、提交结果对账、播放与导出；选择 S3 部署时另验目标桶 |
| 6. 剪辑与成片 | 已验证导出、字幕时间点、音轨位置及失败重试，待部署复验 | 视频、音频、字幕轨道，排序、裁剪、混音、预览和 FFmpeg 导出 | 在目标环境导出 MP4 并核对字幕、时长、同步及失败恢复，历史导出固定输入版本 |
| 7. 协作与运营 | 已验证编辑冲突、额度竞争及本地恢复，待部署恢复演练 | 团队权限、协作审批、用量、配额、通知和备份恢复 | 验证角色隔离、并发编辑和扣额、通知去重，以及实际恢复数据库与媒体 |

每个模块一起交付迁移、服务、界面、异常处理、测试和操作说明。默认用内嵌 PGlite 验证迁移与并发；只有目标部署选择独立 PostgreSQL 时才增加服务端 PostgreSQL 验收。首版三种入口均走到分镜，至少一条使用真实媒体供应商完成导出和回放，并实测一次生成失败恢复。

## 验收记录

模块 1 已验收。开发默认使用 PGlite，独立 PostgreSQL 15 已复验空库安装和历史升级。桌面、移动浏览器均已验证登录、创建项目及工作区隔离。旧工作区由管理员显式认领。

模块 2 已验收。原文、章节版本和改编快照已接入工作台，双环境验证了幂等重试、版本隔离与删除保护。旧改编缺少章节记录时显示无快照。

模块 3 已验证剧本导入、稿件采用、浏览器会话恢复和 Agnes 真实对话、工具调用及流式输出，满足一个真实文本模型的要求。可按[工作台说明](../../apps/README.md)复跑。`anthropic` 已覆盖模拟协议及取消测试，不要求第二个真实模型。

模块 4 已验证剧集、场次、镜头实体引用和人工分镜的版本保留。

模块 5 的本地基线已验收：PGlite + `STORY_MEDIA_DIR` 下完成附件 API 的上传、列表、下载、删除和权限回归；项目 E2E 桌面/移动端 4/4 通过。媒体生产 E2E 桌面/移动端 2/2 通过，覆盖参考素材、失败重试、MP4 导出与回放；单测覆盖任务租约、预算、对账、存储适配器和恢复。已接入可选 S3 存储及迁移，目标桶仅在部署选择 S3 时需要验收。中文旁白如纳入部署范围，仍须配置并验收真实供应商。

### 6. 剪辑与成片

- 用真实视频导出 720×1280 MP4，在桌面和移动端验证回放、字幕及下载。FFmpeg 回归读取输出字幕轨核对起止时间，解码输出音轨核对声音出现的区间，并验证固定输入版本、素材读取失败和重试。[浏览器回归](../../apps/e2e/production.spec.ts) · [FFmpeg 回归](../../apps/tests/render.test.ts)
- **待目标环境复验**：用部署环境的 FFmpeg 和媒体存储导出 MP4，核对时长、字幕和音画同步，并实测失败恢复及历史导出使用的输入版本。

### 7. 协作与运营

- 已验证角色隔离和审批通知去重。PGlite 和独立 PostgreSQL 15.18 均验证了两人同时保存仅一份时间线生效、两个任务竞争最后一次额度时仅实际提交一次。桌面和移动端均验证冲突后未保存修改仍留在原页。[协作回归](../../apps/tests/team.test.ts) · [浏览器回归](../../apps/e2e/production.spec.ts)
- 嵌入式环境已实测恢复数据库和媒体，核对历史成片，并验证校验命令能报告缺失或损坏对象。S3 兼容环境已通过空缓存对象校验。目标环境仍需成对恢复数据库与媒体并回放历史成片。[备份恢复回归](../../apps/tests/render.test.ts) · [部署演练](../../apps/README.md#部署备份恢复演练)

## 制作流程增强排期

本节为增量计划，**增量 1–5 的服务端已于 2026-12-25 完成本地基线实施**（迁移、API、权限、异常处理、回归测试）；前端界面已由 `apps/frontend/src/` 正式 TypeScript 前端承接并默认连接真实 API（`?api=0` 可切回离线 mock），原 `apps/frontend/redesign/` 原型与 `/prototype` 临时入口已删除。上方模块 5 的目标桶验收和模块 6、7 的部署验收仍按原标准执行；真实验收与部署复验待开展。产品规格见 [制作流程增强设计](short-drama-platform.md#19-制作流程增强设计)。

| 顺序 | 模块 | 整体交付 | 可验证验收 |
| --- | --- | --- | --- |
| 1 | 制作检查与续做 | 三种入口共用项目，项目继续制作、分集状态和只读检查 | 创意、导入、书籍改编均进入同一制作路径。缺少剧本时能定位修复，查看检查时生成任务和额度不变。桌面、移动均可操作。 |
| 2 | 版本基线与更新中心 | 双修订确认、稳定镜头继承、固定引用、影响列表、局部更新、历史回读 | 两个客户端分别改剧本或制作配置，旧草稿采用均返回 `409` 且无部分写入。单场变更只标记依赖项。重排后素材不串镜，旧时间线与成片仍可播放，整个操作不触发供应商调用。 |
| 3 | 生成确认与候选管理 | 能力校验、估价与次数确认、批次、可播放 Take 比较与采用、对账 | 确认前无任务。重复确认只创建一个批次，并发请求用尽预算时只有一个得到最后名额。已确认任务重启可恢复且直接重试不会重复远端提交。真实供应商至少验证一条从确认到候选采用。 |
| 4 | 交付检查与可追溯导出 | 局部同步、手工剪辑冲突处理、导出检查、MP4 和独立字幕 | 更换一个镜头后可局部同步，其他剪辑、音频和字幕保留。导出前能定位越界或缺失项。旧导出固定版本，目标环境验证时长、字幕、音画同步与失败恢复。 |
| 5 | 创作与复用扩展 | 有证据的故事圣经、角色声线、提示词版本和制作模板；随后接入画布回流 | 原文修订可追溯且人工确认内容受保护。复用后的候选写回原项目并通过审核。画布回流先验证实体、镜头两种目标及越权拒绝。 |

每个增量包含对应页面、API、迁移、权限与异常处理、操作说明和回归。涉及数据结构的增量同时验证旧库升级与独立 PostgreSQL 并发，涉及生成和交付的增量按真实供应商及部署环境分别留验收记录。

### 实施记录（2026-12-25，本地 PGlite 基线）

- **迁移** `apps/db/migrations/012_workflow_enhancements.sql`：制作配置基线、分镜 `config_baseline` / `shot_keys`、变更影响记录、冲突草稿、报价单与幂等批次、工作区积分余额、导出输入快照，以及增量 5 的 8 张创作扩展表。已在 `memory://` 与幂等重复执行下验证。
- **服务** `apps/backend/src/` 新增 `workflow.ts`（增量 1–2）、`quotes.ts`（增量 3）、`delivery.ts`（增量 4）、`creative.ts`（增量 5）、`workflow-routes.ts`（统一 API）；`production.ts` 拆镜时自动绑定配置基线与稳定镜头标识；`team.ts` 将采用/确认/审核/导出纳入 reviewer 拍板路径；`app.ts` 挂载路由。
- **API** 统一前缀 `/api/projects/:projectId/workflow/`。只读：`readiness`、`continue`、`conflict`、`impacts`、`history`、`quotes/preview`、`quotes/batches`、`delivery`、`exports` 及增量 5 的 `bible / prompts / voices / templates / reviews / locks / agent / mcp` 列表；写入：`adoption`、`conflict/merge`、`conflict/draft`、`baselines`、`impacts`、`impacts/:id/decision`、`quotes`、`quotes/:id/confirm`、`takes`、`delivery/export` 与对应创作扩展动作。冲突返回 `409` 并附 `changes`，交付阻断返回 `409` 并附 `blockers`。
- **回归** `apps/tests/workflow.test.ts`（16 项）：旧草稿采用 409 且无部分写入、影响列表只标记不覆盖、报价确认前无任务、幂等批次与预算原子性、多 Take 唯一采用、缺失项阻止导出与固定输入版本回读、人工确认事实受保护、提示词不可变版本、Agent 人类拍板。全量 `vitest run` 35 通过 / 3 跳过，`build-check` 通过；真实 HTTP 冒烟覆盖登录、项目创建与 14 个只读接口。
- **前端同源接入（第四轮）**：`app.ts` 在认证之后托管 `apps/frontend/redesign/` 到 `/prototype`，与 `/api` 同源共享会话、满足 `connect-src 'self'` 与 Origin 校验，仅该路径放行内联样式；新增只读 `GET /workflow/context` 返回 episode / board / timeline / 修订与配置基线。前端新增 `api.js` 适配层，`/prototype/?api=1` 时把只读端点汇总为快照并映射到原型状态，报价确认、冲突合并/另存、影响决策、交付导出与增量 5 动作走服务端，默认 MOCK 路径不变。`apps/tests/prototype-api.test.ts` 6 项回归通过；真实服务下浏览器 LIVE 闭环 14 项断言通过（积分与准备度来自 `readiness`、真实扣费与幂等批次、交付检查阻止导出、43 条代表路由零空页/溢出/控制台错误），MOCK 路径 32 条代表路由与 9 页 390px 移动端无回归。
- **前端数据源扩展（第五轮）**：`api.ts` 只读快照扩到书库与章节（`/api/books`、`/api/books/:id`）、媒体中心（`/media`）、制作实体（`/production`）、剧集分镜（`/production/episodes/:id`）与时间线（`/timeline`），映射到实体、镜头、Take（采用/候选）与时间线视图；画布 Project 入口使用真实项目列表，DAG 节点仍为本地状态（服务端暂无持久化端点，批次 C 补）。业务页进度条改为 `fill-0`…`fill-100` CSS 分档类（`ui.ts` 的 `fillClass`），`story.css` 提供分档样式，消除 `style-src 'self'` 下的内联样式告警。
- **正式 TS 前端替换旧页面（第六轮）**：原型 JS 迁为 `apps/frontend/src/` 下 13 个严格 TS 模块（`types/store/format/ui/api` + 7 个视图 + `main.ts`，约 3300 行），沿用 `tsc -p frontend`（ESNext、strict、DOM lib、无框架无打包器）编译到 `apps/frontend/dist/`；`public/` 托管 `app.css` 与 94 张真实素材。新增 `apps/backend/src/app-shell.ts`：登录后 `GET /` 返回 SPA 骨架，`/static` 与 `/app` 同源托管，16 类旧 SSR 页面地址 `302` 到等价 hash 路由并保留 `?project=`，`/prototype`、`/workbench` 返回 404；仅根文档 CSP 放宽 `style-src 'self' 'unsafe-inline'`，脚本与连接仍限同源。前端默认连接真实 API（`● LIVE`），`?api=0` 切回 MOCK，创建项目同步写回地址栏 `?project=`。`apps/tests/frontend-host.test.ts`（9 项）替换 `prototype-api.test.ts`；全量 `vitest run` **44 通过 / 3 跳过**、`build-check` 通过；真实服务下浏览器回归 **42 项断言全过**：LIVE 79 条路由 + MOCK 86 条路由 0 空页/溢出/破图/控制台错误/CSP 违规、16 条旧地址 302、6 条深链刷新、报价新建批次扣 16 分且重复确认幂等（`2,416 → 2,400 → 2,400`）、交付检查阻止导出（导出记录 0→0）、界面创建项目与粘贴剧本导入且刷新保持、390px 移动端 14 页 0 溢出。
- **批次 C 前置 · 无限画布 DAG 持久化（第七轮，2026-12-25）**：迁移 `apps/db/migrations/013_canvas_persistence.sql` 增加 `story_canvases`（每项目多画布、节点/连线 JSONB、`revision` 乐观锁）；新增 `apps/backend/src/canvas.ts` 与 `workflow-routes.ts` 的 `/api/projects/:id/workflow/canvases`、`/canvas[/:id]` 读写端点，校验节点类型/坐标/ID、连线端点与 DAG 无环，陈旧修订返回 409 附服务端修订号且无部分写入，`app.ts` 为画布写路径单独放行 256KB JSON；正式 TS 前端 `api.ts` 增加画布读写与 `canvases` 快照，`views-canvas.ts` 让 LIVE 画布项目来自真实项目并增加多画布标签与保存态，`main.ts` 节点创建/移动/删除后防抖自动保存、409 不静默覆盖，`?api=0` MOCK 路径不变。`apps/tests/canvas.test.ts` 8/8 通过，`apps/e2e/canvas.spec.ts` desktop + mobile 通过，全量 theater 测试 52 通过 / 3 跳过，全量浏览器回归 12/12 通过。
- **F13-09 双轨双向回流绑定（第八轮，2026-12-26）**：`canvas.ts` 的 `CanvasNode` 增加 `bind`/`adopt` 引用字段（`entity:<id>`、`shot:<board>:<index>`）并纳入 `validateNodes` 白名单；新增 `resolveProjectRef`（实体/分镜镜头存在性校验）与 `bindToCanvas` / `adoptCanvasNode`（事务 + revision 乐观锁，409 无部分写入，重复采纳/未知节点/越界镜头 400，审计 `canvas.bound` / `canvas.adopted`）；`workflow-routes.ts` 增加 `POST /workflow/canvas/:id/bind` 与 `POST /workflow/canvas/:id/adopt`。前端 `api.ts` 增加对应方法，`views-canvas.ts` 侧栏新增 Project Elements（真实实体 + 分镜镜头）一键发送到画布，节点状态徽标「探索中 / 已绑定 / 已采纳」，dock 显示来源绑定与采纳目标并提供「采纳回项目」弹窗；画布只保存引用、不复制主数据。`apps/tests/canvas.test.ts` 扩到 13 项，`apps/e2e/canvas.spec.ts` 新增 F13-09 desktop + mobile；全量 theater 测试 **57 通过 / 3 跳过**，全量 Playwright **14/14 通过**，真实服务浏览器闭环（绑定 r2、采纳 r3、刷新保持、0 控制台错误）通过。
- **节点级运行与画布 Agent 提案（第九轮，2026-12-26）**：迁移 `apps/db/migrations/014_canvas_runs.sql` 增加 `story_canvas_runs`（不可变输入快照、按节点自增 Take 号、状态/摘要/0 积分）与 `story_canvas_proposals`（受限步骤、基线修订、显式费用估算、拍板状态与工具结果回传）。新增 `apps/backend/src/canvas-runs.ts`（Kahn 拓扑、上游闭包、确定性本地执行器、运行中只读 Take 写入、采用 Take 走 revision 409）与 `apps/backend/src/canvas-agent.ts`（6 工具白名单、内存预演校验无环、人工批准后事务重放并回传结果）；`workflow-routes.ts` 增加 `/canvas/:id/runs`、`/takes/select`、`/proposals`、`/proposals/:id/decision`。正式 TS 前端 dock 增加运行按钮与生成历史/Take 采用，画布底部展示半透明提案卡（步骤、0 积分费用、批准/拒绝与结果回传），并修复无结构改动时自动保存空转 revision 的问题。`apps/tests/canvas-runs.test.ts` 10/10、`apps/e2e/canvas-runs.spec.ts` desktop + mobile 通过；全量 theater 测试 **67 通过 / 3 跳过**，全量 Playwright **16/16 通过**。
- **业务示例数据落库与页面数据源审计（第十轮，2026-12-26）**：迁移 `apps/db/migrations/015_business_catalog.sql` 建立 `story_skill_categories`、`story_skills`、`story_showcase_works`、`story_showcase_submissions`、`story_credit_packages`、`story_credit_orders`、`story_credit_ledger`；新增 `apps/backend/src/business-catalog.ts` 与 `catalog-routes.ts`，按工作区幂等播种技能目录、社区展示作品、积分商品/订单与初始赠送流水，按项目播种 4 个模板，提供 `GET /api/catalog`、`POST /api/catalog/skills/:id/favorite`、`POST /api/catalog/submissions`，并在 `confirmQuote` 扣费事务中写真实积分流水（幂等重放不重复记账），`mayWrite` 允许非 viewer 写收藏与投稿。正式 TS 前端 `api.ts` 快照扩到 `catalog/team/activity/tasks/revisions`，去掉用 `readiness.tasks` 伪造的任务列表与项目简介中的 mock 故事，技能墙/社区作品/投稿/积分商品与流水/订阅订单/模板 Remix/团队活动/变更影响与证据弹窗全部改读真实记录，购买与订阅不执行真实支付，`?api=0` MOCK 路径保留。`apps/tests/business-catalog.test.ts` 6/6、`apps/e2e/business-catalog.spec.ts` desktop + mobile 通过；全量 theater 测试 **73 通过 / 3 跳过**，全量 Playwright **18/18 通过**。
- **剩余 mock 交互接真实实现（第十一轮，2026-12-26）**：迁移 `apps/db/migrations/016_user_contributions.sql` 给 `story_skills` 增加 `status`（approved/pending）；`business-catalog.ts` 新增 `purchaseCredits` / `subscribePlan`（订单 + 流水 + `credit_balance` 同事务行锁对齐，模拟支付通道）与 `submitSkill`（用户技能落库待审核），`accounts.ts` 新增 `changeEmail`（校验当前密码与邮箱唯一），路由扩为 `POST /api/catalog/credits/purchase`、`POST /api/catalog/subscriptions`、`POST /api/catalog/skills`、`POST /api/account/email`。正式前端把剩余 mock 按钮接真实端点：New Episode / 新增实体 / 镜头编辑与重排（shot-edit、shot-structure）/ 场次草稿（writing/drafts）/ 媒体任务重试与对账（media/jobs/:job）/ 成片素材包下载（assets.zip）/ Bulk Select 多选后进报价确认 / 画布投稿发布、参考上传、Share、网格、自动布局、协作成员、技能 Shuffle（读数据库）/ 邀请成员 / 邮箱修改 / 首页横幅关闭与作品搜索 / CLI 命令复制；3D 预演等 F08 规划能力改为诚实「开发中」标注，不再伪造成功提示。`business-catalog.test.ts` 增至 9 项（购买/订阅入账与余额对齐、技能 pending 与重名 409、邮箱密码校验与唯一），e2e 增加购买余额 2480→3980 与 New Episode 落库断言。
- **待验收**：独立 PostgreSQL 并发确认、真实供应商从确认到候选采用、目标环境 MP4 时长/字幕/音画同步与失败恢复；画布执行器接入真实媒体供应商与计费确认（当前为确定性本地草稿、0 积分）；积分购买与订阅接入真实支付渠道（当前为开发模拟通道，余额严格对账）；以及 F07 大画布工程能力 / F15 一键出集与 MCP 开放接口。

## 多平台与全球发行排期

**当前状态为设计已补充，研发和真实渠道验收待开展。** 从通过交付检查的成片开始。渠道范围和流程见 [多平台与全球发行设计](short-drama-platform.md#20-多平台与全球发行)。

| 顺序 | 模块 | 整体交付与验收 |
| --- | --- | --- |
| 1 | 母版与渠道交付 | 在目标部署环境由同一母版生成国内和海外渠道包，核查画幅、时长、字幕、音轨、封面、分集清单及校验值。验证地区授权冲突、到期、越权、批量局部失败重试及旧包回读。用一个人工投递渠道核对真实回执和上线结果。 |
| 2 | 多语种本地化 | 同一母版产出至少两种可译审的目标语种版本。用一个真实配音供应商验证角色声线、逐句重做和混音，验证字幕时序、对口型候选审核、音画同步及版本回读。 |
| 3 | 授权发布与回查 | 至少一个真实授权渠道走通账号授权、提交、回查和上线核对。验证草稿、私密和公开状态，覆盖限流、结果未知时对账、并发去重、授权失效、审核退回及撤回。其余渠道逐个记录能力及验收情况。 |
| 4 | 整剧合作与地区运营 | 至少一次真实合作方整剧交付并取得受理回执，核对集序、地区、语言和发行窗口。验证退回修订、到期下架跟踪、运营汇总与人工对账。每个商务渠道分别记录实际合作条件、接口权限及回执。 |

每阶段交付页面、API、迁移、权限、失败恢复、操作说明及回归。真实验收依赖可投递样片、发行权、渠道授权账号及合作方，留存对应版本、授权范围和可核验回执。各阶段单独记录实施和验收进度。
