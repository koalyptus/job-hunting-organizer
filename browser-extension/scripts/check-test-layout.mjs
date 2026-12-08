// Enforces the extension test layout: module tests live in a tests/ folder
// beside their source, except entry-point tests, which stay directly under src/.
import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const SRC = 'src';
const ENTRY_POINTS = new Set(['App', 'background', 'content', 'main']);
const TEST_FILE = /\.test\.[cm]?[jt]sx?$/;
const SKIP_DIRS = new Set(['node_modules', '.output', '.wxt']);

const offenders = [];
let count = 0;

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(full);
      continue;
    }
    if (!TEST_FILE.test(entry.name)) continue;
    count += 1;
    const parts = relative('.', full).split(sep);
    const isRootEntry =
      parts.length === 2 && parts[0] === SRC && ENTRY_POINTS.has(parts[1].replace(TEST_FILE, ''));
    const inTestsFolder = parts.slice(1, -1).includes('tests');
    if (!isRootEntry && !inTestsFolder) {
      offenders.push(relative('.', full).split(sep).join('/'));
    }
  }
}

walk(SRC);

if (offenders.length > 0) {
  console.error('Test layout: these tests sit beside their source instead of in a tests/ folder:');
  for (const offender of offenders) console.error(`  ${offender}`);
  console.error('\nMove each to src/<area>/tests/<name>.test.ts and update its relative imports.');
  console.error('Entry-point tests (App, background, content, main) stay directly under src/.');
  process.exit(1);
}

console.log(`Test layout OK (${count} test files).`);
