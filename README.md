# Agentic Studio

[English](README.en.md)

Agentic Studio 是面向漫剧与短剧团队的自托管制作系统，覆盖从原著改编、分集剧本和分镜，到素材审核、时间线剪辑与 MP4 交付。团队按工作区协作，制作资料按项目和剧集归档，采用记录和导出输入绑定具体版本。

[快速启动](#快速开始) · [部署与运维](#部署与运维) · [验收范围](#验收范围)

## 制作流程与交接

| 制作环节 | 操作 | 交给下一环节的产物 |
| --- | --- | --- |
| 原著与改编 | 导入纯文本或 Markdown，按章节修订，从指定版本创建改编项目。 | 固定的原著版本、章节内容及修订 ID。 |
| 编剧与分镜 | 维护大纲、剧本和制作实体，按剧集拆分并审核镜头。可接入流式写作助理。 | 已采用的剧本和分镜版本。结构修改产生独立草稿，已有时间线保留原引用。 |
| 素材制作 | 按镜头上传参考图、视频和音频，或预览报价并确认生成批次。 | 由审核人员采用的 Take。候选素材保留供对比，重复确认同一报价可复用原批次。 |
| 剪辑与交付 | 从采用的素材建立时间线，调整片段、音轨和字幕，运行交付检查并提交渲染。 | 可播放和下载的 MP4，及可回查的时间线和素材版本。 |

编辑负责制作草稿和维护内容。审核员负责采用剧本、分镜与素材，以及确认生成报价和工作流导出。管理员还负责成员与配额管理。查看者可查看和下载有权访问的项目资料。角色规则由后端执行，项目查询按当前工作区隔离。

项目文件与素材按项目关联，支持 PDF、Office 文档和压缩包等文件，单文件上限为 40 MiB，下载时保留原文件名。本地存储目录可按项目部署环境配置。

## 快速开始

需要 Node.js 22 或更高版本及 npm。媒体处理、视频导出和端到端测试需要 PATH 中有 `ffmpeg` 与 `ffprobe`，也可以通过 `FFMPEG_PATH` 和 `FFPROBE_PATH` 指定。以下命令从仓库根目录运行。

```sh
npm ci
npm run build
npm run migrate -w @agentic-box/theater
```

在仓库外创建一个 UTF-8 文本文件，写入至少 12 个字符的账号密码。按操作系统选用一组命令，将路径改为实际文件位置。

**Windows PowerShell**

```powershell
$env:STORY_ACCOUNT_PASSWORD_FILE = 'C:\private\story-password.txt'
npm run account -w @agentic-box/theater -- owner@example.com
Remove-Item Env:STORY_ACCOUNT_PASSWORD_FILE
npm start -w @agentic-box/theater
```

**macOS / Linux**

```sh
STORY_ACCOUNT_PASSWORD_FILE=/path/to/story-password.txt npm run account -w @agentic-box/theater -- owner@example.com
npm start -w @agentic-box/theater
```

打开 [本地工作台](http://127.0.0.1:4100/login)，使用 `owner@example.com` 和刚设置的密码登录。Express 在同一个地址提供页面、静态资源和 API。

## 部署与运维

| 运行方式 | 数据库 | 文件存储 | 访问方式 |
| --- | --- | --- | --- |
| 本地工作台 | 内嵌 PGlite，启动时自动迁移。 | 本地目录，可指定其他磁盘。 | 默认监听 `127.0.0.1:4100`。 |
| 生产部署 | 由 `DATABASE_URL` 指向 PostgreSQL。 | 持久化本地目录或 S3 兼容对象存储。 | 设置 `NODE_ENV=production`，由 TLS 反向代理接入 HTTPS。 |

| 配置 | 用途 |
| --- | --- |
| `STORY_HOST`、`PORT` | 监听地址和端口，默认 `127.0.0.1:4100`。 |
| `STORY_ORIGIN` | 浏览器实际访问的源地址，用于校验写请求。生产环境要求 HTTPS。 |
| `STORY_DB_DIR` | 内嵌数据库目录，默认 `apps/.tmp/postgres`。同一目录由一个进程独占。 |
| `STORY_MEDIA_DIR` | 本地媒体及项目文件目录，默认 `apps/.tmp/media`。可指向其他磁盘上的目录。 |
| `STORY_TEXT_*` | 写作模型的名称、协议、地址和凭据。 |
| `STORY_MEDIA_*`、`STORY_IMAGE_MODEL`、`STORY_VIDEO_MODEL`、`STORY_AUDIO_MODEL` | 生成供应商及各媒体类型的模型配置。 |

1. **部署前**。准备持久化数据位置，设置反向代理和 `STORY_ORIGIN`，构建应用、应用迁移并创建管理员账号。对既有环境升级时，先做配对备份。
2. **上线检查**。请求 `GET /health` 检查数据库可用性。通过实际访问地址登录，检查项目读取、本地文件上传和下载，再用部署环境的 FFmpeg 导出成片，检查回放、时长、字幕和音画同步。
3. **备份和恢复**。本地嵌入模式停服后使用 `npm run backup -w @agentic-box/theater` 配合目标路径。生产环境在同一停写窗口备份 PostgreSQL 和媒体。在隔离环境成对恢复并校验引用，再验证历史成片和新导出。 [迁移、备份与恢复手册](apps/README.md)

| 排查现象 | 优先检查 |
| --- | --- |
| 本地数据库无法打开 | 确认没有另一实例或管理命令占用同一个 `STORY_DB_DIR`。 |
| 通过代理登录后写入失败 | 检查 `STORY_ORIGIN` 是否与浏览器访问的协议、主机和端口一致。 |
| 交付检查阻断导出 | 检查缺失镜头、待更新素材引用，以及音轨或字幕是否超出时间线。 |
| 渲染任务失败 | 检查 FFmpeg、FFprobe、源素材可读性和渲染目录可用空间。修复后从导出记录重试。 |

## 架构与仓库结构

```mermaid
flowchart LR
    UI[TypeScript 工作台] -->|同源会话与 API| App[Express 应用]
    App --> DB[(PGlite 或 PostgreSQL)]
    App --> Files[(本地目录或 S3)]
    App --> Jobs[生成与导出任务]
    Jobs --> AI[已配置的媒体供应商]
    Jobs --> FFmpeg[FFmpeg 渲染]
    Jobs --> DB
    Jobs --> Files
```

浏览器与 API 共享同源会话。Express 挂载工作台、静态资源与业务路由，后台任务负责媒体生成和成片渲染。数据库保存项目关系、版本和任务状态，文件存储保留素材与成片对象。

| 路径 | 职责 |
| --- | --- |
| [`apps/frontend/src/`](apps/frontend/src/) | 正式工作台的 TypeScript 源码。 |
| [`apps/frontend/public/`](apps/frontend/public/) | 样式与静态素材。 |
| [`apps/backend/src/`](apps/backend/src/) | Express、业务 API、服务与后台任务。 |
| [`apps/db/migrations/`](apps/db/migrations/) | 数据库迁移及升级说明。 |
| [`apps/tests/`](apps/tests/) · [`apps/e2e/`](apps/e2e/) | 服务与 HTTP 测试，以及桌面和移动浏览器回归。 |
| [`packages/agentic/`](packages/agentic/) | `@agentic-box/core`，可复用的 TypeScript 多智能体框架。 |

`@agentic-box/core` 提供工具调用、Agent 交接、流式输出、审批与恢复、会话、追踪和 MCP 接口。应用通过公开 API 使用核心包。模型供应商由应用注入，接入方式和示例见[核心框架 README](packages/agentic/README.md)。

## 开发验证

```sh
npm run build-check
npm test -w @agentic-box/theater
npx playwright install chromium
npm run test:e2e -w @agentic-box/theater
```

`npm test` 运行各 workspace 的测试脚本。`npm run test:core` 运行核心框架的常规测试，`npm run test:sandbox` 运行独立的沙箱测试。部分沙箱用例需要 POSIX 环境或 Docker。独立 PostgreSQL 和真实模型供应商的验收配置见[工作台运行手册](apps/README.md)。

## 验收范围

| 环境或能力 | 范围 |
| --- | --- |
| 默认本地回归 | 桌面和移动浏览器覆盖登录、工作区隔离、任意项目文件落盘、分镜和 Take 采用、从时间线生成并下载可播放 MP4。 |
| 外部依赖验收 | 独立 PostgreSQL 并发、真实供应商的生成与失败恢复、目标 S3 桶及空缓存恢复、部署环境的渲染与回放，需按对应环境单独验收。 |
| 后续能力 | 无限画布已支持服务端持久化、双轨双向回流、节点级运行/Take 历史与人工批准的画布 Agent 提案（本地确定性执行、0 积分）；技能目录、社区作品/投稿、模板与积分商品/流水已作为业务示例数据落库并接入同源 API；积分包购买与订阅下单写真实订单与流水（开发模拟支付通道，余额严格对账）；真实支付渠道、大画布工程能力、真实供应商生成、互动漫剧与多平台发行另有研发计划。 |

功能进度与各环境验收标准以[开发计划](docs/architecture/development-plan.md)为准。

## 项目文档

- [漫剧与短剧平台系统详细设计](docs/architecture/drama-system-detailed-design.md)
- [业务数据模型](docs/architecture/business-data-model.md)
- [开发计划与验收记录](docs/architecture/development-plan.md)
