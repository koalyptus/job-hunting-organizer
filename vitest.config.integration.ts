import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  // The extension's bridge tests import the real background worker, whose
  // modules use the extension's `@/` alias.
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./browser-extension', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['integration-tests/**/*.test.ts'],
    setupFiles: ['./tests/setup.ts'],
    testTimeout: 5000,
    passWithNoTests: true,
    coverage: {
      exclude: ['src/**/*.test.ts', 'src/**/tests/**', 'integration-tests/**'],
    },
  },
});
