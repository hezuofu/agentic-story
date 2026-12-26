# 剧场工作台

平台架构、制作链路与验收标准见[漫剧与短剧平台系统详细设计](../docs/architecture/drama-system-detailed-design.md)。本文维护运行与部署操作。

开发环境默认使用 PGlite，在进程内运行 PostgreSQL，数据存放于 `apps/.tmp/postgres`。`STORY_DB_DIR` 可指定其他目录。工作台启动时自动应用迁移。同一个数据目录由一个进程独占，使用账号管理命令时先停止工作台。

剧场 workspace 位于 `apps/`，包名 `@agentic-box/theater` 不变。旧工作目录升级时，停掉仍使用 `apps/story` 的进程，保留原 `.tmp` 下的数据库与媒体，并更新指向旧目录的 `STORY_DB_DIR`、`STORY_MEDIA_DIR` 和自定义启动命令。直接启动的入口是 `apps/backend/dist/server.js`。

`frontend/src/` 直接存放唯一的 TypeScript 页面源码，`frontend/public/` 直接存放样式和素材。`backend/src/` 中的 `app-shell.ts` 托管工作台并重定向旧页面地址，`system-pages.ts` 仅处理登录和错误，`*-routes.ts` 承载 HTTP 接口，业务规则和任务仍放在对应服务模块。Express 同源提供 `/`、`/app.css`、`/assets/`、`/static/` 和 `/api/`；历史写入及媒体下载地址仍由既有处理器接收。浏览器和未来的桌面外壳使用同一个工作台入口。

数据库迁移放在 `db/migrations/`，接口与服务测试放在 `tests/`，桌面和移动浏览器流程放在 `e2e/`，均连接同一 `createApp()`。两端独立编译到各自的 `dist/`，生成目录不是源码。设计参考、快照与压缩备份均不参与构建或托管。

```powershell
npm install
npm run build -w @agentic-box/theater
$env:STORY_ACCOUNT_PASSWORD_FILE = 'C:\private\story-password.txt'
npm run migrate -w @agentic-box/theater
npm run account -w @agentic-box/theater -- owner@example.com
Remove-Item Env:STORY_ACCOUNT_PASSWORD_FILE
npm start -w @agentic-box/theater
```

密码文件应位于仓库外，内容为至少 12 个字符的密码。默认地址为 `http://127.0.0.1:4100`。如调整 `PORT` 或绑定 `STORY_HOST`，可用 `STORY_ORIGIN` 声明浏览器实际使用的同源地址。

工作台支持简体中文和英文。可在登录页、账号菜单或「设置 → 界面语言」切换。默认使用简体中文，浏览器保存当前选择，切换时会重新加载页面。前端界面文案由 `frontend/src/messages.ts` 中的 i18next 资源管理。项目名称、剧本、提示词和字幕等制作内容按原文显示。

生产提供 `DATABASE_URL`、`NODE_ENV=production` 和 HTTPS `STORY_ORIGIN`，通过 TLS 反向代理暴露应用。设置好数据库及代理后，先用账号命令创建个人工作区。已有书籍库的升级见 [迁移说明](db/migrations/README.md)。

浏览器会话通过 HttpOnly Cookie 鉴权。`GET /api/projects` 列出当前工作区的项目，`GET /api/projects/:id` 查询项目，`POST /api/projects` 接受 JSON `name` 并写入审计。写请求携带与 `STORY_ORIGIN` 一致的 `Origin`。

书库支持粘贴纯文本或 Markdown 原文、查看章节与版本、保存章节修订、采用旧版本，以及从当前版本创建改编。章节结构报告在本地计算。旧改编如果没有真实的逐章修订记录，工作台标记为无快照。

API 位于 `/api/books`。导入接受 `title` 和 `text`。章节修订提交至 `/:id/chapters/:chapter`，接受当前版本 `expected` 与新正文 `content`。`/:id/adopt` 接受目标 `version` 和旧的 `expected`。`/:id/adapt` 接受 `version`、`name` 和请求 UUID `key`，相同参数和 `key` 的重试返回同一项目。项目详情的 `source` 包含冻结的章节内容与修订 ID。

写作工作台支持剧本导入、故事圣经、大纲、剧本草稿及人工采用。配置 `STORY_TEXT_MODEL`、`STORY_TEXT_PROTOCOL`（`compatible` 或 `anthropic`）、`STORY_TEXT_BASE_URL` 和 `STORY_TEXT_API_KEY` 后可使用写作助理。`POST /api/projects/:id/writing/chat` 接受 `message`，`stream: true` 返回 NDJSON 的 `delta`、`done` 或 `error`。页面刷新会恢复已提交的对话。写作工具只能提交待审核稿件。

项目的制作页面支持新建剧集、维护制作实体、按剧本场次拆分和调整镜头。当前分镜由用户显式采用，重复拆分生成独立版本。编辑器支持编辑场次和镜头的结构化 JSON。

在分集页，可在场次末尾新增镜头、在场内上下移动镜头，或确认后移除镜头。每次操作生成独立草稿，场次至少保留一镜，分镜最多 250 镜。结构草稿（包括提交结构化 JSON）不会按镜头编号继承已采用素材、候选或生成任务。原版记录和已有时间线保持不变；采用草稿后，可重新为镜头选择素材，并在时间线页面显式更新画面轨。

媒体与成片需要 `ffmpeg` 和 `ffprobe` 在 PATH 中，也可设置 `FFMPEG_PATH`、`FFPROBE_PATH`。上传和生成素材保存在 `STORY_MEDIA_DIR`，本地默认 `apps/.tmp/media`。 项目文件页 `/projects/:projectId/files` 还支持把 Markdown、PDF、Office 文档、压缩包等任意文件存入同一目录（单件仍限 40 MiB），文件名、MIME、大小和 SHA-256 键写入数据库，下载时保留原文件名。查看者只能读取，编辑者及管理员可上传和删除。生成设置包括 `STORY_MEDIA_BASE_URL`、`STORY_MEDIA_API_KEY`、`STORY_IMAGE_MODEL`、`STORY_VIDEO_MODEL`、`STORY_AUDIO_MODEL`。Agnes Video 2.5 Flash 的文生视频模式设置 `STORY_VIDEO_PROTOCOL=agnes` 和 `STORY_VIDEO_MODEL=agnes-video-2.5-flash`。远程结果另有下载域名时通过 `STORY_MEDIA_RESULT_HOSTS` 配置。`STORY_MEDIA_DAILY_LIMIT` 默认每天每工作区 8 次供应商调用。

### S3 兼容媒体存储

默认仍使用本地目录。设置 `STORY_S3_BUCKET` 切换到已创建的私有桶；`STORY_S3_PREFIX` 默认 `story-media`，`STORY_S3_REGION` 默认取 `AWS_REGION`，否则为 `us-east-1`。AWS S3 可省略 `STORY_S3_ENDPOINT`；兼容服务设置 HTTPS 端点并使用路径式访问，HTTP 仅供本机回环测试。应用使用 AWS SDK 默认凭据链，生产优先使用工作负载身份，仅授予目标前缀的 `GetObject` 和 `PutObject`。

切换前停应用和任务进程，保留本地媒体与数据库备份。配置目标桶，保持 `STORY_MEDIA_DIR` 指向旧目录，构建后从仓库根目录运行 `node apps/backend/dist/admin.js media-migrate-s3`。迁移校验文件内容，不改变数据库键，也不会删除源文件；中途失败可按同一配置重跑。重启后用干净缓存核对旧素材和成片，再开放写入。切换后新增媒体只保证存在于桶中；恢复本地模式前须另行把新增对象按原键回填。

`STORY_S3_CACHE_DIR` 默认 `apps/.tmp/s3-cache`，按端点、区域、桶和前缀隔离。生成参考图、ZIP 和 FFmpeg 都需要本地文件，单件上限 40 MiB；缓存总量不自动淘汰，需监控磁盘并留出成片临时空间。只在所有使用该缓存的进程停止后清理缓存。S3 模式禁止使用仅覆盖本地媒体的嵌入式备份命令；数据库和对象桶应分别备份，并成对验证恢复。

用专用测试桶运行 `STORY_TEST_S3=1` 模式：配置桶与区域（兼容服务还须配置端点），并显式设置 `STORY_TEST_S3_PREFIX`。测试不回退到应用的 `STORY_S3_PREFIX`；测试身份只应能读写专用前缀。在 PowerShell 设置 `$env:STORY_TEST_S3 = '1'` 后执行 `npm run test:e2e -w @agentic-box/theater -- e2e/production.spec.ts`，结束后清除测试变量。用例在独立的 `e2e-` 子前缀中覆盖素材、成片、迁移重跑及空缓存回读；测试数据由本地夹具生成，不请求真实模型。按测试桶生命周期策略或运维流程清理测试对象。

设置 `STORY_LOCAL_ENGLISH_TTS=1` 可使用带 `flite` 滤镜的 FFmpeg 生成英文旁白。配置远程音频模型后，音频任务走远程适配器。

首页可导入剧本或按创作构想生成草稿。创作参数包含风格、画幅和集数。导入多集剧本时，`第 1 集：标题` 或 `Episode 1: Title` 这样的行会分出对应的分集草稿。剧本大纲内可以切换分集、修改草稿和确认版本。管理员可在项目概览设置工作区精选。

在资产库将上传图片绑定为角色、场景、道具或造型的候选，审核后采用。分集视频中拆分及编辑分镜，采用分镜后可单镜或批量提交生成、重试并采用产物。支持参考图的供应商适配器会收到任务提交时已经采用的素材文件。通用 HTTP 适配器可用 `STORY_IMAGE_REFERENCE_FIELD` 或 `STORY_VIDEO_REFERENCE_FIELD` 指定对方接收 data URL 数组的 JSON 字段。

首次从已采用的镜头创建时间线时，优先使用视频，其次使用参考图；已采用的独立镜头音频按镜头起点排列，长音频在镜头边界截断，短音频结束后留白。更新轨道默认只更新画面，保留音频和字幕。勾选「用镜头音频替换现有音轨」可将整条音频轨重新按分镜排布，原时间线及其导出不变。没有已采用镜头音频时，不允许用空轨替换。预览和最终 MP4 按项目画幅输出。

本地预览可设置 `STORY_DEV_LOGIN=1`，使用 `studio@localhost.test` / `AgenticStory2026` 登录独立的开发工作区。该选项仅允许本机回环地址、嵌入式数据库和非生产环境。

工作台的顶部导航进入项目、书库和工作区，主题按钮保存当前浏览器的明暗偏好。项目功能栏的「发行与本地化」列出已完成的成片导出，可以回到时间线观看该版本，或下载对应的 MP4 和 WebVTT。多语言制作及渠道发布排期见 [研发计划](../docs/architecture/development-plan.md#多平台与全球发行排期)。

短剧工作台按「剧本大纲 → 资产库 → 分集视频」推进。资产库按人物、地点、道具和造型筛选，候选图片经采用才成为当前资产。进入分集后，先采用分镜，再勾选或全选镜头提交已配置的媒体生成任务。所有镜头采用画面后，可创建时间线；已有时间线时，分集页的预览和 MP4 导出均使用当前保存的剪辑，不会重新导入镜头。需要同步镜头画面时，在时间线页显式更新画面轨。

分集页支持直接下载镜头素材，或用「批量下载已采用素材」下载 ZIP。ZIP 按镜头编号分目录，仅含当前已采用分镜里的已采用图片、视频和音频，不含候选版本或时间线成片。

镜头缩略图和「查看版本」可打开审片窗口。窗口内可切换同一镜头、同一媒体类型的已采用版本和生成候选，播放视频或音频、下载当前素材；有审核权限时可直接采用候选。

已采用分镜中的每个镜头都可单独上传参考图、视频和音频（单文件上限 40 MiB）。上传者需有编辑权限，文件先进入该镜头的候选列表，不改变当前素材。审核通过后才会进入镜头下载包或后续导入的时间线；切换分镜版本后，上传候选仍归原版本。

时间线支持画面重排、裁剪、音频定位与音量、字幕，以及 360×640 预览和 720×1280 MP4 导出。导出任务固定输入版本。前台可到时间线页刷新查看状态，失败后重试，完成后播放或下载。其他成员先保存时，本页仍保留未保存的修改，可以在新标签页打开最新时间线核对并重新应用。

工作区支持添加已有账号。管理员管理成员和配额，编辑可创建内容和草稿，审核员可采用或拒绝稿件和分镜，查看者只读。成员可切换到已加入的工作区，并在工作区页查看生成、导出和待审核通知。

嵌入式备份包含数据库和媒体。先停工作台，然后在现有目录下指定两个尚未创建的新路径。

```powershell
npm run backup -w @agentic-box/theater -- C:\story-backups\backup-01
npm run restore -w @agentic-box/theater -- C:\story-backups\backup-01 C:\story-backups\restored-01
$env:STORY_DB_DIR = 'C:\story-backups\restored-01\database'
$env:STORY_MEDIA_DIR = 'C:\story-backups\restored-01\media'
npm start -w @agentic-box/theater
```

### 部署备份恢复演练

1. 暂停应用写入和任务进程。在同一停写窗口内，用 `pg_dump -Fc` 备份 PostgreSQL，并保存媒体目录快照或复制 S3 专用前缀下的对象。记录配对的数据库备份和媒体快照标识。
2. 用 `pg_restore --exit-on-error` 将备份恢复到独立空库，同时将媒体恢复到隔离目录或 S3 测试前缀，保留原存储键。设置恢复环境的 `DATABASE_URL` 和媒体配置。使用 S3 时将 `STORY_S3_CACHE_DIR` 指向空目录。
3. 构建后从仓库根目录运行 `node apps/backend/dist/admin.js media-verify-restore`。命令检查数据库引用的全部独立媒体对象和成功导出的成片，遇到缺失、不可读或内容不一致时返回非零退出码。S3 模式从桶中流式读取并校验，不命中也不填充本地缓存；下一步仍须用空缓存验证应用实际播放和导出。
4. 启动恢复环境，用测试账号打开历史成片，检查实际回放、字幕和下载。用部署环境的 FFmpeg 导出一份成片，核对时长、音轨定位及字幕时间点，再实测失败后的重试。

```powershell
npm test -w @agentic-box/theater
npx playwright install chromium
npm run test:e2e -w @agentic-box/theater
```

设置 `STORY_TEST_POSTGRES` 可同时在独立测试 PostgreSQL 中验证迁移、并发时间线保存及末次生成额度竞争，测试会创建并清理独立 schema。

验收真实写作供应商时，先按上文设置 `STORY_TEXT_*`，再运行：

```powershell
$env:STORY_TEST_LIVE_WRITING = '1'
npm test -w @agentic-box/theater -- tests/writing-live.test.ts
Remove-Item Env:STORY_TEST_LIVE_WRITING
```

选用一种已配置的文本模型运行即可；`compatible` 已用 Agnes 验证，`anthropic` 默认由协议和取消回归覆盖。此测试会发起真实模型请求（可能计费），只发送固定测试文本，使用隔离的内存数据库，检查流式回复、工具生成的待审核稿件和历史恢复。常规测试默认跳过此项。

验收真实媒体失败恢复时，先设置 `STORY_MEDIA_*` 和 `STORY_IMAGE_MODEL`，再设置 `$env:STORY_TEST_LIVE_MEDIA = '1'` 并运行 `npm test -w @agentic-box/theater -- tests/media-live.test.ts`。该测试要求供应商拒绝未认证请求；随后使用正常凭据重试同一任务，生成一张图片并用 FFprobe 验证。请求可能计费，结束后清除测试开关。
## 数据库升级

表约束、历史数据保留规则与部署核对事项见[制作数据完整性与升级](../docs/architecture/schema-integrity.md)。
