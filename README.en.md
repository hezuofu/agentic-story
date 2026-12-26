# Agentic Studio

[简体中文](README.md)

Agentic Studio is a self-hosted production system for comic drama and short-form drama teams. It covers source adaptation, episode scripts, storyboards, asset review, timeline editing, and MP4 delivery. Teams collaborate in workspaces, organize production materials by project and episode, and track the exact versions used for approval and export.

[Quick start](#quick-start) · [Deployment and operations](#deployment-and-operations) · [Acceptance scope](#acceptance-scope)

## Production Workflow and Handoffs

| Stage | Work | Handoff |
| --- | --- | --- |
| Source and adaptation | Import plain text or Markdown, revise chapters, and create an adaptation project from a selected version. | A fixed source version, including chapter content and revision IDs. |
| Writing and storyboards | Maintain outlines, scripts, and production entities, then break episodes into shots for review. A streaming writing assistant is available with a configured text model. | Approved script and storyboard versions. Structural edits create separate drafts and existing timelines retain their original references. |
| Asset production | Upload shot references, clips, and audio, or preview a quote and confirm a generation batch. | Shot takes approved by a reviewer. Candidate takes remain available for comparison. Reconfirming a quote can return the same batch. |
| Editing and delivery | Build a timeline from approved assets, adjust clips, audio, and subtitles, then run delivery checks and request a render. | A playable, downloadable MP4 with a record of its timeline and asset versions. |

Editors prepare drafts and maintain production content. Reviewers approve scripts, storyboards, and assets and can confirm quotes and submit workflow exports. Workspace owners also manage members and quotas. Viewers can read and download project materials they can access. The backend enforces roles and scopes project queries to the active workspace.

Project files and media are associated with a project. Files such as PDFs, Office documents, and archives have a 40 MiB limit per file and retain their original filenames on download. The local storage directory can be configured for each deployment.

## Quick Start

You need Node.js 22 or later and npm. Media processing, video exports, and end-to-end tests require `ffmpeg` and `ffprobe` on `PATH`. To use binaries elsewhere, set `FFMPEG_PATH` and `FFPROBE_PATH`. Run these commands from the repository root.

```sh
npm ci
npm run build
npm run migrate -w @agentic-box/theater
```

Create a UTF-8 text file outside the repository containing a password of at least 12 characters. Use the commands for your operating system and replace the example path with the actual password file path.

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

Open the [local workbench](http://127.0.0.1:4100/login) and sign in with `owner@example.com` and the password you set. Express serves the UI, static assets, and API from the same origin.

## Deployment and Operations

| Mode | Database | File storage | Access |
| --- | --- | --- | --- |
| Local workbench | Embedded PGlite with startup migrations. | A configurable local directory, including on another drive. | Listens on `127.0.0.1:4100` by default. |
| Production | PostgreSQL configured through `DATABASE_URL`. | A persistent local directory or S3-compatible object storage. | Set `NODE_ENV=production` and serve HTTPS through a TLS reverse proxy. |

| Setting | Purpose |
| --- | --- |
| `STORY_HOST`, `PORT` | Listen address and port. Defaults to `127.0.0.1:4100`. |
| `STORY_ORIGIN` | Browser-facing origin used to validate write requests. Production requires HTTPS. |
| `STORY_DB_DIR` | Embedded database directory. Defaults to `apps/.tmp/postgres`. One process can use a directory at a time. |
| `STORY_MEDIA_DIR` | Directory for local media and project files. Defaults to `apps/.tmp/media` and can point to another drive. |
| `STORY_TEXT_*` | Writing model name, protocol, endpoint, and credentials. |
| `STORY_MEDIA_*`, `STORY_IMAGE_MODEL`, `STORY_VIDEO_MODEL`, `STORY_AUDIO_MODEL` | Generation provider and the model for each media type. |

1. **Prepare the deployment.** Provision persistent storage and set up the reverse proxy and `STORY_ORIGIN`. Build the application, apply migrations, and create a workspace owner. Take paired backups before upgrading an existing deployment.
2. **Verify the deployment.** Request `GET /health` to check database availability. Sign in through the public URL, check project access and file upload and download, then render with the deployment's FFmpeg installation. Verify playback, duration, subtitle timing, and audio/video sync.
3. **Back up and restore.** Stop the embedded application before running `npm run backup -w @agentic-box/theater` with a destination path. In production, back up PostgreSQL and media in the same write-free window. Restore them together in an isolated environment, verify media references, then check playback and a new export. [Migration, backup, and recovery guide (Chinese)](apps/README.md)

| Symptom | First checks |
| --- | --- |
| Embedded database fails to open | Check whether another app instance or administration command is using the same `STORY_DB_DIR`. |
| Writes fail after signing in through the proxy | Confirm that `STORY_ORIGIN` matches the browser URL's scheme, host, and port. |
| Delivery checks block export | Check for missing shots, asset references requiring updates, and audio or subtitles outside timeline bounds. |
| A render job fails | Check FFmpeg, FFprobe, source media access, and available space for render files. Retry from the export record after fixing the cause. |

## Architecture and Repository Layout

```mermaid
flowchart LR
    UI[TypeScript workbench] -->|Same-origin session and API| App[Express application]
    App --> DB[(PGlite or PostgreSQL)]
    App --> Files[(Local filesystem or S3)]
    App --> Jobs[Generation and export jobs]
    Jobs --> AI[Configured media provider]
    Jobs --> FFmpeg[FFmpeg rendering]
    Jobs --> DB
    Jobs --> Files
```

The UI and API share a same-origin session. Express serves the workbench, static assets, and application routes. Background jobs handle media generation and rendering. The database stores project relationships, versions, and job status, while file storage holds media and rendered deliverables.

| Path | Responsibility |
| --- | --- |
| [`apps/frontend/src/`](apps/frontend/src/) | TypeScript source for the production workbench. |
| [`apps/frontend/public/`](apps/frontend/public/) | Stylesheets and static assets. |
| [`apps/backend/src/`](apps/backend/src/) | Express, application APIs, services, and background jobs. |
| [`apps/db/migrations/`](apps/db/migrations/) | Database migrations and upgrade notes. |
| [`apps/tests/`](apps/tests/) · [`apps/e2e/`](apps/e2e/) | Service and HTTP tests, plus desktop and mobile browser regressions. |
| [`packages/agentic/`](packages/agentic/) | `@agentic-box/core`, the reusable TypeScript multi-agent framework. |

`@agentic-box/core` provides tool calling, agent handoffs, streaming, approvals and resumption, sessions, tracing, and MCP interfaces. Applications use its public exports and supply their own model providers. See the adapter guidance and integration example in the [core framework README](packages/agentic/README.md).

## Development and Verification

```sh
npm run build-check
npm test -w @agentic-box/theater
npx playwright install chromium
npm run test:e2e -w @agentic-box/theater
```

`npm test` runs the test scripts across workspaces. `npm run test:core` runs the standard core tests, and `npm run test:sandbox` runs the dedicated sandbox tests. Some sandbox tests require POSIX or Docker. See the [workbench operations guide (Chinese)](apps/README.md) for testing against standalone PostgreSQL and live model providers.

## Acceptance Scope

| Environment or capability | Scope |
| --- | --- |
| Default local regression suite | Desktop and mobile browsers cover sign-in, workspace isolation, local storage of arbitrary project files, storyboard and take approval, and rendering and downloading a playable MP4 from a timeline. |
| Deployment-specific acceptance | Standalone PostgreSQL concurrency, live provider generation and failure recovery, the target S3 bucket and empty-cache recovery, and deployed rendering and playback require checks in their respective environments. |
| Planned capabilities | Infinite-canvas nodes currently live in frontend state. Server-side persistence and multi-platform distribution are planned. |

See the [development plan (Chinese)](docs/architecture/development-plan.md) for implementation status and acceptance criteria by environment.

## Project Documentation

- [Comic and Short-Drama System Design (Chinese)](docs/architecture/drama-system-detailed-design.md)
- [Domain Data Model (Chinese)](docs/architecture/business-data-model.md)
- [Development Plan and Acceptance Records (Chinese)](docs/architecture/development-plan.md)
