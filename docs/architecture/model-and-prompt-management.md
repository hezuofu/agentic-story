# 模型与指令管理详细设计

§1 全局模型表已实施（迁移 019/020 + `backend/src/model-registry.ts`）：`story_model_profiles` / `story_model_profile_versions` 落库，模型清单与默认配置完全由注册表维护（管理 API `POST/PATCH /api/media/models`，仅 workspace owner；`is_default` 每模态唯一），环境参数仅提供供应商连接配置（base URL / API key / 协议路径），不再决定模型清单；启动时仅登记本地确定能力（`seedLocalCapabilities`：本地英语 TTS），`GET /api/media/models` 暴露可选模型与各模态默认，任务入队与报价按「项目所选 profile 当前版本 → 注册表默认」解析，无默认时 503。§1 的管理界面（模型增删/停用/价格配置）与 §2 用户指令仍为待实施设计；写作 Agent 使用内置指令，`story_prompt_versions` 按镜头保存制作提示词。

## 1. 全局模型表

| 表 | 字段与约束 |
| --- | --- |
| `story_model_profiles` | `id text`、`key text`、`display_name text`、`description text NULL`、`modality text`、`status text`、`current_version int`、`revision int`、`created_at timestamptz`、`updated_at timestamptz`。主键 `id`，`key` 全局唯一。`key` 与主输出模态创建后固定。模态为 `text/image/video/audio`，状态为 `enabled/disabled/archived`。 |
| `story_model_profile_versions` | `profile_id text`、`version int`、`connection_key text`、`provider_model_id text`、`schema_version int`、`capabilities_json jsonb`、`defaults_json jsonb`、`price_json jsonb NULL`、`timeout_ms int NULL`、`created_at timestamptz`。主键 `(profile_id,version)`，`profile_id` 引用全局模型。`provider_model_id` 是提交给供应商的准确模型标识。`timeout_ms` 控制单次供应商请求，空值使用适配器默认值。版本不可变，当前版本通过 `(id,current_version)` 复合外键引用。 |

`story_model_profiles` 是全局模型主表。`story_model_profile_versions.profile_id` 引用主表的 `id`，每个模型可保留多个配置版本。两张表均独立于用户、工作区和项目。新增模型启用后，所有登录用户都可选择。技能、工作流和画布只声明所需模态及能力，具体模型由发起人在使用时选择。

所有设计表中，未标注 `NULL` 的字段均非空。持久化修订号和版本号从 1 开始。配置和首个版本同事务创建，当前版本外键可延迟至事务提交。归档保留配置、版本和原键名。

### 供应商连接字段

`connection_key` 引用部署侧注册表。连接包含 `key`、`providerId`、`adapter`、`baseUrl`、`credentialRef`、可选的 `allowedModelIds`。HTTP 连接必填 `baseUrl`。需要鉴权时必填 `credentialRef`，引用服务端环境变量或密钥存储。异步媒体适配器声明 `submitPath`、`pollPath` 及可选 `resultPath`。本地适配器由部署侧注册。更换供应商账户或端点时使用新连接标识，同账户凭据轮换可沿用原标识。业务请求中的 `modelId` 对应模型主表的 `id`，模型选择接口返回名称、模态与能力。

### 能力及输入限制

| 适用范围 | `capabilities_json` 字段 | 类型与规则 |
| --- | --- | --- |
| 通用 | `inputModalities`、`outputModalities`、`features` | 前两项为必填去重枚举数组，取值为 `text/image/video/audio`，输出应包含主模态。`features` 为必填布尔映射，已知键为 `streaming`、`toolCalling`、`structuredOutput`、`seed`，未声明的能力按不可用处理。 |
| 文本 | `text.contextWindowTokens`、`text.maxInputTokens`、`text.maxOutputTokens` | 模态为 `text` 时必填 `text` 对象。已知的上限存正整数，单位为 token。供应商未声明的值省略，各已知单项上限不得超过上下文窗口。请求在能够估算 token 时校验输入和预留输出。 |
| 图片及视频 | `visual.generationModes`、`visual.formats`、`visual.references`、`visual.maxOutputs` | 模态为 `image/video` 时必填 `visual`。`generationModes` 声明 `text_to_image`、`image_to_image`、`text_to_video`、`image_to_video`、`first_last_frame_to_video` 中适用的模式。`formats` 为适配器支持的组合，每项含 `aspectRatio`、`widthPx`、`heightPx`，供应商以规格名选取时增加 `sizeKey`。`maxOutputs` 为单次输出上限。`references` 按 `reference_image/first_frame/last_frame` 声明各输入角色的 `required`、`maxCount`、`mimeTypes`、`maxBytesPerFile`，所有文件大小以字节计。 |
| 视频 | `video.durationSeconds`、`video.fpsOptions`、`video.audioModes` | 模态为 `video` 时必填 `video`。时长限制使用 `{ values: number[] }` 或 `{ min, max, step }`，单位为秒。可选 `fpsOptions` 为支持的每秒帧数。`audioModes` 取 `silent/native_audio`。供应商固定时长或帧率时用单值声明。若限制按规格或生成模式变化，在对应规格或模式内声明，运行时取匹配项。 |
| 音频 | `audio.modes`、`audio.voiceIds`、`audio.languages`、`audio.formats`、`audio.sampleRatesHz`、`audio.maxInputChars`、`audio.maxDurationSeconds` | 模态为 `audio` 时必填 `audio`。`modes` 声明适配器支持的 `tts/sound_effect`。TTS 支持选择声线时声明 `voiceIds`。语言使用语言标签，格式使用 MIME。采样率单位为 Hz，输入长度按 Unicode 字符计，时长单位为秒。仅填写适配器或供应商已知的限制。 |

数组为空、未知上限、可调用能力是不同状态。选择器仅根据已声明的能力匹配。对于未声明的限制，适配器按其已有规则验证，页面不显示估算值。表单随所选模态显示对应字段。

### 默认调用参数及计费

| 配置 | 字段 | 类型与规则 |
| --- | --- | --- |
| 通用参数 | `defaults_json.seed`、`defaults_json.outputCount` | `seed` 为适配器声明范围内的整数，`outputCount` 为正整数且不得超过 `visual.maxOutputs`。仅向支持该字段的适配器传递。 |
| 文本参数 | `maxOutputTokens`、`temperature`、`topP` | 输出 token 上限为正整数并受能力上限约束。`temperature` 按适配器声明范围校验，`topP` 在 `0` 到 `1` 内且须符合适配器规则。 |
| 图像与视频参数 | `generationMode`、`sizeKey` 或 `widthPx` 与 `heightPx`、`durationSeconds`、`fps`、`audioMode` | 按 `visual.formats` 选择规格。时长、帧率和音轨模式仅适用于视频，并校验当前模式与规格的组合。 |
| 音频参数 | `audioMode`、`voiceId`、`language`、`audioFormat`、`sampleRateHz`、`speed` | 按模式与声线校验，语速倍率按适配器声明范围校验。 |
| `price_json` | `currency`、`source`、`effectiveAt`、`rates[]` | `currency` 为三字母币种代码或 `credits`。`source` 保存配置依据，`effectiveAt` 为带时区时间。每条费率含 `metric`、`quantity`、`amount`，可选 `when` 按已声明的模式、规格或音轨条件匹配。`quantity` 为正数，`amount` 用非负十进制字符串存储。 |

费率的 `metric` 取 `input_token/output_token/request/image/video_second/audio_second/input_character`，`quantity` 表示该费率对应的计量单位数量。例如每百万输入 token 和每百万输出 token 是两条费率，各自 `quantity=1000000`。报价按命中费率计算 `用量 × amount / quantity`，适用费率可累加。相同计量项有重叠条件时，发布校验拒绝歧义。`price_json = NULL` 或缺少当前计费模式所需费率表示价格未知。零费率显式填写 `amount: "0"`。

`defaults_json` 的字段均可省略，保存时校验字段类型、模态和适配器支持范围，执行时再次校验合并后的参数与实际输入。计费表、默认值和能力均随模型版本冻结。管理状态 `status` 控制能否选用，连接失败由运行服务反馈。配置变更后，使用现有已知参数作为迁移依据。例如文本适配器当前的 `4096` 输出 token 是调用默认值，供应商上限单独填写。

### 选型与启停

- 写作、技能试用和媒体生成提交本次选择的 `modelId`。工作流和画布运行按需提交 `nodeModels`，以节点 ID 映射至本次所选模型。服务端从全局模型表读取模型及当前版本，按“本次参数 → 所选版本参数默认值 → 适配器参数默认值”合并参数。缺少模型选择或能力不符返回 `422`，模型 ID 不存在返回 `404`，模型停用返回 `409`，连接不可用返回 `503`。写作要求流式和工具调用，媒体须检查实际输入所需能力。
- 系统管理员可停用或归档模型。停用后模型从全局可选列表移除，引用它的未确认报价需要重新报价。已确认任务按固定版本执行。紧急撤销连接时停止该连接上的调用，在途任务转待对账。

## 2. 用户指令与提示词

| 表 | 字段与约束 |
| --- | --- |
| `story_prompt_overrides` | `user_id text`、`id text`、`purpose text`、`active_version int NULL`、`revision int`、`created_at timestamptz`、`updated_at timestamptz`。主键 `(user_id,id)`。`user_id` 引用 `story_users(id)`，`(user_id,purpose)` 唯一。 |
| `story_prompt_override_versions` | `user_id text`、`override_id text`、`version int`、`body text`、`schema_version int`、`based_on_version int NULL`、`created_at timestamptz`。主键 `(user_id,override_id,version)`，复合外键引用同一用户的指令及同一指令的基础版本。`active_version` 经复合外键引用同一指令的版本，空值使用系统默认。 |

每个用途注册系统默认正文、版本和变量白名单。服务端用发起人的 `user_id` 和用途查询个人指令。用户在不同工作区和项目使用同一份配置。正文去除首尾空白后长度为 1 到 12,000 字符，调用前校验实际上下文预算。

- 写作和生成在解析用途默认指令时，优先使用发起人已发布的个人版本，未发布时使用系统默认。媒体请求显式提交的完整提示词或选中的镜头提示词版本优先用于本次生成。现有 `story_prompt_versions` 保存镜头制作内容。
- 每次保存创建不可变草稿版本。发布或回滚显式指定版本，恢复系统默认清空发布指针。新请求读取当前发布版本，运行中的请求使用启动时固定的版本。界面按中英文显示来源与状态，正文及生成语言由指令作者控制。
- 写作覆盖只替换创作指导块。应用始终提供与参考资料隔离、待审草稿和人工采用有关的执行约束。`propose_draft` 校验角色、归属和工具参数，仅写入待审稿。正式采用仍按现有权限和版本条件执行。动态变量用用途白名单做普通文本替换，禁止表达式执行。未知变量或缺少必需输入时返回 `422`。预览仅在服务端渲染模板，不发起模型调用。

## 3. 管理入口与接口

全局模型管理放入系统设置。用户指令放入个人设置。写作、生成、技能与画布或工作流运行表单复用模型选择组件，按模态和能力过滤全局模型表中已启用的模型。界面复用当前样式和 `i18next` 的 `zh-CN/en` 资源。

| 接口 | 契约 |
| --- | --- |
| `GET /api/models` | 所有登录用户可读取全局已启用模型，按模态、能力筛选并分页。返回模型 ID、名称、模态和能力。 |
| `GET/POST /api/admin/models` | 系统管理员可查看全局模型表中各状态的模型并创建模型。创建提交 `key`、`displayName`、`modality`、`config`，返回模型与初始版本。 |
| `GET/PATCH /api/admin/models/:id` | 管理者可读取详情与分页历史。修改提交 `expectedRevision` 和名称、状态或新 `config`，新配置产生新版本。`GET /api/admin/model-connections` 提供可选连接的脱敏信息。 |
| `GET /api/me/prompts`、`GET /api/me/prompts/:purpose` | 查看支持的用途、本人的生效状态、正文及分页版本历史。 |
| `PUT /api/me/prompts/:purpose/draft`、`PUT /api/me/prompts/:purpose/active`、`POST /api/me/prompts/:purpose/preview` | 保存提交 `body`、`basedOnVersion`、`expectedRevision`。激活提交 `version` 或 `null` 及 `expectedRevision`。预览提交正文或版本及样例变量。 |

全局模型管理权限由部署层授予系统管理员。所有登录用户共享启用模型的选择权限。提交写作和生成继续校验现有业务操作权限与额度。个人指令接口以登录用户为唯一归属条件，正文、预览和版本历史仅本人可访问。访问不存在或不属于本人的指令版本返回 `404`。

首次写入用 `expectedRevision=0`。后续修改在事务内比较修订和分配版本。并发修改返回 `409` 及当前修订，前端保留本地输入。模型变更写入全局审计，个人指令变更审计以用户 ID 标识操作者。审计仅记录对象、操作者、前后版本、动作和请求 ID。

## 4. 接入与升级

1. 写作普通和流式入口在 `writing-routes.ts` 共用解析，再调用 `writingTurn()`。运行时固定模型版本、连接、实际参数、最终指令来源与版本以及执行约束版本。成功轮次随 `story_agent_turns` 保存来源快照，失败记录请求及所选版本。
2. 媒体入口共用解析服务。`quotes.ts` 按镜头及模态保存报价明细，固定发起人、模型版本、连接、参数、最终提示词、来源版本、参考版本、计价依据。报价由发起人确认，同时重新检查项目权限、额度、有效期及模型启用状态，按明细幂等建任务。发起人切换模型时重新报价。模型停用后，未确认报价返回 `409` 并要求重新报价。
3. 执行记录可保存 `(model_id,model_version)` 复合外键及执行快照。Worker 按快照提交、查询和自动重试。项目成员按项目权限查看脱敏的模型名称和结果。改用模型时，按本次选择创建新请求。发起人仍由业务记录保存，用于权限校验、额度和审计。
4. 通过新迁移建表。`STORY_TEXT_*`、`STORY_MEDIA_*`、现有媒体模型变量及本地旁白继续为尚未接入选型的旧入口及历史任务提供兼容。接入选型的入口按本次选择执行。旧未确认报价重新计算，旧轮次与任务展示原供应商和模型文本。
5. 项目运行记录引用本次使用的用户指令版本或系统默认版本。共享的项目接口只显示指令来源类型和版本信息，指令正文通过 `/api/me/prompts` 读取。执行所需的最终输入快照按服务端执行数据权限读取。

## 5. 验收清单

| 范围 | 验收条件 |
| --- | --- |
| 数据与升级 | 支持的数据库通过空库与历史库迁移，旧轮次、镜头提示词和任务可读，旧入口通过部署配置兼容运行。 |
| 模型 | 系统管理员完成新增、编辑、停用及归档。不同用户在不同工作区均可读取并选择同一个启用模型。验证普通用户无法修改全局模型表。覆盖文本 token 上限、图视规格组合、视频时长、参考文件、音频声线、费率歧义、零价与未知价区分，以及缺少模型和旧修订。 |
| 指令 | 草稿保存后仍使用已发布版本。发布后，同一用户在不同工作区和项目使用同一用途的个人指令。验证两名用户的配置和历史相互隔离、回滚、恢复系统默认，以及变量错误。 |
| 写作 | 普通及流式调用使用自定义创作指导。越权工具请求被拒绝，草稿仍须人工采用。 |
| 报价与执行 | 多模态报价逐项固定版本，配置修改后已确认任务仍用原快照。验证重启轮询、重复确认、未知价格和撤销连接。 |
| 页面与真实调用 | 正式工作台桌面及移动端完成中英文编辑和冲突恢复。检查 API、审计与日志的脱敏。按部署连接验证实际配置的文本和媒体类型，分别记录自动回归及真实调用。 |
