# 技能、工作流与画布管理

本文定义目标数据结构、管理入口和运行契约。当前项目已有 `013` 多画布持久化及 `012` 素材模板、技能提审和 Agent 计划。技能页展示目录数据，生产流程路由承载准备度、版本采用及报价等业务动作。以下新增能力待实施并验收。

```mermaid
flowchart LR
  S[技能发布版本] --> G[工作流图]
  C[项目画布修订] --> R[项目运行]
  G --> C
  G --> R
  R --> J[写作或媒体任务]
  J --> A[项目候选]
  A --> P[人工采用]
```

## 1. 共用约定

技能是带类型化输入输出的可复用创作指令。工作流编排节点及依赖，可在项目直接运行或实例化为画布。画布保存项目内的编辑状态、输入引用和布局。三种运行入口共用版本解析、权限、报价、执行和产物回流服务。现有准备度和生产阶段功能仍通过项目生产业务接口调用。

表字段按现有迁移规则使用 `text` 标识、`timestamptz` 时间、`integer` 正数版本及 `jsonb` 结构字段。标识和引用默认非空，表中明确标注可空的字段除外。工作区复合外键校验成员和目录。项目资源引用至少包含工作区、项目和对象 ID。被历史版本或执行记录引用的行保留，用户删除操作按归档处理。所有修改在同一事务中校验 `expectedRevision`、更新修订并写审计。初建修订为 `0`，版本序号从 `1` 起。并发冲突返回 `409` 及当前修订，前端保留用户的未提交编辑。

## 2. 技能管理

| 表 | 字段及约束 |
| --- | --- |
| `story_skills` | 主键 `(workspace_id,id)`，唯一 `(workspace_id,key)`。含 `key`、`name`、`description`、`category`、`source_kind` (`builtin`/`custom`)、`status` (`enabled`/`disabled`/`archived`)、`active_version`（可空）、`revision`、`created_by`、`created_at`、`updated_at`。内置技能按发布包导入并冻结版本，用户可复制为新技能。 |
| `story_skill_versions` | 主键 `(workspace_id,skill_id,version)`。含 `instructions`、`purpose`、`input_schema_json`、`output_schema_json`、`tool_keys_json`、`created_by`、`created_at`、`checksum`。每次保存追加不可变版本。技能发布指针引用本技能版本。工具键只能选业务已注册工具，运行取版本声明、执行上下文及调用人权限的交集。 |
| `story_skill_version_files` | 主键 `(workspace_id,skill_id,version,relative_path)`。含 `object_key`、`sha256`、`size_bytes`、`content_type`，引用技能版本。文件保存于配置的私有存储，本地部署使用数据目录。 |
| `story_skill_favorites` | 主键 `(workspace_id,user_id,skill_id)`，引用同工作区用户与技能。含 `created_at`。 |
| `story_skill_reviews` | 复用 `012` 的审核表。增加可空 `skill_id`、`skill_version`、`decided_at`、`decision_note`，技能版本成对为空或同时存在。扩展为允许工作区审核 `project_id` 为空，主键改为 `(workspace_id,id)`，迁移前对历史记录检查同工作区 ID 唯一性。历史提审记录保留原项目和名称。新技能提审引用确切版本，同一版本最多一条待审核记录。 |

所有者发布、停用、归档或回滚技能。项目编辑者及所有者可创建、保存、预览、提审。审核员或所有者提交审核意见。通过后由所有者显式发布，发布时核对目标版本和依赖。停用阻止新请求引用技能，已确认运行沿用固定版本和实时工具权限。回滚指针只能选本技能已通过审核的版本。成员可搜索分类、查看可用技能及收藏。个人草稿仅作者和管理角色可读。

支持直接编辑指令及导入 `SKILL.md` 和参考文件。预览返回校验结果，确认后全量写入版本和文件清单。限制大小和文件数量，拒绝路径越界及可执行附件。资料内容通过受权文件接口读取。单独调用文本技能走现有项目写作接口，提交 `skillId` 和 `skillVersion`，服务端在 `story_agent_turns` 保存同工作区技能版本引用。画布与工作流通过节点引用版本。两条路径都使用该用途的有效提示词及模型配置，写作输出走现有待审草稿接口。技能正文可指导创作，工具授权由服务端判定。[模型与指令管理](model-and-prompt-management.md)

## 3. 工作流管理

| 表 | 字段及约束 |
| --- | --- |
| `story_workflow_definitions` | 主键 `(workspace_id,id)`，唯一 `(workspace_id,key)`。含 `key`、`name`、`description`、`status` (`enabled`/`disabled`/`archived`)、`active_version`（可空）、`revision`、`created_by`、`created_at`、`updated_at`。 |
| `story_workflow_versions` | 主键 `(workspace_id,workflow_id,version)`。含 `graph_schema_version`、`graph_json`、`inputs_schema_json`、`outputs_schema_json`、`created_by`、`created_at`。每次保存追加版本。发布指针引用同工作流版本。 |
| `story_workflow_skill_refs` | 主键 `(workspace_id,workflow_id,version,node_id)`，含 `skill_id`、`skill_version`。复合外键固定工作流版本和节点使用的技能版本。 |
| `story_workflow_runs` | 主键 `(workspace_id,project_id,id)`。含 `source_kind`、`workflow_id`、`workflow_version`、`canvas_id`、`canvas_revision`（两组来源字段各自成对可空）、`state`、`snapshot_json`、`idempotency_key`、`input_hash`、`created_by`、`created_at`、`updated_at`。每次运行只选工作流或画布一种来源，同项目幂等键唯一。快照含选定节点、依赖、输入版本、模型和提示词来源。 |
| `story_workflow_run_steps` | 主键 `(workspace_id,project_id,run_id,node_id)`。含 `state`、`input_json`、`output_json`（可空）、`error_code`（可空）、`updated_at`，引用所属运行。 |
| `story_workflow_step_attempts` | 主键为步骤主键加 `attempt`。含 `state`、`task_kind`、`task_id`（提交前可空）、`lease_until`（可空）、`error_code`（可空）、`started_at`、`finished_at`（可空）。提交任务由领域服务按运行、节点和尝试号生成业务幂等键。媒体任务和写作结果仍保存在各自业务表。 |

节点按稳定 ID 标识，记录 `type`、`handlerVersion`、参数及输入绑定。连线指定起止节点和端口。首批节点覆盖输入、文本技能、图像、视频、音频、人工确认和输出。注册表声明端口类型、必填、基数、配置和用途。发布及运行前检测重复 ID、端口类型、非法参数、缺失必填输入、环路及依赖状态。工作流只有声明的项目输入槽，实例化时绑定项目对象版本。`story_templates` 继续保存素材模板，`story_agent_plans` 的批准计划如需运行则显式生成可执行图，并经过同一校验和确认。

编辑者保存草稿、预览差异和实例化启用版本。所有者发布、停用、归档及切换历史版本。导入 JSON 创建草稿并报告无法解析的依赖，导出保留逻辑键、精确版本和格式版本。实例化同时创建画布及初始修订，保留工作流版本来源，重复提交按幂等键返回原画布。缺少目标项目输入时保留待绑定状态，运行预检定位节点及端口。

## 4. 画布管理

| 表 | 字段及约束 |
| --- | --- |
| `story_canvases` | 沿用 `(workspace_id,project_id,id)` 与 `revision`。增加 `archived_at`、`created_by`、`updated_by`、`source_workflow_id`、`source_workflow_version`（均可空，来源字段成对）。`nodes_json`、`edges_json` 保留为当前修订的读取投影，和历史修订同事务更新。 |
| `story_canvas_revisions` | 主键 `(workspace_id,project_id,canvas_id,revision)`。含 `name`、`graph_schema_version`、`nodes_json`、`edges_json`、`created_at`、`created_by`（旧迁移快照可空）、`restored_from_revision`（可空）。恢复历史时追加新修订，沿用当前画布 ID。 |
| `story_canvas_node_refs` | 主键为画布修订主键加 `(node_id,port_key,ordinal)`。依引用类型保存实体、分镜镜头或项目文件的稳定 ID 与确定版本。列使用按类型的互斥约束和同项目复合外键。候选输出按运行 ID 与节点 ID 回查。 |
| `story_canvas_view_preferences` | 主键 `(workspace_id,project_id,canvas_id,user_id)`。含 `viewport_json`、`updated_at`，成员级保存缩放、平移等个人视图偏好。 |

正式项目画布支持列表、创建、重命名、复制、归档、恢复、历史和冲突处理。复制保留同项目引用和来源，新画布从初始修订开始。选择节点执行时服务端计算依赖闭包，并在确认页展示将实际运行的节点。持久化保存只校验画布基本结构，允许暂未绑定的编辑状态。发布为工作流时将项目引用映射为输入槽，私有文件和历史任务仅随原项目保留。

沿用 `main` 与既有画布路由。迁移为每张已有画布写入当前版本的历史快照。旧 `[source,target]` 无法确定端口时仅保留历史兼容显示，并在执行前提示编辑者完成端口绑定。现有 20 个活动画布、250 个节点、500 条边的限制沿用。归档释放活动名额，保留历史和运行引用。默认画布保持可从旧入口访问。自动保存出现 `409` 时展示服务器版本并保留本地稿，支持对比后重存或复制为新画布。

## 5. 运行、恢复和产物采用

1. 定义只声明节点所需的模型模态和能力。发起人运行时为节点选择全局模型表中已启用的模型。预检固定来源修订、执行节点、输入、所选模型及技能版本，返回错误位置和可选修复项。需要供应商调用的节点复用报价、配额和确认逻辑。能从已知输入计算的费用在确认前展示。依赖动态输出的付费步骤在输入可用时停在确认点并生成实际报价。未知价格沿用现有报价处理规则。
2. 确认时检查来源快照、权限、额度、有效期和依赖可用性。运行状态为 `awaiting_confirmation`、`queued`、`running`、`awaiting_approval`、`succeeded`、`failed`、`cancelled` 或 `needs_review`。当有待审或待对账步骤时从步骤状态派生对应运行状态。步骤状态额外可为 `blocked`，用于记录上游失败导致无法运行的节点。
3. 执行器按依赖与并发限制认领步骤。进程重启后依据尝试、租约和远程任务 ID 恢复。记有远程任务 ID 时继续查询。提交结果不明时进入对账。失败重试新增尝试并复用成功的上游产物，输入变更需创建新运行。取消停止未发出的步骤并保留已产出的结果及账务记录。
4. 完成后按领域类型新增同项目待审草稿、镜头 Take 或实体候选。采用时检查当前项目权限、目标引用和来源基线。基线过期返回 `409`，保留候选供比较和重新指派。记录运行、步骤、尝试及产物 ID，画布重排和保存新版本不影响既有运行。

## 6. 接口与页面

| 范围 | 接口和交互 |
| --- | --- |
| 技能 | `GET/POST /api/workspace/skills` 列表和创建。`GET/PATCH /api/workspace/skills/:id` 读取详情和修改元数据或状态。`POST /:id/versions` 保存版本，`POST /import/preview` 校验上传包，`POST /import` 以 `multipart/form-data` 提交技能元数据、`SKILL.md` 和参考文件并创建草稿。`POST /:id/versions/:version/reviews` 提审，`PUT /:id/active` 发布或回滚，`PUT/DELETE /:id/favorite` 收藏。审核决定复用现有服务，在技能路由提供 `POST /reviews/:reviewId/decision`。 |
| 工作流 | `GET/POST /api/workspace/workflows` 列表和新建。`GET/PATCH /:id` 详情及状态，`POST /:id/versions` 保存，`PUT /:id/active` 发布或回滚，`POST /validate` 校验草稿。`POST /import` 接受版本化 JSON，`GET /:id/versions/:version/export` 下载指定版本。项目 `POST /api/projects/:projectId/workflow/instantiate` 按选定版本创建画布。 |
| 画布 | 复用 `/api/projects/:projectId/workflow/canvases` 和 `/canvas/:canvasId` 现有列表、创建、读写入口。补 `/history` 读取指定修订，`POST /restore` 恢复历史或解除归档，`POST /duplicate` 复制。删除接口按归档契约过渡。 |
| 运行 | 项目 `/api/projects/:projectId/workflow/runs` 支持 `GET/POST` 查询及创建。创建提交来源、版本、目标节点、输入绑定、本次选型 `nodeModels` 和幂等键。`GET /:runId` 返回步骤及尝试。`POST /:runId/confirm`、`/approve`、`/cancel`、`/retry` 修改运行状态。 |

沿用 `#/skills`、项目画布和模板库入口及正式样式。模板库添加工作流视图，项目画布提供历史和运行详情，技能页按工作区数据展示详情与审核状态。中英文通过当前 `i18next` 资源切换，用户正文按原文字显示。查看、编辑、审核和采用分别按现有角色授权。跨归属资源返回 `404`，同工作区角色不足返回 `403`。结构或输入错误返回 `422` 和节点、字段定位。状态变更和供应商调用使用独立的幂等键。

## 7. 验收

| 范围 | 验收条件 |
| --- | --- |
| 技能 | 通过正式页面创建、上传参考文件、提审、发布、收藏、停用和回滚。使用旧版本的历史运行可回读。无权用户无法读取私有文件或借技能调用额外工具。 |
| 工作流 | 验证编辑、发布、导入导出和实例化。无效端口、环路、缺输入和停用依赖能定位。至少执行一个文本技能接媒体节点的流程，验证报价确认、动态审批、取消与幂等。 |
| 画布 | 覆盖多画布、自动保存、并发冲突、复制、归档恢复及历史恢复。旧画布升级可编辑，未绑定端口时能定位。项目隔离有效，产物沿相同权限回流为候选并可人工采用。 |
| 恢复与部署 | 空库及已有 `012`、`013` 的数据库分别验证迁移。重启后恢复未完成步骤和远程轮询。备份恢复后可读取技能附件、历史计划与候选。 |
| 页面与真实调用 | 在正式工作台桌面和移动端验证中文及英文，核对权限、错误展示和冲突保留。对目标部署配置的文本和媒体执行真实调用，单独记录自动回归与真实调用结果。 |
