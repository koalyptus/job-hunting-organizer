import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdir, mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runCommand } from '../helpers.js';
import { kbCommand } from '../../commands/kb.js';
import * as kbIngest from '../../../workflow/campaign/kb-ingest.js';
import { updateCampaignConfig, clearConfigCache } from '../../../lib/config/config.js';

describe('kb command', () => {
  let dataRoot: string;
  let home: string;

  beforeEach(async () => {
    home = await mkdtemp(`${tmpdir()}/jho-kb-cli-`);
    dataRoot = join(home, 'data');
    process.env['HOME'] = home;
    process.env['USERPROFILE'] = home;
    process.env['JHO_DATA'] = dataRoot;
    process.env['JHO_CONFIG_HOME'] = join(home, 'config');
    clearConfigCache();
  });

  afterEach(async () => {
    // Spy-based tests above leave spies on the kb-ingest module; restore them
    // so a later test cannot inherit a rejected sync.
    vi.restoreAllMocks();
    await rm(home, { recursive: true, force: true });
    delete process.env['JHO_DATA'];
    delete process.env['JHO_CONFIG_HOME'];
    delete process.env['HOME'];
    delete process.env['USERPROFILE'];
    clearConfigCache();
  });

  async function setupCampaign(name = 'default') {
    const campaignRoot = join(dataRoot, 'campaigns', name);
    await mkdir(join(campaignRoot, 'knowledge-base'), { recursive: true });
    updateCampaignConfig(name, {
      cv: { path: '' },
      linkedin: { url: '' },
      knowledgeBase: { dir: join(campaignRoot, 'knowledge-base'), sources: [] },
    });
    return campaignRoot;
  }

  it('add copies a doc into the campaign knowledge base', async () => {
    const campaignRoot = await setupCampaign();
    const srcDir = await mkdtemp(`${home}/jho-kb-src-`);
    const srcFile = join(srcDir, 'tips.md');
    await writeFile(srcFile, '# tips');

    const { stdout, exitCode } = await runCommand(kbCommand, ['kb', 'add', srcFile]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain('Copied 1 knowledge-base doc');
    await expect(
      import('node:fs/promises').then((fs) =>
        fs.readFile(join(campaignRoot, 'knowledge-base', 'tips.md'), 'utf8'),
      ),
    ).resolves.toBe('# tips');
  });

  it('update re-syncs from recorded sources', async () => {
    const campaignRoot = await setupCampaign();
    const srcDir = await mkdtemp(`${home}/jho-kb-src2-`);
    const srcFile = join(srcDir, 'notes.md');
    await writeFile(srcFile, 'notes');
    updateCampaignConfig('default', {
      cv: { path: '' },
      linkedin: { url: '' },
      knowledgeBase: { dir: join(campaignRoot, 'knowledge-base'), sources: [srcDir] },
    });

    const { stdout, exitCode } = await runCommand(kbCommand, ['kb', 'update']);

    expect(exitCode).toBe(0);
    expect(stdout).toContain('re-synced');
    await expect(
      import('node:fs/promises').then((fs) =>
        fs.readFile(join(campaignRoot, 'knowledge-base', 'notes.md'), 'utf8'),
      ),
    ).resolves.toBe('notes');
  });

  it('add errors when a single unsupported file is given', async () => {
    await setupCampaign();
    const srcDir = await mkdtemp(`${home}/jho-kb-src-`);
    const srcFile = join(srcDir, 'data.bin');
    await writeFile(srcFile, 'binary');

    const { stderr, exitCode } = await runCommand(kbCommand, ['kb', 'add', srcFile]);

    expect(exitCode).toBe(1);
    expect(stderr).toContain('Unsupported file type');
    expect(stderr).toContain('.bin');
  });

  it('add copies only supported docs from a mixed folder', async () => {
    const campaignRoot = await setupCampaign();
    const srcDir = await mkdtemp(`${home}/jho-kb-src-`);
    await writeFile(join(srcDir, 'a.md'), 'a');
    await writeFile(join(srcDir, 'ignore.bin'), 'x');

    const { stdout, exitCode } = await runCommand(kbCommand, ['kb', 'add', srcDir]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain('Copied 1 knowledge-base doc');
    await expect(
      import('node:fs/promises').then((fs) =>
        fs.readFile(join(campaignRoot, 'knowledge-base', 'a.md'), 'utf8'),
      ),
    ).resolves.toBe('a');
  });

  it('update reports an empty knowledge base without erroring', async () => {
    await setupCampaign();

    const { stdout, exitCode } = await runCommand(kbCommand, ['kb', 'update']);

    expect(exitCode).toBe(0);
    expect(stdout).toContain('Knowledge base is empty');
  });

  it('update refreshes manually-placed docs without external sources', async () => {
    const campaignRoot = await setupCampaign();
    await writeFile(join(campaignRoot, 'knowledge-base', 'manual.md'), 'manual');

    const { stdout, exitCode } = await runCommand(kbCommand, ['kb', 'update']);

    expect(exitCode).toBe(0);
    expect(stdout).toContain('refreshed');
    expect(stdout).toContain('1 doc');
  });

  it('add accepts multiple paths', async () => {
    const campaignRoot = await setupCampaign();
    const srcDir = await mkdtemp(`${home}/jho-kb-src-`);
    const f1 = join(srcDir, 'a.md');
    const f2 = join(srcDir, 'b.txt');
    await writeFile(f1, 'a');
    await writeFile(f2, 'b');

    const { stdout, exitCode } = await runCommand(kbCommand, ['kb', 'add', f1, f2]);

    expect(exitCode).toBe(0);
    expect(stdout).toContain('Copied 2 knowledge-base doc');
    await expect(
      import('node:fs/promises').then((fs) =>
        fs.readFile(join(campaignRoot, 'knowledge-base', 'b.txt'), 'utf8'),
      ),
    ).resolves.toBe('b');
  });

  it('add surfaces ingestion errors and exits non-zero', async () => {
    await setupCampaign();
    vi.spyOn(kbIngest, 'ingestKnowledgeBaseBatch').mockRejectedValue(new kbIngest.KbError('boom'));

    const { stderr, exitCode } = await runCommand(kbCommand, ['kb', 'add', '/tmp/x.md']);

    expect(exitCode).toBe(1);
    expect(stderr).toContain('boom');
  });

  it('update surfaces KbError and exits non-zero', async () => {
    await setupCampaign();
    vi.spyOn(kbIngest, 'syncKnowledgeBase').mockRejectedValue(new kbIngest.KbError('boom-update'));

    const { stderr, exitCode } = await runCommand(kbCommand, ['kb', 'update']);

    expect(exitCode).toBe(1);
    expect(stderr).toContain('boom-update');
  });

  it('add re-throws unexpected non-KbError errors', async () => {
    await setupCampaign();
    vi.spyOn(kbIngest, 'ingestKnowledgeBaseBatch').mockRejectedValue(new Error('weird'));

    await expect(runCommand(kbCommand, ['kb', 'add', '/tmp/x.md'])).rejects.toThrow('weird');
  });

  it('update reports a missing source and leaves the knowledge base intact', async () => {
    const campaignRoot = await setupCampaign();
    await writeFile(join(campaignRoot, 'knowledge-base', 'manual.md'), 'manual');
    updateCampaignConfig('default', {
      knowledgeBase: { dir: join(campaignRoot, 'knowledge-base'), sources: [join(home, 'gone')] },
    });

    const { stdout, exitCode } = await runCommand(kbCommand, ['kb', 'update']);

    expect(exitCode).toBe(0);
    expect(stdout).toContain('Skipped');
    expect(stdout).toContain('knowledge base unchanged');
    expect(await readFile(join(campaignRoot, 'knowledge-base', 'manual.md'), 'utf8')).toBe(
      'manual',
    );
  });

  it('update re-syncs from the good source and reports the missing one', async () => {
    const campaignRoot = await setupCampaign();
    const sourceDir = await mkdtemp(`${home}/jho-kb-src-`);
    await writeFile(join(sourceDir, 'fresh.md'), 'fresh');
    updateCampaignConfig('default', {
      knowledgeBase: {
        dir: join(campaignRoot, 'knowledge-base'),
        sources: [join(home, 'gone'), sourceDir],
      },
    });

    const { stdout, exitCode } = await runCommand(kbCommand, ['kb', 'update']);

    expect(exitCode).toBe(0);
    expect(stdout).toContain('Skipped');
    expect(stdout).toContain('re-synced from recorded sources');
    await expect(readFile(join(campaignRoot, 'knowledge-base', 'fresh.md'), 'utf8')).resolves.toBe(
      'fresh',
    );
  });

  it('update leaves the knowledge base untouched when no source has a supported doc', async () => {
    const campaignRoot = await setupCampaign();
    await writeFile(join(campaignRoot, 'knowledge-base', 'manual.md'), 'manual');
    const emptySource = await mkdtemp(`${home}/jho-kb-empty-`); // directory, no docs
    updateCampaignConfig('default', {
      knowledgeBase: { dir: join(campaignRoot, 'knowledge-base'), sources: [emptySource] },
    });

    const { stdout, exitCode } = await runCommand(kbCommand, ['kb', 'update']);

    expect(exitCode).toBe(0);
    expect(stdout).toContain('No source could be re-pulled');
    expect(stdout).toContain('knowledge base unchanged');
    expect(await readFile(join(campaignRoot, 'knowledge-base', 'manual.md'), 'utf8')).toBe(
      'manual',
    );
  });

  it('update reports an up-to-date knowledge base when nothing changed', async () => {
    const campaignRoot = await setupCampaign();
    // An identical root-level doc is not re-copied, so nothing is replaced.
    await writeFile(join(campaignRoot, 'knowledge-base', 'manual.md'), 'manual');
    const sourceDir = await mkdtemp(`${home}/jho-kb-src-up-to-date-`); // identical bytes
    await writeFile(join(sourceDir, 'manual.md'), 'manual');
    updateCampaignConfig('default', {
      knowledgeBase: { dir: join(campaignRoot, 'knowledge-base'), sources: [sourceDir] },
    });

    const { stdout, exitCode } = await runCommand(kbCommand, ['kb', 'update']);

    expect(exitCode).toBe(0);
    expect(stdout).toContain('already up to date');
    expect(stdout).toContain('1 doc(s)');
  });

  it('update reports a removal-only change instead of up to date', async () => {
    const campaignRoot = await setupCampaign();
    // A stale doc is removed and nothing is copied: the sync changed the KB
    // but did not write anything, so it must not say "already up to date".
    await writeFile(join(campaignRoot, 'knowledge-base', 'manual.md'), 'manual');
    await writeFile(join(campaignRoot, 'knowledge-base', 'stale.md'), 'stale');
    const sourceDir = await mkdtemp(`${home}/jho-kb-src-removal-`); // only manual.md
    await writeFile(join(sourceDir, 'manual.md'), 'manual');
    updateCampaignConfig('default', {
      knowledgeBase: { dir: join(campaignRoot, 'knowledge-base'), sources: [sourceDir] },
    });

    const { stdout, exitCode } = await runCommand(kbCommand, ['kb', 'update']);

    expect(exitCode).toBe(0);
    expect(stdout).toContain('removed');
    expect(stdout).not.toContain('already up to date');
    await expect(readFile(join(campaignRoot, 'knowledge-base', 'manual.md'), 'utf8')).resolves.toBe(
      'manual',
    );
    await expect(
      readFile(join(campaignRoot, 'knowledge-base', 'stale.md'), 'utf8'),
    ).rejects.toThrow();
  });

  it('update re-throws unexpected non-KbError errors', async () => {
    await setupCampaign();
    vi.spyOn(kbIngest, 'syncKnowledgeBase').mockRejectedValue(new Error('weird'));

    await expect(runCommand(kbCommand, ['kb', 'update'])).rejects.toThrow('weird');
  });
});
