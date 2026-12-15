import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  // The suite imports the extension's background worker, whose tsconfig
  // extends WXT's generated .wxt/tsconfig.json. Root CI installs only the root
  // package, so that file need not exist: transform with the root tsconfig.
  tsconfig: './tsconfig.json',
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
