import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { writeFile, readFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { runCommand } from '../../src/cli/tests/helpers.js';
import { kbCommand } from '../../src/cli/commands/kb.js';
import type { TestEnv } from '../helpers.js';
import { createTestCampaign, setupTestEnv, cleanupTestDir } from '../helpers.js';

describe('CLI: kb command', () => {
  let env: TestEnv;
  let restore: () => void;

  beforeEach(async () => {
    env = await createTestCampaign();
    restore = setupTestEnv(env.configHome, env.dataRoot);
  });

  afterEach(async () => {
    restore();
    await cleanupTestDir(env.testHome);
  });

  it('adds a file to knowledge base', async () => {
    const filePath = join(env.testHome, 'sample.md');
    await writeFile(filePath, '# Sample Doc\n\nThis is a sample document.');

    const { stdout, exitCode } = await runCommand(kbCommand, ['kb', 'add', filePath]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain('Copied');
    const config = JSON.parse(
      await readFile(join(env.dataRoot, 'campaigns', 'default', 'config.json'), 'utf8'),
    );
    expect(config.knowledgeBase.sources).toContain(filePath);
    expect(
      await readFile(
        join(env.dataRoot, 'campaigns', 'default', 'knowledge-base', 'sample.md'),
        'utf8',
      ),
    ).toContain('Sample Doc');
  });

  it('kb add copies valid paths and reports missing ones without failing the batch', async () => {
    const goodPath = join(env.testHome, 'good.md');
    await writeFile(goodPath, '# Good');
    const missingPath = join(env.testHome, 'missing.md');

    const { stdout, stderr, exitCode } = await runCommand(kbCommand, [
      'kb',
      'add',
      goodPath,
      missingPath,
    ]);

    expect(exitCode).toBe(1);
    expect(stdout).toContain('Copied 1 knowledge-base doc');
    expect(stderr).toContain('missing.md');
    expect(stderr).toContain('Source not found');
    expect(stderr).toContain('Finished with 1 error(s)');
  });

  it('kb add treats a re-add of identical content as a no-op', async () => {
    const filePath = join(env.testHome, 'sample.md');
    await writeFile(filePath, '# Sample Doc\n\nSame content.');

    const first = await runCommand(kbCommand, ['kb', 'add', filePath]);
    expect(first.exitCode).toBe(0);

    const second = await runCommand(kbCommand, ['kb', 'add', filePath]);
    expect(second.exitCode).toBe(0);
    expect(second.stdout).toContain('Skipped 1 file(s)');
    expect(second.stdout).toContain('already up to date');
  });

  it('kb update restores the KB when a recorded source fails to re-pull', async () => {
    const campaignRoot = join(env.dataRoot, 'campaigns', 'default');
    await mkdir(join(campaignRoot, 'knowledge-base'), { recursive: true });
    await writeFile(join(campaignRoot, 'knowledge-base', 'manual.md'), 'manual');

    const sourceDir = join(env.testHome, 'mixed-source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'good.md'), 'good');
    await writeFile(join(sourceDir, 'bad.md'), 'bad');
    await mkdir(join(campaignRoot, 'knowledge-base', 'bad.md'), { recursive: true });

    const add = await runCommand(kbCommand, ['kb', 'add', sourceDir]);
    expect(add.exitCode).toBe(1);

    const config = JSON.parse(await readFile(join(campaignRoot, 'config.json'), 'utf8'));
    expect(config.knowledgeBase.sources).toContain(sourceDir);

    const update = await runCommand(kbCommand, ['kb', 'update']);
    expect(update.exitCode).toBe(1);
    expect(await readFile(join(campaignRoot, 'knowledge-base', 'manual.md'), 'utf8')).toBe(
      'manual',
    );
    expect(await readFile(join(campaignRoot, 'knowledge-base', 'good.md'), 'utf8')).toBe('good');
  });

  it('kb update re-syncs knowledge base', async () => {
    const { exitCode } = await runCommand(kbCommand, ['kb', 'update']);

    expect(exitCode).toBe(0);
  });
});
