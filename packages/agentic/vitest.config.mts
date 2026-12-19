import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const source = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@agentic-box/core/_shims/config': source('./src/shims/config-node.ts'),
      '@agentic-box/core/_shims': source('./src/shims/shims-node.ts'),
      '@agentic-box/core': source('./src/index.ts'),
    },
  },
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: './test/setup.ts',
    pool: 'threads',
    maxWorkers: 4,
  },
});
