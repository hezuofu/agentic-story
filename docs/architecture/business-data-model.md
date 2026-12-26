# 短剧平台业务表清单

> 历史领域模型草案。文中关于尚未实现的描述反映早期快照，不代表当前状态；当前表与迁移映射见[系统详细设计](drama-system-detailed-design.md#4-数据模型与版本)。

## 1. 目标与边界

本文按业务域整理短剧平台从来源内容、故事开发到制作、AI 生成和成片交付所需的数据表。本文表名包含逻辑设计，实际数据库以 `apps/db/migrations/` 为准。

数据库基线为 PostgreSQL。关系型数据、版本关系、任务状态与审计元数据保存在数据库；原始文档、图片、音频、视频和导出文件放对象存储，数据库记录 object key、校验和及媒体元数据。主键用 UUID/ULID，时间用 `timestamptz`，可编辑聚合使用 `revision`/`version` 做乐观并发控制。

系统必须同时支持自由创作和小说改编：自由创作无需先建立空书记录；改编项目需要固定书籍及逐章修订来源，原书继续编辑不得改变既有改编输入。

## 2. 总体关系

```text
Workspace ──< WorkspaceMember
    ├──< Book ──< Source / BookVersion / ChapterVersion / BookEntity
    │       └──< StoryProject ──< AdaptationSourceSnapshot
    └──< StoryProject ──< ScriptRevision ──< Episode ──< Scene ──< ShotRevision
                    ├──< StoryBibleRevision / OutlineRevision
                    ├──< ProjectEntity / CharacterLook
                    ├──< Asset ──< AssetVersion
                    ├──< GenerationBatch ──< GenerationJob ──< GenerationAttempt
                    ├──< Timeline ──< Track ──< Clip
                    └──< AgentSession ──< AgentMessage
```

书籍是可复用的来源内容；`StoryProject` 是制作主项目，保存剧本、集、分镜、生成任务和成片。不应该让同一制作项目同时在 `adaptation_projects` 和 `story_projects` 中各有一条互不关联的主记录。建议逐步将现有 `adaptation_projects` 统一为 `story_projects`，或明确由它承担唯一项目主表。

## 3. 身份与工作区

| 表 | 职责 | 阶段 |
|---|---|---|
| `users` | 登录主体、外部身份、显示名、账户状态和偏好。 | 多用户启用时 |
| `workspaces` | 租户与数据归属；个人版也保留逻辑工作区。 | 首版基础 |
| `workspace_members` | 用户与工作区关系、角色及加入/停用状态。 | 团队协作时 |

首版可暂缓邀请和复杂 RBAC，但每个业务写入都要验证 workspace/project 归属，防止仅凭对象 ID 跨空间访问。

## 4. 书籍和来源域

以下 16 张表已经写入 `001_book_schema.sql`：

| 表 | 职责 |
|---|---|
| `books` | 书籍目录、题材、目标格式和 workspace 归属。 |
| `book_sources` | 导入正文、文件或外部来源及解析状态。 |
| `book_source_sections` | 原始来源的卷、章、节、段落及文本位置。 |
| `book_versions` | 全书内容或设定修订、父版本及审核状态。 |
| `book_chapters` | 书籍章节目录。 |
| `book_chapter_versions` | 章节正文修订及所属书籍版本。 |
| `book_characters` | 书籍人物设定、别名、动机和连续性规则。 |
| `book_character_relations` | 书籍人物关系。 |
| `book_world_settings` | 世界观、规则和设定条目。 |
| `book_locations` | 书籍地点设定。 |
| `book_props` | 书籍剧情道具。 |
| `book_story_events` | 剧情事件、因果与章节位置。 |
| `book_analysis_reports` | 结构、人物、连续性和改编适配报告。 |
| `book_analysis_issues` | 报告问题、证据及处理结果。 |
| `adaptation_projects` | 现有改编项目入口；应统一为唯一制作项目主表。 |
| `book_audit_events` | 书籍内容修改审计记录。 |

### 改编来源快照（待补）

| 表 | 职责及约束 |
|---|---|
| `adaptation_source_snapshots` | 记录某制作项目正式采用的书籍版本、采用者/时间、来源摘要和校验值。一个项目可有多个快照；旧剧本始终指向创建时的快照。 |
| `adaptation_source_chapters` | 快照内逐章列出 `book_chapters` 与确切 `book_chapter_versions`，另存顺序和校验值。复合外键保证章节修订属于该书。 |

只保存 `source_book_version_id` 不足以证明改编实际采用了哪些章节修订。被快照引用的版本须禁止普通硬删除；若需在原书删除后继续审计，应将采用的原文固定副本存入不可变存储，而不能只依赖外键。

## 5. 制作项目与故事开发域

| 表 | 职责及主要数据 | 阶段 |
|---|---|---|
| `story_projects` | 唯一制作项目主表：workspace、名称、类型、状态、简介、创建者和并发 revision。可由迁移后的 `adaptation_projects` 替代。 | 首版 |
| `project_settings_revisions` | 画幅、语言、风格、目标集数/时长、渠道、字幕与音频策略的历史配置。 | 需要追溯配置时 |
| `project_source_links` | 项目与书籍快照、独立剧本、创意或其他导入来源的关联及用途。 | 首版 |
| `story_bibles` | 项目故事圣经的稳定身份。 | 首版 |
| `story_bible_revisions` | 主题、世界规则、时间线、风格和连续性约束的不可变修订。 | 首版 |
| `outline_revisions` | 季/部/分集大纲的版本、来源剧本/圣经版本和审核状态。 | 首版 |
| `outline_items` | 大纲层级节点、事件顺序、摘要、钩子和父子关系。 | 首版 |
| `script_revisions` | 全局剧本修订：正文/结构化内容、父版、来源快照/大纲、作者、生成来源及审核/采用状态。 | 首版 |
| `episodes` | 项目集目录：集号、标题、摘要、目标时长、顺序和状态。 | 首版 |
| `episode_script_revisions` | 明确某剧本修订下每集采用的内容快照或结构节点，连接全局剧本版本与逐集编辑。 | 首版 |
| `scenes` | 集内场次：内外景、时地、摘要、脚本范围、顺序和状态。 | 首版 |
| `script_blocks` | 结构化场景标题、动作、对白、旁白和转场块；若编辑器先用版本化 JSON 文档，可暂不建表。 | 按编辑器需要 |
| `story_analysis_reports` | 制作侧剧本的结构、时长与连续性分析，指向确切脚本版本。 | 首版 |
| `story_analysis_issues` | 带来源修订、文本位置和证据的具体问题及处理结果。 | 首版 |
| `story_revision_changes` | 逐项保存 AI/人工变更 diff、接受/拒绝和决策人；仅当 diff 无法可靠重建时必需。 | 逐项审批时 |

书籍章节、剧集、剧本场次是不同业务对象，分别使用 `book_chapters`、`episodes`、`scenes`，通过来源快照和剧本版本建立追踪，不能合并成一个通用 `chapters` 表。剧本草稿不覆盖已采用修订；当前版本用显式指针或采用记录确定，不用最大版本号猜测。

## 6. 制作实体与分镜域

从书籍抽取的人物、地点、道具进入制作项目后应成为项目实体或带来源链接的副本。制作侧修改不得反向改写书籍资料。

| 表 | 职责 | 阶段 |
|---|---|---|
| `project_entities` | 项目级实体稳定 ID、类型、来源书籍实体和状态；若采用分表主键，也可由下方实体表承担。 | 首版 |
| `characters` | 制作角色资料、人物弧线、声线和连续性规则。 | 首版 |
| `character_looks` | 角色服装/年龄阶段/造型身份、描述及当前采用造型。 | 首版 |
| `locations` | 制作地点布局、时段、光线和连续性参考。 | 首版 |
| `props` | 制作道具外观、归属角色、剧情作用和状态。 | 首版 |
| `entity_revisions` | 实体内容历史与来源证据；使用不可变 JSON 修订时可合并。 | 需要比较历史时 |
| `storyboard_revisions` | 一次分镜草稿/确认版本，关联剧集、确切源剧本修订及审核状态。 | 首版 |
| `shots` | 镜头稳定身份、场次/镜号/顺序和时长。 | 首版 |
| `shot_revisions` | 镜头每版的景别、角度、运动、画面动作、表演、对白/声音、prompt、关键帧引用和源剧本版本。 | 首版 |
| `shot_character_refs` | 镜头版本所用角色/造型的多对多关联。 | 首版 |
| `shot_location_refs` | 镜头版本所用制作地点的多对多关联。 | 首版 |
| `shot_prop_refs` | 镜头版本所用道具及道具剧情状态。 | 首版 |
| `continuity_reports` | 剧本/镜头连续性检查运行、输入版本和报告结果。 | 启用检查时 |

镜头修订须固定引用源剧本修订。剧本变化生成影响报告，不静默覆盖已确认分镜。

## 7. 资产和媒体域

| 表 | 职责 | 阶段 |
|---|---|---|
| `assets` | 项目逻辑资产身份、媒体类型/用途、软删除状态；不等同单个文件。 | 首版 |
| `asset_versions` | 不可变文件版本：对象 key、MIME、字节数、校验和、宽高/时长/FPS、生成来源及采用状态。 | 首版 |
| `asset_references` | 资产版本与实体、镜头修订、时间线片段、来源文档或导出的用途关联；删除前用于引用检查。 | 首版 |
| `asset_derivatives` | 缩略图、代理视频、波形、转码等衍生文件与源版本的关系。 | 视频预览时 |
| `asset_permissions` | 跨项目共享资产的授权；不支持共享时不需要。 | 多项目共享时 |

数据库保存私有 object key，不把签名下载 URL 当作永久地址。文件删除需先检查引用并延迟回收对象存储内容。

## 8. 生成、供应商与任务域

全局模型表、用户指令表及按次选型规则见[模型与指令管理设计](model-and-prompt-management.md)。下表保留历史概念命名。

| 表 | 职责 | 阶段 |
|---|---|---|
| `provider_connections` | 供应商连接、加密凭证引用和启用状态；密钥只在服务端解密。 | 首次接入真实模型 |
| `model_profiles` | 逻辑模型、模态/能力、供应商映射、默认参数和可用性。 | 多供应商 |
| `generation_batches` | 用户批量操作范围、总数、并发上限、状态和汇总。 | 批量生成 |
| `generation_jobs` | 一次逻辑生成：目标对象/版本、模态、参数快照、幂等键、状态、取消、成本估算和最终资产版本。 | 首版 |
| `generation_attempts` | 每次供应商调用：provider task ID、重试原因、耗时、错误分类和诊断引用。 | 首版 |
| `provider_events` | 供应商 webhook 收件箱，以外部事件 ID 去重并记录处理状态。仅轮询时可后加。 | 使用回调时 |
| `usage_records` | 实际用量、成本/币种和计量来源；区分预估和实扣。 | 成本报表时 |
| `generation_approvals` | 高成本/超预算生成确认的对象、参数摘要、决策人与时间。 | 启用预算策略时 |

Job 是可恢复任务状态的事实来源；重试新增 attempt，不覆盖失败记录。供应商生成成功与媒体下载、校验、资产入库是不同状态阶段。

## 9. 时间线与交付域

| 表 | 职责 | 阶段 |
|---|---|---|
| `timelines` | 项目/剧集剪辑时间线及 revision。 | 成片阶段 |
| `timeline_tracks` | 视频、对白、旁白、BGM、SFX、字幕轨与混音设置。 | 成片阶段 |
| `timeline_clips` | 轨道素材版本、顺序、源入出点、速度、音量、转场和位置。 | 成片阶段 |
| `subtitle_cues` | 字幕文本、起止时间、说话者、样式和轨道关系。 | 成片阶段 |
| `export_jobs` | 预览/正式导出的状态、参数快照、错误和输出资产版本。 | 成片阶段 |
| `export_inputs` | 固定导出所用 timeline revision、clip、shot revision 与资产版本清单。 | 首版导出 |

排队及已完成导出必须固定输入版本；后续替换镜头不能改变既有导出结果。

## 10. Agent、审批、审计与可靠事件

技能版本、工作流运行和画布修订的物理表以[技能、工作流与画布管理](skill-workflow-canvas-management.md)为准。

| 表 | 职责 | 阶段 |
|---|---|---|
| `agent_sessions` | 关联项目/剧集的持久对话会话；与生成任务生命周期分离。 | Agent 功能 |
| `agent_messages` | 用户、Agent、工具调用/结果及完成状态；不得保存凭证。 | Agent 功能 |
| `workflow_runs` | 可恢复业务编排的输入版本、状态、进度和错误。 | 后台流程 |
| `workflow_steps` | 流程各步骤输入/输出引用、重试和幂等键。 | 长流程时 |
| `approvals` | 需用户确认的操作、对象版本、影响摘要、状态及决策人。 | AI 写入正式内容前 |
| `audit_events` | 跨域关键修改的操作者、动作、对象、请求 ID 和前后摘要。 | 首版关键写入 |
| `outbox_events` | 与业务修改同事务写入的待投递事件及重试状态。 | 异步任务 |
| `inbox_events` | 消费端事件幂等和处理状态；供应商回调也可由 `provider_events` 承担。 | 多 worker/回调时 |
| `notifications` | 任务完成、审批和失败通知投递状态。 | 站内通知时 |

通用 Agent 能力由 `packages/agentic` 提供；以上是短剧应用的持久化业务数据，不属于通用 Agent 核心。

## 11. 首版闭环实施顺序

1. **书籍来源冻结：**现有 16 张表，加 `adaptation_source_snapshots`、`adaptation_source_chapters`；完善跨 workspace/跨书籍复合外键与版本删除约束。
2. **项目和文本生产：**统一项目主表，再完成 `project_source_links`、故事圣经/修订、大纲/节点、剧本修订、剧集、剧集脚本版本、场次和项目侧分析表。
3. **角色与分镜：**项目实体、角色/造型/地点/道具、分镜修订、镜头及修订、镜头实体引用。
4. **真实媒体任务：**资产/版本/引用、供应商与模型配置、generation job/attempt、outbox 和可恢复 worker。
5. **成片交付：**时间线、轨道、片段、字幕、导出任务和固定输入清单。
6. **生产化扩展：**团队成员权限、细化审批、实际用量/计费、回调收件箱、通知、跨项目共享和运维数据。

首版保留 `agent_sessions`/`agent_messages` 可恢复对话（如跨刷新需要）以及 `audit_events` 关键写入审计。完整支付、通知中心和外部队列服务不必作为初始前置条件。

## 12. 现有设计差距与决策

- **项目主表去重：**当前 `adaptation_projects` 与架构中的 `Project`/`story_projects` 有重叠。迁移时选定一个主表并保留 ID 映射，不能双写成两棵项目树。
- **来源版本固定：**必须有改编快照和逐章确切修订清单。若 `book_versions` 不保证包含完整章节修订集合，快照章节映射就是权威来源。
- **复合归属约束：**仅有单列 ID 外键不能阻止跨书引用；跨域关系应以 workspace/book/project/episode 组合外键或等价约束保证同属关系。
- **分析域分开：**`book_analysis_*` 只分析书籍来源；制作剧本分析使用项目侧报告表，分别引用正确的内容版本。
- **实体来源可追溯：**制作人物、地点和道具可从书籍提取，但要保存来源实体引用，修改制作副本不修改原书。
- **媒体和成片尚未实现：**现有迁移没有资产版本、生成任务、时间线、导出和 Agent 持久化表，因此它不能独立支撑从创意到成片的平台闭环。
- **运营范围按需启用：**供应商凭证、实际成本、账号权限、支付/配额属于应用安全和运营域，不要塞进书籍表。

## 13. 删除、版本和归属规则

- 普通删除采用软删除；被快照、镜头、时间线或导出引用的版本不允许硬删除。
- “当前版本”必须是显式采用关系或指针，不能用最高版本号推断。
- 项目、剧集、场次、角色和镜头之间的每次关联都验证 workspace/project 归属；数据库复合外键作为关键边界保护。
- 生成任务、时间线与导出记录具体资产版本，不依赖可变的“当前资产”指针。
- 对象存储清理先检查引用并延迟回收，不能随数据库行删除直接丢失已发布媒体。

## 14. 数据验收

迁移与应用验收至少覆盖：自由创作无需书籍记录；从书籍锁定版本创建改编；改编期间原书更新而旧快照保持不变；跨 workspace/跨书引用被拒绝；草稿可接受或拒绝且不覆盖旧版；失败生成重试保留每次 attempt；worker 重启可恢复任务；被引用资产不能误删；导出固定其输入版本；审计可关联请求和业务对象。

现有 `001_book_schema.sql` 已做嵌入式 PostgreSQL 建表和基础关系验证。本文其余部分是业务表设计，尚未实现或验证为应用闭环。
