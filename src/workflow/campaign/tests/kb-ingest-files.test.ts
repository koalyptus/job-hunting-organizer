import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ingestKnowledgeBaseFiles, syncKnowledgeBase } from '../kb-ingest.js';
import type { KbTransferAccepted } from '../kb-transfer.js';

function accepted(name: string, content: string): KbTransferAccepted {
  return { name, bytes: Buffer.byteLength(content), data: Buffer.from(content) };
}

describe('ingestKnowledgeBaseFiles (base64 transfer writes)', () => {
  let testDir: string;
  let campaignRoot: string;

  beforeEach(async () => {
    testDir = await mkdtemp(join(tmpdir(), 'jho-kb-files-test-'));
    campaignRoot = join(testDir, 'campaign');
  });

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  it('writes root and nested files and reports them as copied', async () => {
    const result = await ingestKnowledgeBaseFiles(campaignRoot, [
      accepted('notes.md', '# Notes'),
      accepted('sub/tips.txt', 'tip'),
    ]);

    expect(result.failures).toEqual([]);
    expect(result.copied).toEqual(['notes.md', 'sub/tips.txt']);
    expect(result.skipped).toEqual([]);
    expect(result.ignored).toEqual([]);
    expect(result.ingestedSources).toEqual([]);
    await expect(readFile(join(campaignRoot, 'knowledge-base', 'notes.md'), 'utf8')).resolves.toBe(
      '# Notes',
    );
    await expect(
      readFile(join(campaignRoot, 'knowledge-base', 'sub', 'tips.txt'), 'utf8'),
    ).resolves.toBe('tip');
  });

  it('skips identical content and replaces changed content at the same path', async () => {
    await ingestKnowledgeBaseFiles(campaignRoot, [accepted('notes.md', 'first')]);

    const again = await ingestKnowledgeBaseFiles(campaignRoot, [accepted('notes.md', 'first')]);
    expect(again.copied).toEqual([]);
    expect(again.skipped).toEqual(['notes.md']);

    const replaced = await ingestKnowledgeBaseFiles(campaignRoot, [accepted('notes.md', 'second')]);
    expect(replaced.copied).toEqual(['notes.md']);
    expect(replaced.skipped).toEqual([]);
    await expect(readFile(join(campaignRoot, 'knowledge-base', 'notes.md'), 'utf8')).resolves.toBe(
      'second',
    );
  });

  it('refuses a symlinked parent inside the KB and writes nothing outside it', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await mkdir(kbDir, { recursive: true });
    const outside = join(testDir, 'outside');
    await mkdir(outside, { recursive: true });
    await symlink(outside, join(kbDir, 'link'));

    const result = await ingestKnowledgeBaseFiles(campaignRoot, [accepted('link/evil.md', 'evil')]);

    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.code).toBe('SYMLINK_DESTINATION');
    expect(result.failures[0]?.name).toBe('link/evil.md');
    expect(result.copied).toEqual([]);
    // Nothing was written through the link.
    let leaked = false;
    try {
      await readFile(join(outside, 'evil.md'), 'utf8');
      leaked = true;
    } catch {
      leaked = false;
    }
    expect(leaked).toBe(false);
  });

  it('refuses a symlink destination and leaves the target untouched', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await mkdir(kbDir, { recursive: true });
    const outside = join(testDir, 'outside.md');
    await writeFile(outside, 'original');
    await symlink(outside, join(kbDir, 'note.md'));

    const result = await ingestKnowledgeBaseFiles(campaignRoot, [accepted('note.md', 'new')]);

    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.code).toBe('SYMLINK_DESTINATION');
    await expect(readFile(outside, 'utf8')).resolves.toBe('original');
  });

  it('reports a directory destination as a copy failure', async () => {
    await mkdir(join(campaignRoot, 'knowledge-base', 'dir.md'), { recursive: true });

    const result = await ingestKnowledgeBaseFiles(campaignRoot, [accepted('dir.md', 'content')]);

    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.code).toBe('COPY_FAILED');
    expect(result.failures[0]?.message).toContain('is a directory');
  });

  it('returns empty arrays for an empty batch', async () => {
    const result = await ingestKnowledgeBaseFiles(campaignRoot, []);

    expect(result).toEqual({
      copied: [],
      skipped: [],
      ignored: [],
      failures: [],
      ingestedSources: [],
    });
  });
});

describe('syncKnowledgeBase pinned uploads', () => {
  let testDir: string;
  let campaignRoot: string;

  beforeEach(async () => {
    testDir = await mkdtemp(join(tmpdir(), 'jho-kb-pin-test-'));
    campaignRoot = join(testDir, 'campaign');
  });

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  it('keeps pinned root files and still removes unpinned ones during re-sync', async () => {
    const sourceDir = join(testDir, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'source.md'), 'from source');

    const kbDir = join(campaignRoot, 'knowledge-base');
    await mkdir(kbDir, { recursive: true });
    await writeFile(join(kbDir, 'keep.md'), 'keep');
    await writeFile(join(kbDir, 'drop.md'), 'drop');

    const result = await syncKnowledgeBase(campaignRoot, [sourceDir], ['keep.md']);

    expect(result.removed).toEqual(['drop.md']);
    await expect(readFile(join(kbDir, 'keep.md'), 'utf8')).resolves.toBe('keep');
    await expect(readFile(join(kbDir, 'drop.md'), 'utf8')).rejects.toThrow(/ENOENT/);
    await expect(readFile(join(kbDir, 'source.md'), 'utf8')).resolves.toBe('from source');
  });
});
