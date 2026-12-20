# AI 短剧创作平台：整体架构与功能设计

## 1. 文档范围

本设计适用于仓库 `apps/` 中的 AI 短剧业务平台。它调用 `packages/agentic`（npm 包 `@agentic-box/core`）提供的智能体执行能力，但不把剧本、分镜、生成计费、项目权限等业务概念塞进核心框架。本文是设计基线，实施状态见 [开发计划](development-plan.md)。

目标产品是一套“创作、管理、生成、剪辑、交付”工作台：创作者从创意或已有小说/剧本开始，经由可审查的剧本和分镜制作，生成角色、场景、镜头媒体，最后将选择后的结果组装为可预览和导出的剧集。

首版目标：单用户或轻量团队、项目与资产持久化、至少一种文本模型和一种图像/视频模型适配、真实的异步视频任务闭环。后续再增加团队协作、配额计费、公开作品社区和商业运营后台。

## 2. 参考项目与取舍

`E:\novel-agent\huobao-drama` 的 README 和 `backend/src` 展示了 TypeScript 全栈短剧链路：Drizzle/SQLite 领域表、Hono API、Mastra Agent 工具、文本/图像/视频 Provider Adapter、FFmpeg 拼接、资源与任务追踪。可借鉴其小步部署和桌面本地存储友好性。其 `LICENSE` 为 CC BY-NC-SA 4.0；未取得额外许可前，只借鉴通用产品思路，不复制代码、提示词或独特素材。

`E:\novel-agent\novanova-studio` 的 `PRODUCT.md`、`web/src/features/drama`、`server/.../ComicDramaController.java` 与 `ComicDramaShotBreakdownPlanner.java` 展示了生产工作台：生产准备、分阶段内容、待审变更、分镜表、节奏时间轴、资产版本、成本预估、逐条/批量生成和创作对话。可借鉴其“剧本和制作共用同一份源数据”“AI 产物先成为草稿，用户确认后才进入正式资产”“引用变化可见和可处理”的产品原则。该参考仓库另有自己的许可证要求，复用其实现前应单独核对许可和来源。

`E:\novel-agent\opentv` 当前只有 `.git` 目录，没有可读取的工作树文件；本方案未将它当作已审查的实现来源。

综合取舍：采用 Nova 的阶段审批和工作台、Huobao 的短剧领域实体与 Provider Adapter、当前 `@agentic-box/core` 的模型无关 Agent/Runner/工具/交接/会话能力。不同来源的代码和提示词不直接混合复制。

## 3. 产品用户与工作流

### 3.1 主要用户

- 编剧/制作人：维护故事、剧集、角色和场景，对 AI 草稿做取舍。
- 分镜师/导演：逐镜编辑景别、动作、表演、对白、声音和生成提示词。
- 视觉创作者：制作角色定妆、场景、道具和镜头素材，筛选版本。
- 剪辑/交付人员：排列镜头与音轨，预览、加字幕并导出视频。
- 项目管理员：配置供应商、默认模型、密钥、存储和任务策略。

### 3.2 用户主路径

1. 新建短剧项目，填写题材、风格、画幅、集数目标、每集时长、语言和目标渠道。
2. 选择自由创作、粘贴剧本、导入小说/文档或从模板开始；导入内容保留来源与原文，不直接覆盖。
3. 生成故事圣经、角色关系、世界观、分集大纲和剧本初稿；用户可编辑、比较版本、逐项接受或拒绝 AI 修改。
4. 对已批准剧本做制作准备检查；确认角色、场景、道具和分集信息完整度。
5. 将一集脚本按场次拆成镜头，设置目标镜头数/镜头时长/节奏；预览并确认分镜草稿。
6. 生成角色与场景参考资产；为每个镜头生成图像关键帧、视频、对白/旁白、音效或音乐。可单镜重试，也可限并发批量提交。
7. 选择可用镜头版本放入剪辑时间线，设置顺序、裁剪、转场、对白、字幕和音乐，预览整集。
8. 导出 MP4、字幕和项目归档；项目记录导出所用的镜头与资产版本。

每个阶段都允许人工直接编辑和跳过 AI；AI 任务失败不应阻断项目浏览、手工编辑或既有资产播放。

## 4. 仓库与依赖边界

仓库采用 npm workspaces。以当前已落盘目录为准：

```text
agentic-box/
├── apps/                       # @agentic-box/theater 短剧业务应用
├── packages/
│   └── agentic/                # @agentic-box/core，通用智能体运行时
├── docs/architecture/          # 架构决策与产品设计
├── package.json                # workspaces、全仓命令
└── package-lock.json
```

允许的依赖方向：

```text
页面与 API ─────┐
后台任务 ───────┴──> 短剧业务服务
                                  │
                                  ├──> @agentic-box/core
                                  ├──> 数据库、队列、对象存储端口
                                  └──> 供应商端口
供应商 SDK/API 实现 ──────────────> 供应商端口
```

禁止：核心包导入 `apps/`；浏览器直接持有供应商密钥；Agent 工具跳过业务服务直接写数据库；把图像/视频生成模型伪装成对话模型；媒体任务只存在内存或聊天历史中。

当前业务以模块化单体运行，目录如下：

```text
apps/
├── frontend/                   # 浏览器 TypeScript 和样式
├── backend/                    # HTTP、业务服务、Agent、适配器和后台任务
├── db/migrations/              # PostgreSQL 迁移
├── tests/                      # 后端测试
└── e2e/                        # Playwright 浏览器回归
```

## 5. 逻辑架构

### 5.1 Web 工作台

以单个项目工作台为创作中心，保存当前项目、选中阶段、版本和未提交草稿。桌面使用紧凑的多栏工作区：左侧项目/资产和阶段导航，中间剧本、分镜板或时间线，右侧 Agent 对话、当前任务和引用上下文。手机端将左右面板改为抽屉/切换面板，主要编辑内容保持可读。

UI 需要明确区分草稿、已确认、生成中、失败、待处理和已采用状态；显示所用模型、参数、引用图和费用估算。画布/表格中的局部编辑不能意外触发高成本生成。生成、取消、重试、采用和删除均需清晰的确认及错误反馈。

### 5.2 API 服务

提供 JSON API 管理业务对象；使用 SSE 推送 Agent token/结构化事件和任务状态变化。SSE 只是一条观察通道，数据库任务记录才是恢复依据。API 在执行每个用例前验证用户、项目权限、对象所属关系和版本号。请求 ID、幂等键、限流和结构化错误应为统一中间件能力。

### 5.3 Agent 编排

短剧业务负责 Agent 的角色设定、业务工具与确认策略，core 负责执行模型调用、工具调用、handoff、stream、guardrail、approval 和 run state。

建议第一版使用一个“制作统筹 Agent”配有限的领域工具，根据用户要求显式进入剧本、分镜、资产或导出用例；复杂链路由后台 pipeline 编排，不要让一个长时间聊天 run 独占视频任务生命周期。需要专门职责时，再拆出剧本分析、剧本编写、连续性审校、角色/场景提取、镜头规划、提示词编译等子 Agent，通过工具或 handoff 协作。

所有有持久副作用的工具遵循：验证项目及版本 → 计算预览/影响 → 必要时请求用户确认 → 执行领域用例 → 返回实体 ID 和版本。模型输出只视为未经信任的输入，必须 schema 校验、对象归属校验和数量/长度限制。

### 5.4 媒体任务 worker

API 接收 generation request，在同一事务内创建生成任务和 outbox 事件；worker 领取任务、调用供应商、保存 provider task ID、轮询或接收回调、下载并校验媒体、上传对象存储、写入资产版本，再通知客户端。任务有租约、心跳、超时、退避和幂等处理。服务重启后扫描 queued/running/transfer 状态并恢复，不重复创建已提交的供应商任务。

首版可以用 PostgreSQL outbox + 独立 Node worker + 有界轮询实现，降低服务数量。只有并发量或延迟需求证明必要时再上 Redis/BullMQ。SQLite 可用于单机原型，但多人生产和并发 worker 应改用 PostgreSQL。

### 5.5 数据、文件与成片

- PostgreSQL 保存用户、项目、剧本、结构化资产、版本、任务、聊天和审计元数据。
- S3 兼容对象存储保存原稿、图片、音频、视频、字幕、缩略图和导出物；数据库只保存 object key、校验和、大小、媒体类型和来源。
- FFmpeg worker 负责探测、转码、合成、字幕烧录和缩略图，不在 Web 请求线程执行长任务。
- 可签名短期下载 URL；私有项目的媒体鉴权不能只靠猜不到的 object key。

## 6. 业务功能模块

### 6.1 项目与制作设置

- 项目创建、复制、归档、软删除、成员权限和最近活动。
- 题材、语言、视觉风格、宽高比、目标分辨率、目标集数、单集时长、渠道、字幕和音频策略。
- 首次进入工作台时展示制作准备清单：剧本来源、集数、主角、场景、目标时长和缺失引用。
- 对项目配置进行版本化；生成任务快照固化当时的模型、提示词和参数。

### 6.2 故事开发与剧本

- 来源导入：纯文本、Markdown、常见文档；保留原文件与解析记录。超长作品按章节/段落分块，跟踪来源范围。
- 故事圣经：主题、世界观、规则、时间线、角色关系、禁写项与风格约束。
- 大纲：季/部、分集、场次和关键事件；检查集间因果、时长和集尾钩子。
- 剧本文本：场景标题、动作、对白、旁白和转场可结构化编辑，也支持源文编辑。
- AI 改写、续写、压缩、扩写、冲突强化和连续性审校均创建独立草稿版本，支持 diff 和逐项采纳。
- 内容检查：角色出入、地点时间、道具状态、设定矛盾、对白占比、时长估算和未解决引用；给出证据位置，不能静默重写。

### 6.3 角色、场景、道具与视觉圣经

- 角色包含身份、外观、性格、服装造型、声线、参考图和跨集连续性约束。
- 场景包含地点、时间、空间布局、光线、氛围和连续性参考。
- 道具包含外观、归属、剧情作用和持有/损坏状态。
- 同一角色可有多造型；资产标注所属项目、来源、模型、prompt、seed、版本和授权信息。
- 生成前允许多候选，用户选择后才设置为当前 canonical 视觉参考。

### 6.4 分镜与镜头

- 从批准的场景/剧本段落生成分镜草稿；可指定目标镜头数、单镜时长、镜头语言、节奏和画幅。
- 镜头字段：场次/顺序、景别、角度、运动、画面动作、表演、对白/旁白、环境声、时长、角色/场景/道具绑定、首尾帧、prompt 和负向 prompt。
- 按整集、场次或选中镜头生成；多场景拆分并发要有总数、并发上限和可取消子任务。
- 镜头重排、拆分、合并、复制、锁定、批量编辑；检查总时长、引用缺失和动作连续性。
- 分镜版本引用源剧本 revision。剧本更新时产生影响报告；不静默覆盖已确认的镜头。

### 6.5 生成工作台

- 每个镜头可以有多种图像/视频/音频生成版本；保留完整请求、provider task、失败信息和产物。
- 根据模型能力动态展示时长、画幅、清晰度、首尾帧、参考媒体、音频生成和 prompt extend 参数。
- 生成前成本/时长估算；显示余额或预算保护，但费用结算由业务配置，不由 core 决定。
- 单项生成、批次生成、失败重试、取消、从已有生成续取、替换采用版本、查看诊断。
- 生成状态与聊天分离；切换页面、关闭浏览器、Agent 会话过期不停止已接受的后台任务。

### 6.6 时间线、预览与导出

- 镜头剪辑序列支持顺序、入点/出点、播放速度、转场和静音/保留源音频。
- 音轨支持角色配音、旁白、BGM、SFX 与音量/起始时间；字幕轨支持文本、样式、区间和导出格式。
- 预览使用低分辨率代理媒体；最终合成是可重试的导出任务。
- 导出保存项目快照，记录所用 shot/version/asset ID，输出 MP4 与 SRT/VTT；可选封面和项目归档。
- 浏览器端不负责合成超长成片；展示排队、处理、完成、失败和可恢复下载。

### 6.7 项目资产库

- 集中搜索图、视频、音频、字幕、剧本源文件和导出物；按类型、剧集、角色、场景、镜头、生成模型和日期筛选。
- 资产的删除采用引用检查与垃圾回收；被镜头版本或导出快照使用的资产必须先确认影响。
- 项目内复制/引用采用明确语义，避免多项目删除时误删共享文件。

### 6.8 供应商与偏好设置

- 分开配置文本、图像、视频、语音/TTS、ASR 和 embedding 模态的模型端点、模型能力、密钥和默认值。
- 用户/项目选择逻辑模型 profile；服务端 provider registry 将其解析为 adapter 与模型名。
- 支持自定义 OpenAI-compatible URL 只是一种 adapter，不假设所有能力/错误/任务协议都兼容。
- 供应商密钥服务端加密，API 响应从不返回原密钥；日志和错误消息做凭证与签名 URL 脱敏。

## 7. Agent 设计

### 7.1 Agent 职责

| Agent | 输入 | 主要输出 | 可写范围 |
| --- | --- | --- | --- |
| 制作统筹 | 用户目标、项目快照 | 明确计划、下一阶段建议 | 仅通过已授权业务工具 |
| 故事分析 | 原稿、世界观 | 结构化故事信息、缺口和冲突 | analysis draft |
| 剧本编写 | 大纲、风格、角色 | 剧本版本与修改摘要 | script draft |
| 连续性审校 | 当前稿、故事圣经、历史状态 | 带位置证据的 issues | review report |
| 资产提取 | 已接受剧本 | 角色/场景/道具变更草稿 | entity draft |
| 镜头规划 | 分集/场次、目标时长 | 镜头列表、时长与绑定 | storyboard draft |
| Prompt 编译 | 镜头与视觉参考 | 模态专用可编辑 prompt | prompt draft |
| 生成操作员 | 已确认的单项/批次请求 | generation job IDs | 创建异步任务，需用户授权 |

首版不需要每行都实现为单独常驻 Agent；可先将这些能力做成一名统筹 Agent 的受控 workflow/tool。拆分依据是不同的上下文、工具权限、模型成本或单独可测试性。

### 7.2 典型工具

`get_project_context`、`get_script_revision`、`analyze_script`、`propose_script_revision`、`get_readiness_report`、`extract_entities_draft`、`plan_episode_shots`、`save_shot_draft`、`estimate_generation`、`create_generation_batch`、`get_generation_status`、`adopt_asset_version`、`create_export_job`。

所有工具使用 Zod/JSON Schema 输入校验；限制批量条数、媒体尺寸、文本字数和运行时间。模型不得自行传 userId/projectId 作为可信身份，运行上下文从鉴权后的服务端 context 注入。生成和删除工具带 idempotency key；高成本操作采用两段式“预估/确认”。

## 8. 核心领域模型

所有主键建议用 UUID/ULID；所有实体带 `createdAt`、`updatedAt`、`createdBy` 和必要的 `deletedAt`。多租户阶段在业务查询、唯一约束和对象存储 key 上统一带 `workspaceId`。

```text
Workspace 1 ── N Project
Project 1 ── N ScriptRevision
Project 1 ── N Episode 1 ── N Scene 1 ── N Shot
Project 1 ── N Character / Location / Prop
Project 1 ── N Asset 1 ── N AssetVersion
Shot 1 ── N GenerationJob ── N AssetVersion
Project 1 ── N AgentSession 1 ── N AgentMessage
Project/Episode 1 ── N WorkflowRun / ExportJob
```

建议实体：

- `Project`: 名称、简介、题材、状态、制作配置、当前接受的剧本 revision。
- `StoryBible`: 主题、世界规则、关系图、风格和连续性规则的版本化 JSON/子表。
- `SourceDocument`、`SourceChunk`: 原始文档、解析器版本、文本校验和、章节/页码范围。
- `ScriptRevision`: 基于哪个版本、正文/结构化场次、生成来源、作者、状态、接受时间。
- `Episode`、`Scene`: 编号、标题、摘要、目标时长、场景时间和脚本范围。
- `Character`、`CharacterLook`、`Location`、`Prop`: 稳定业务实体，不和生成图片文件等同。
- `Shot`、`ShotRevision`: 镜头结构、引用 ID、时间/顺序、源脚本 revision、状态。
- `Asset`、`AssetVersion`: 文件元数据和具体原始/变体；记录 provider/model/prompt/seed/parent version。
- `GenerationJob`、`GenerationAttempt`: 模态、参数快照、幂等键、provider task ID、状态、重试、成本和错误。
- `Timeline`、`TimelineTrack`、`TimelineClip`、`SubtitleCue`、`ExportJob`: 可序列化编辑状态和导出快照。
- `AgentSession`、`AgentMessage`、`WorkflowRun`、`Approval`: 对话与持久业务任务关联但生命周期分离。
- `AuditEvent`、`OutboxEvent`: 关键修改审计和事务后可靠投递。

项目内修改用 optimistic concurrency（如 `revision`/`version`）；任务和媒体状态使用独立状态机，避免用一个项目 `status` 表示所有进度。

## 9. 任务状态与可靠性

业务工作流：`draft → awaiting_approval → approved → in_progress → completed | needs_attention | cancelled`。拒绝草稿保留记录，不进入已确认数据。

媒体任务：`queued → submitting → provider_queued → running → transferring → succeeded`；任意非终态可转 `cancel_requested`；终态为 `failed | cancelled | expired`。提供商任务成功但媒体下载失败时状态保持 `transferring/needs_attention`，保留 provider URL/任务 ID 供补偿恢复，不新建一次生成任务。

可靠性规则：

1. 以 DB 保存任务真相；前端 SSE 断线后用任务列表/详情补齐状态。
2. 供应商提交请求使用业务幂等键；明确区分“可能提交成功但响应超时”和“确认未提交”，前者先查询/人工确认，不能盲目重复收费。
3. 每个 attempt 有超时、有限次数重试、指数退避和供应商 Retry-After；非幂等请求需明确允许后才能重放。
4. worker 使用租约/心跳/条件更新认领任务；取消是协作式，记录供应商是否支持真正取消。
5. 文件写入临时对象 key，校验文件类型/字节数/探测结果后原子发布 AssetVersion；清理过期临时文件。
6. 错误信息分用户可读原因和受限诊断；不保存密钥、Authorization、完整签名 URL 到日志。
7. 任务并发按项目/用户/供应商配置上限；失败批次可以只重跑失败成员。

## 10. API 草案

统一前缀 `/api/v1`；认证和项目授权由中间件完成。写操作支持 `Idempotency-Key`，支持 revision 的写操作带 `If-Match` 或 `expectedRevision`。

| 资源 | 关键端点 |
| --- | --- |
| 项目 | `GET/POST /projects`、`GET/PATCH/DELETE /projects/:projectId` |
| 故事/剧本 | `POST /projects/:id/sources`、`POST /projects/:id/script/analyze`、`POST /projects/:id/script/drafts`、`POST /script-revisions/:id/accept` |
| 剧集/场次 | `GET/POST /projects/:id/episodes`、`PATCH /episodes/:id`、`GET /episodes/:id/readiness` |
| 角色/场景/道具 | `GET/POST/PATCH /projects/:id/entities/*`、`POST /entities/:id/asset-jobs` |
| 分镜 | `POST /episodes/:id/storyboard-drafts`、`POST /storyboard-drafts/:id/accept`、`PATCH /shots/:id`、`POST /shots/reorder` |
| 生成 | `POST /generation/estimates`、`POST /generation/jobs`、`POST /generation/batches`、`GET /generation/jobs/:id`、`POST /generation/jobs/:id/cancel`、`POST /generation/jobs/:id/retry-transfer` |
| 资产 | `GET /projects/:id/assets`、`GET /assets/:id/versions`、`POST /asset-versions/:id/adopt` |
| 时间线/导出 | `GET/PUT /episodes/:id/timeline`、`POST /episodes/:id/exports`、`GET /exports/:id` |
| Agent | `POST /projects/:id/agent/turns`、`GET /agent/sessions/:id`、`GET /agent/sessions/:id/events`、`POST /approvals/:id/decision` |

SSE 事件用带 `eventId` 和 `createdAt` 的 envelope：`agent.delta`、`agent.tool.started`、`agent.approval.required`、`workflow.stage.changed`、`generation.progress`、`generation.completed`、`generation.failed`。客户端根据 ID 去重，并可从 Last-Event-ID 或资源查询恢复。

## 11. UI 页面和关键交互

- `/projects`: 创建项目、最近项目、制作阶段、失败任务和最近导出。
- `/projects/:id/story`: 结构化剧本编辑器、版本 diff、来源引用、连续性检查与 Agent 协作侧栏。
- `/projects/:id/production`: 生产准备、剧集/场次导航、角色/场景/道具资料库。
- `/projects/:id/episodes/:episodeId`: 分镜表/镜头板/预览/节奏时间线，Agent 与任务面板显示本次计划和进度。
- `/projects/:id/assets`: 可检索资产库和版本比较。
- `/settings/providers`: 服务端模型配置、能力、连接检查和默认 profile。
- `/projects/:id/exports`: 导出任务、格式、质量和下载历史。

工作台允许用户固定当前阶段，不因 AI 自动推进而抢走焦点。Agent 的中间计划、待确认改动和执行中任务分别显示；“完成”只在持久化任务/产物实际完成后显示。失败显示可执行的恢复操作和错误 ID。

## 12. 模型与媒体供应商抽象

- 文本对话通过 `Model` / `ModelProvider` 接入 `@agentic-box/core`。每个 adapter 将内部请求转换为供应商协议、归一化响应/流/用量和错误；声明自身 `modelSettingsPolicy: 'adapter'` 并验证能力。
- 图像、视频、TTS、ASR 是业务层独立端口，因为它们使用异步任务、参考文件和供应商 task ID，不应强行塞进对话 `Model`。
- 统一能力声明：模态、文本/图像/视频/音频输入、参考素材数、首尾帧、宽高比、时长、分辨率、音频输出、异步/同步、取消和 callback/polling。
- adapter 负责请求/响应协议和供应商错误映射；应用负责生成意图、审核、任务持久化、成本策略和资产入库。
- 对 OpenAI-compatible endpoint 做的是协议兼容适配，不假定 provider 行为完全一致；无可用能力时报清楚，不静默删参数。
- BYOK 与平台密钥分清楚；密钥只在服务端运行环境或加密 secret store 中解密使用。

## 13. 安全、隐私与内容治理

- 所有 `/projects/:id` 资源都按成员关系校验，防止 IDOR；后台 Agent 工具继承已授权的 actor/project context。
- 限制上传 MIME、文件大小、视频时长、解码资源和压缩炸弹；用签名上传并在完成后服务端探测。
- 来源小说、用户剧本和参考媒体属于用户数据；提供删除/导出和生命周期规则，默认不将其用于跨用户训练。
- 对版权不明的原文或名人/真实人物参考提供明确的来源记录和生成限制配置；内容审核输出可解释原因与申诉/人工复核入口。
- 日志按 allowlist 记录字段，过滤密钥、认证头、私人 prompt/原文和 signed URL；审计高成本生成、接受版本、导出和删除动作。
- FFmpeg/媒体解析和外部 URL 抓取运行在受限 worker；禁止任意本地路径、SSRF、未授权 URL scheme 和 shell 拼接。

## 14. 可观测性与运营

记录关联链：`requestId → projectId → workflowRunId → agentRunId → generationJobId → providerTaskId → assetVersionId`。统一指标包括各阶段延迟、模型首 token/总时延、工具错误、供应商成功率、排队时长、转存失败、单镜成本、每集成本和导出失败率。敏感内容与密钥不作为 metric label。

管理能力需要查看供应商健康、任务死信/卡住状态、用户可见失败原因、用量与配额、存储增长、任务重放记录和审计 trail。先提供只读诊断与受控重试，避免后台直接编辑生产数据。

## 15. 测试与验收基线

- Domain 单测：状态机、权限、版本冲突、剧本/分镜校验、时长估算、变更影响、资产引用。
- Agent 测试：使用核心 `ScriptedModel` 验证工具 schema、approval、失败、resume、handoff 和流事件；不把外部供应商作为常规 CI 依赖。
- Adapter 契约：请求映射、响应归一化、流结束、取消、超时、速率限制、错误分类、凭证脱敏；真实凭证 smoke test 另行运行。
- Job 集成：任务提交与 outbox 原子性、重复事件幂等、worker 租约超时、重启恢复、下载失败补偿、取消竞态和版本不覆盖。
- API 集成：鉴权/跨项目拒绝、幂等键、revision 冲突、SSE 重连/事件去重和分页。
- E2E：创建项目 → 导入/写剧本 → 接受版本 → 生成并确认分镜 → 单镜图/视频任务 → 采用生成版本 → 时间线导出 → 刷新后任务和产物仍可恢复。
- 发布验收：不把模拟 provider 当作真实生成通过；必须区分可重复 CI、真实供应商 smoke 和目标部署环境验收。

## 16. 分阶段实施

### Phase 0：应用骨架与决策

建立 `apps/` TypeScript 前后端 workspace、运行命令、错误/DTO/schema、配置读取、数据库迁移和 provider secret 抽象。明确第一版部署模式、用户认证、存储和模型预算。验收：根目录 install/build/test 稳定；应用仅从 core 的公开 API 导入；密钥不能进入 client bundle。

### Phase 1：项目、剧本与文本 Agent

完成项目 CRUD、故事圣经、来源导入、剧本结构/版本、Agent 对话流、剧本分析/草拟/差异/确认和基础连续性报告。验收：刷新可恢复版本/会话；AI 草稿未经确认不覆盖正式文本；越权项目测试拒绝。

### Phase 2：角色/场景资产与分镜

完成角色、造型、场景、道具实体；制作准备检查；按场次分镜、手工编辑、版本和 script revision 影响提示。验收：镜头引用实体有效；剧本更新不破坏既有已确认分镜；单场和多场拆分都能校验总时长。

### Phase 3：图像/视频异步任务

完成 capability registry、一个图像 adapter、一个视频 adapter、估价、任务/attempt、outbox/worker、轮询、媒体下载校验、对象存储和资产入库。验收：队列重启后任务可恢复；提交超时不盲目重复生成；传输失败可恢复已有 provider task；批量并发受控。

### Phase 4：时间线与交付

完成镜头候选采用、时间线、字幕/配音/BGM、低清预览和 FFmpeg 导出队列。验收：输出媒体通过探测，可播放；导出记录固定版本；重复提交与中断恢复可控。

### Phase 5：协作和生产化

加入团队邀请/角色权限、配额/账单、审计、系统管理、跨项目资产规则、通知和运维仪表板。按真实使用数据决定是否将 worker/队列拆成独立服务。

## 17. 尚需产品决策

这些选择影响 Phase 0/1，未作决定前应采用括号中的可逆默认值：

1. 首版运行方式：自托管 Web、多用户 SaaS 或本地桌面（默认先做可自托管 Web 的模块化单体）。
2. 身份与协作：仅个人、本地账户或团队 workspace（默认先做个人 workspace，数据模型留 workspace 归属）。
3. 发布范围：真人短剧、漫剧、动态漫画或都支持（默认领域可表达真人/插画两种视觉风格，首版只完成一种成片模板）。
4. 目标视频服务和密钥方式（默认一个文本、一个图像和一个视频 adapter，先支持服务端自配密钥）。
5. 预算上限与付费方式（默认真实生成前展示估价并要求明确触发，不先实现支付系统）。
6. 许可证：根目录自有代码许可与 `packages/agentic/LICENSE` 上游 MIT 代码范围须清晰分开；生成内容和用户原稿使用条款另行定义。

## 18. 当前状态与后续工作

当前实现与验收范围见 [开发计划](development-plan.md)，运行方式见 [剧场工作台说明](../../apps/README.md)。
