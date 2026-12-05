import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': dirname(fileURLToPath(import.meta.url)) },
  },
  test: {
    // Popup rendering is checked with react-dom/server, which needs no DOM.
    environment: 'node',
    include: ['src/**/*.test.ts', 'entrypoints/**/*.test.tsx'],
  },
});
