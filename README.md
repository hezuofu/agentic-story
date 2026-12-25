# agentic-studio

This repository uses npm workspaces:

- [`packages/agentic`](packages/agentic): the reusable `@agentic-box/core` framework.
- [`agentic-java`](agentic-java): standalone Java 17/Maven port of the agent runtime; see its compatibility matrix.
- [`apps`](apps): the `@agentic-box/theater` application workspace, including its frontend, backend, and database migrations.

The theater's [unified comic and short-drama system design](docs/architecture/drama-system-detailed-design.md) documents the production workflow, architecture, and release criteria.

The theater has one maintained workbench: TypeScript lives directly in `apps/frontend/src/`, with styles and assets directly in `apps/frontend/public/`. Server code, migrations, and regressions live in `apps/backend/src/`, `apps/db/migrations/`, and `apps/tests/` plus `apps/e2e/`, respectively. See the [theater workspace layout](apps/README.md) for entry points and compatibility routing.

Applications depend on the core through its public exports; the core does not
depend on application code. Install once from the repository root with `npm ci`.

`@agentic-box/core` is a TypeScript agent framework with no dependencies on
OpenAI packages. It retains tool calling, handoffs, agent-as-tool composition,
streaming, guardrails, approvals and resume, sessions, tracing, MCP, and sandbox
interfaces. The core does not ship or register a model provider.

## Model Providers

An adapter can use a vendor API, a third-party SDK, or a local model server.
Implement `Model.getResponse()` and `Model.getStreamedResponse()` to translate
the framework's `ModelRequest`, `ModelResponse`, and `StreamEvent` types. Set
`modelSettingsPolicy: 'adapter'` in new adapters to manage provider-specific
settings without the runner applying legacy GPT defaults or removing settings.
Provider-hosted tools, native structured output, and token-level streaming depend
on the adapter and model. Adapters should report unsupported requests explicitly.

Pass a `Model` directly to an `Agent`, or configure a `ModelProvider` on the
`Runner` to resolve model names. One provider can route to different backends in
the same run. `setDefaultModelProvider` sets an optional application-wide
fallback. Zod is an optional peer dependency for callers that supply Zod schemas.

```ts
import { Agent, Runner, type ModelProvider } from '@agentic-box/core';
import { localModel, remoteModel } from './my-model-adapters.js';

const modelProvider: ModelProvider = {
  getModel(name) {
    switch (name) {
      case undefined:
      case '':
      case 'local/reasoner':
        return localModel;
      case 'remote/writer':
        return remoteModel;
      default:
        throw new Error(`Unknown model: ${name}`);
    }
  },
};

const writer = new Agent({ name: 'Writer', model: 'remote/writer' });
const coordinator = new Agent({ name: 'Coordinator', handoffs: [writer] });
const runner = new Runner({ modelProvider, model: 'local/reasoner' });
const result = await runner.run(coordinator, 'Draft the report.');
```

## Development

Run `npm run build-check`, `npm run build`, and `npm test` from the repository
root. To target the core workspace directly, use
`npm run build --workspace @agentic-box/core`. Arguments for a filtered core
test can be passed with `npm test --workspace @agentic-box/core -- <filter>`.

- `npm run test:core` runs the suite without the dedicated sandbox test files.
- `npm run test:sandbox` runs the dedicated sandbox suites. Some require a
  POSIX host or a running Docker engine.
- `npm test` runs the full regression checks in all workspaces with a test script.
