import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': dirname(fileURLToPath(import.meta.url)) },
  },
  test: {
    globalSetup: ['./global-setup.ts'],
    // Popup rendering is checked with react-dom/server, which needs no DOM.
    environment: 'node',
    // The popup entry smoke test imports the whole app (~4.4s), and the
    // full suite runs files in parallel, so the default 5s timeout is
    // too tight and flakes under load. Give slow tests real headroom.
    testTimeout: 15000,
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.{ts,tsx}', 'entrypoints/**/*.{ts,tsx}'],
      exclude: ['**/*.test.{ts,tsx}', 'src/**/types.ts', '**/*.d.ts'],
      // Gate: the extension must stay fully covered. Failing CI on any
      // uncovered line/branch/function/statement prevents silent gaps.
      thresholds: {
        statements: 100,
        branches: 100,
        functions: 100,
        lines: 100,
      },
    },
  },
});
