import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { writeFile, mkdir, rm, readdir, readFile, symlink, chmod, stat } from 'node:fs/promises';
import type * as nodeFsPromises from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  ingestKnowledgeBase,
  ingestKnowledgeBaseBatch,
  KbError,
  listKnowledgeBase,
  syncKnowledgeBase,
  toSyncSkip,
} from '../kb-ingest.js';
import { loadKnowledgeBaseContext } from '../kb-context.js';
import { pathExists } from '../../../lib/fs.js';
import { CV_EXTENSIONS, KB_GITHUB } from '../../../lib/constants.js';
import { DEFAULT_MY_VOICE_FILENAME } from '../../../lib/paths.js';

const kbCopyFail = vi.hoisted(() => ({ remaining: 0 }));

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof nodeFsPromises>();
  return {
    ...actual,
    copyFile: async (from: string, to: string) => {
      if (kbCopyFail.remaining > 0 && String(to).includes('knowledge-base')) {
        kbCopyFail.remaining -= 1;
        if (kbCopyFail.remaining === 0) {
          throw new Error('injected merge copy failure');
        }
      }
      return actual.copyFile(from, to);
    },
  };
});

beforeEach(() => {
  kbCopyFail.remaining = 0;
});

describe('kb-ingest my-voice exclusion', () => {
  let testDir: string;
  let campaignRoot: string;

  beforeEach(async () => {
    testDir = join(tmpdir(), `jho-kb-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    campaignRoot = join(testDir, 'campaign');
    await mkdir(join(campaignRoot, 'knowledge-base'), { recursive: true });
  });

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  it('skips my-voice.md when ingesting from a source directory', async () => {
    const sourceDir = join(testDir, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'my-voice.md'), 'voice from source', 'utf8');
    await writeFile(join(sourceDir, 'tips.md'), 'some tips', 'utf8');

    const copied = await ingestKnowledgeBase(campaignRoot, sourceDir);

    expect(copied).toEqual(['tips.md']);
    expect(await pathExists(join(campaignRoot, 'knowledge-base', 'my-voice.md'))).toBe(false);
  });

  it('preserves my-voice.md during syncKnowledgeBase cleanup', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    // A voice file placed manually in the campaign KB
    await writeFile(join(kbDir, 'my-voice.md'), 'campaign voice', 'utf8');
    // A managed doc that should be cleared and re-pulled
    await writeFile(join(kbDir, 'stale.md'), 'stale doc', 'utf8');

    const sourceDir = join(testDir, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'fresh.md'), 'fresh doc', 'utf8');

    const result = await syncKnowledgeBase(campaignRoot, [sourceDir]);

    expect(result.copied).toEqual(['fresh.md']);
    expect(result.paths).toEqual(['fresh.md']);
    expect(result.skippedSources).toEqual([]);
    expect(await readFile(join(kbDir, 'my-voice.md'), 'utf8')).toBe('campaign voice');
    expect(await pathExists(join(kbDir, 'stale.md'))).toBe(false);
  });

  it('excludes my-voice.md from the knowledge-base listing', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'my-voice.md'), 'campaign voice', 'utf8');
    await writeFile(join(kbDir, 'tips.md'), 'some tips', 'utf8');

    const listed = await listKnowledgeBase(campaignRoot);

    expect(listed).toEqual(['tips.md']);
  });

  it('excludes my-voice.md from the LLM knowledge-base context', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'my-voice.md'), 'campaign voice', 'utf8');
    await writeFile(join(kbDir, 'tips.md'), 'some tips', 'utf8');

    const context = await loadKnowledgeBaseContext(campaignRoot);

    expect(context).toContain('some tips');
    expect(context).not.toContain('campaign voice');
  });

  it('does not let an ingested my-voice.md overwrite an existing campaign voice file', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'my-voice.md'), 'campaign voice', 'utf8');

    const sourceDir = join(testDir, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'my-voice.md'), 'malicious source voice', 'utf8');

    await ingestKnowledgeBase(campaignRoot, sourceDir);

    expect(await readFile(join(kbDir, 'my-voice.md'), 'utf8')).toBe('campaign voice');
  });
});

describe('kb-ingest sync cleanup paths', () => {
  let testDir: string;
  let campaignRoot: string;

  beforeEach(async () => {
    testDir = join(tmpdir(), `jho-kb-sync-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    campaignRoot = join(testDir, 'campaign');
    await mkdir(join(campaignRoot, 'knowledge-base'), { recursive: true });
  });

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  it('preserves JSON cache files during sync cleanup', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'cache.json'), '{ "key": "value" }', 'utf8');
    await writeFile(join(kbDir, 'stale.md'), 'stale doc', 'utf8');

    const sourceDir = join(testDir, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'fresh.md'), 'fresh doc', 'utf8');

    const result = await syncKnowledgeBase(campaignRoot, [sourceDir]);

    expect(result.copied).toEqual(['fresh.md']);
    expect(result.paths).toEqual(['fresh.md']);
    // JSON cache files are preserved
    expect(await readFile(join(kbDir, 'cache.json'), 'utf8')).toBe('{ "key": "value" }');
    // Stale managed docs are removed
    expect(await pathExists(join(kbDir, 'stale.md'))).toBe(false);
  });

  it('preserves non-CV files and subdirectories during sync cleanup', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    // Non-CV file (e.g. .log) — should be preserved (not managed)
    await writeFile(join(kbDir, 'notes.log'), 'log content', 'utf8');
    // User subdirectory — should be preserved entirely
    await mkdir(join(kbDir, 'user-docs'), { recursive: true });
    await writeFile(join(kbDir, 'user-docs', 'manual.txt'), 'user manual', 'utf8');
    // Managed doc that should be cleared
    await writeFile(join(kbDir, 'stale.md'), 'stale doc', 'utf8');

    const sourceDir = join(testDir, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'fresh.md'), 'fresh doc', 'utf8');

    const result = await syncKnowledgeBase(campaignRoot, [sourceDir]);

    expect(result.copied).toEqual(['fresh.md']);
    expect(result.paths).toEqual(['fresh.md', 'user-docs/manual.txt']);
    // Non-CV file preserved
    expect(await readFile(join(kbDir, 'notes.log'), 'utf8')).toBe('log content');
    // Subdirectory preserved
    expect(await readFile(join(kbDir, 'user-docs', 'manual.txt'), 'utf8')).toBe('user manual');
    // Stale managed doc removed
    expect(await pathExists(join(kbDir, 'stale.md'))).toBe(false);
  });

  it('preserves the github subfolder during sync cleanup', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await mkdir(join(kbDir, KB_GITHUB), { recursive: true });
    await writeFile(join(kbDir, KB_GITHUB, 'README.md'), 'github readme', 'utf8');
    await writeFile(join(kbDir, 'stale.md'), 'stale doc', 'utf8');

    const sourceDir = join(testDir, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'fresh.md'), 'fresh doc', 'utf8');

    const result = await syncKnowledgeBase(campaignRoot, [sourceDir]);

    expect(result.copied).toEqual(['fresh.md']);
    expect(result.paths).toEqual(['fresh.md']);
    // GitHub subfolder preserved
    expect(await readFile(join(kbDir, KB_GITHUB, 'README.md'), 'utf8')).toBe('github readme');
    // Stale managed doc removed
    expect(await pathExists(join(kbDir, 'stale.md'))).toBe(false);
  });

  it('does not re-copy a root doc whose bytes are unchanged and removes stale docs', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'same.md'), 'same');
    await writeFile(join(kbDir, 'stale.md'), 'stale');
    const sourceDir = join(testDir, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'same.md'), 'same');
    await writeFile(join(sourceDir, 'fresh.md'), 'fresh');

    const result = await syncKnowledgeBase(campaignRoot, [sourceDir]);

    expect(result.copied).toEqual(['fresh.md']);
    expect(result.removed).toEqual(['stale.md']);
    expect(result.paths).toEqual(['fresh.md', 'same.md']);
    expect(await readFile(join(kbDir, 'same.md'), 'utf8')).toBe('same');
    expect(await pathExists(join(kbDir, 'stale.md'))).toBe(false);
  });

  it('rejects a directory where a source doc belongs and rolls back the KB', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'keep.md'), 'keep');
    await mkdir(join(kbDir, 'doc.md'), { recursive: true });
    const sourceDir = join(testDir, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'doc.md'), 'new doc');

    await expect(syncKnowledgeBase(campaignRoot, [sourceDir])).rejects.toThrow(
      'Destination "doc.md" is a directory.',
    );

    // The KB is restored: the conflict is still there and nothing was half-written.
    expect(await pathExists(join(kbDir, 'doc.md'))).toBe(true);
    expect(await readFile(join(kbDir, 'keep.md'), 'utf8')).toBe('keep');
  });

  it('preserves an existing file under a symlinked KB subdirectory instead of aborting', async () => {
    if (process.platform === 'win32' || (process.getuid?.() ?? 1) === 0) {
      return;
    }
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'cache.json'), '{}'); // preserved, not a managed root doc
    const outside = join(testDir, 'outside');
    await mkdir(outside, { recursive: true });
    await writeFile(join(outside, 'notes.md'), 'outside notes');
    await symlink(outside, join(kbDir, 'user-docs'), 'dir');

    const sourceDir = join(testDir, 'source');
    await mkdir(join(sourceDir, 'user-docs'), { recursive: true });
    await writeFile(join(sourceDir, 'user-docs', 'notes.md'), 'source notes');
    await writeFile(join(sourceDir, 'root.md'), 'root');

    const result = await syncKnowledgeBase(campaignRoot, [sourceDir]);

    // The existing file is preserved (skipped, not written through the link)
    // and the sync is not aborted; a genuinely new file under the symlink does
    // abort (covered by the test above).
    expect(await readFile(join(outside, 'notes.md'), 'utf8')).toBe('outside notes');
    expect(result.copied).toContain('root.md');
    expect(result.copied).not.toContain('user-docs/notes.md');
    expect(result.removed).toEqual([]);
  });

  it('preserves an existing KB subdirectory file instead of copying the source over it', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await mkdir(join(kbDir, 'user-docs'), { recursive: true });
    await writeFile(join(kbDir, 'user-docs', 'notes.md'), 'user notes');
    const sourceDir = join(testDir, 'source');
    await mkdir(join(sourceDir, 'user-docs'), { recursive: true });
    await writeFile(join(sourceDir, 'user-docs', 'notes.md'), 'source notes');
    await writeFile(join(sourceDir, 'root.md'), 'root');

    const result = await syncKnowledgeBase(campaignRoot, [sourceDir]);

    expect(await readFile(join(kbDir, 'user-docs', 'notes.md'), 'utf8')).toBe('user notes');
    expect(result.copied).not.toContain('user-docs/notes.md');
    expect(result.copied).toEqual(['root.md']);
  });

  it('adds new files under a KB subdirectory and leaves stale ones alone', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await mkdir(join(kbDir, 'user-docs'), { recursive: true });
    await writeFile(join(kbDir, 'user-docs', 'keep.md'), 'keep');
    const sourceDir = join(testDir, 'source');
    await mkdir(join(sourceDir, 'user-docs'), { recursive: true });
    await writeFile(join(sourceDir, 'user-docs', 'new.md'), 'new');

    const result = await syncKnowledgeBase(campaignRoot, [sourceDir]);

    expect(await readFile(join(kbDir, 'user-docs', 'new.md'), 'utf8')).toBe('new');
    expect(await readFile(join(kbDir, 'user-docs', 'keep.md'), 'utf8')).toBe('keep');
    expect(result.copied).toEqual(['user-docs/new.md']);
  });

  it('creates missing nested KB subdirectories when a source adds them', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'cache.json'), '{}'); // preserved, not a managed root doc
    const sourceDir = join(testDir, 'source');
    await mkdir(join(sourceDir, 'a', 'b'), { recursive: true });
    await writeFile(join(sourceDir, 'a', 'b', 'new.md'), 'new');
    await writeFile(join(sourceDir, 'root.md'), 'root');

    const result = await syncKnowledgeBase(campaignRoot, [sourceDir]);

    expect(await readFile(join(kbDir, 'a', 'b', 'new.md'), 'utf8')).toBe('new');
    expect(result.copied).toEqual(expect.arrayContaining(['a/b/new.md', 'root.md']));
    expect(result.copied).toHaveLength(2);
    expect(result.removed).toEqual([]);
  });

  it('refuses to write through a symlinked KB subdirectory and leaves it untouched', async () => {
    if (process.platform === 'win32' || (process.getuid?.() ?? 1) === 0) {
      // Symlink creation needs privileges on Windows; skip there.
      return;
    }
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'manual.md'), 'manual');
    const outside = join(testDir, 'outside');
    await mkdir(outside, { recursive: true });
    await writeFile(join(outside, 'keep.md'), 'keep');
    await symlink(outside, join(kbDir, 'user-docs'), 'dir');

    const sourceDir = join(testDir, 'source');
    await mkdir(join(sourceDir, 'user-docs'), { recursive: true });
    await writeFile(join(sourceDir, 'user-docs', 'new.md'), 'new');
    await writeFile(join(sourceDir, 'root.md'), 'root');

    await expect(syncKnowledgeBase(campaignRoot, [sourceDir])).rejects.toThrow(/symlinked/);

    // Nothing was written through the link, and the KB was rolled back.
    expect(await readFile(join(kbDir, 'manual.md'), 'utf8')).toBe('manual');
    expect(await pathExists(join(kbDir, 'root.md'))).toBe(false);
    expect(await readFile(join(outside, 'keep.md'), 'utf8')).toBe('keep');
    expect(await pathExists(join(outside, 'new.md'))).toBe(false);
  });

  it('removes a partial KB and surfaces the original error when a merge fails after the first write and the KB was absent', async () => {
    // Remove the KB so syncKnowledgeBase sees existed=false (beforeEach creates it).
    await rm(join(campaignRoot, 'knowledge-base'), { recursive: true, force: true });
    expect(await pathExists(join(campaignRoot, 'knowledge-base'))).toBe(false);

    const sourceDir = join(testDir, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'first.md'), 'first');
    await writeFile(join(sourceDir, 'second.md'), 'second');

    // Fail the second copy into the KB (the second merge write) so the merge
    // aborts after the first file landed in a KB that did not exist.
    kbCopyFail.remaining = 2;
    await expect(syncKnowledgeBase(campaignRoot, [sourceDir])).rejects.toThrow(
      'injected merge copy failure',
    );
    expect(await pathExists(join(campaignRoot, 'knowledge-base'))).toBe(false);
  });

  it('records an INVALID_REQUEST failure for an empty source path', async () => {
    const result = await ingestKnowledgeBaseBatch(campaignRoot, ['']);

    expect(result.failures).toEqual([
      expect.objectContaining({
        code: 'INVALID_REQUEST',
        message: expect.stringContaining('Source paths must not be empty'),
      }),
    ]);
    expect(result.ingestedSources).toEqual([]);
  });

  it('aborts when a source exists but cannot be inspected (permission denied)', async () => {
    if (process.platform === 'win32' || (process.getuid?.() ?? 1) === 0) {
      // Permission checks need a real uid; skip on Windows/root.
      return;
    }
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'manual.md'), 'manual');
    // Make the source's parent unreadable so stat(source) fails with EACCES:
    // an existing source that cannot be inspected is a hard failure, not a
    // missing path that a re-sync would silently skip.
    const parent = join(testDir, 'locked-parent');
    await mkdir(parent, { recursive: true });
    const source = join(parent, 'src');
    await mkdir(source);
    await writeFile(join(source, 'notes.md'), 'notes');
    await chmod(parent, 0o000);

    try {
      await expect(syncKnowledgeBase(campaignRoot, [source])).rejects.toThrow(/permission denied/);
      // The KB is intact: the failed sync rolled back rather than skipping.
      expect(await readFile(join(kbDir, 'manual.md'), 'utf8')).toBe('manual');
    } finally {
      await chmod(parent, 0o755);
    }
  });

  it('throws a KbError when the staging directory cannot be created', async () => {
    if (process.platform === 'win32' || (process.getuid?.() ?? 1) === 0) {
      return;
    }
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'manual.md'), 'manual');
    const sourceDir = join(testDir, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'notes.md'), 'notes');

    // Point TMPDIR at a directory the test process cannot create entries in,
    // so the staging mkdtemp fails; the sync must surface a KbError and leave
    // the KB untouched.
    const readonlyTmp = join(testDir, 'readonly-tmp');
    await mkdir(readonlyTmp);
    await chmod(readonlyTmp, 0o000);
    const previousTmp = process.env.TMPDIR;
    process.env.TMPDIR = readonlyTmp;
    try {
      await expect(syncKnowledgeBase(campaignRoot, [sourceDir])).rejects.toThrow(KbError);
      expect(await readFile(join(kbDir, 'manual.md'), 'utf8')).toBe('manual');
    } finally {
      if (previousTmp === undefined) {
        delete process.env.TMPDIR;
      } else {
        process.env.TMPDIR = previousTmp;
      }
      await chmod(readonlyTmp, 0o755);
    }
  });

  it('aborts the sync and leaves the KB untouched when a source cannot be read', async () => {
    if (process.platform === 'win32' || (process.getuid?.() ?? 1) === 0) {
      expect(true).toBe(true); // permission-based test skipped on Windows/root
      return;
    }
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'manual.md'), 'manual');
    const folder = join(testDir, 'source', 'partial-read');
    await mkdir(join(folder, 'good'), { recursive: true });
    await writeFile(join(folder, 'good', 'a.md'), 'a');
    await mkdir(join(folder, 'locked'), { recursive: true });
    await writeFile(join(folder, 'locked', 'b.md'), 'b');
    await chmod(join(folder, 'locked'), 0o000);

    try {
      await expect(syncKnowledgeBase(campaignRoot, [folder])).rejects.toThrow(KbError);
      // Nothing was merged: the KB is exactly as it was.
      expect(await readFile(join(kbDir, 'manual.md'), 'utf8')).toBe('manual');
    } finally {
      await chmod(join(folder, 'locked'), 0o700);
    }
  });

  it('skips a missing source, reports it, and keeps the previous knowledge base', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'manual.md'), 'manual');

    const result = await syncKnowledgeBase(campaignRoot, ['/nonexistent/path']);

    expect(result.copied).toEqual([]);
    expect(result.ingestedSources).toEqual([]);
    expect(result.paths).toEqual(['manual.md']);
    expect(result.skippedSources).toHaveLength(1);
    expect(result.skippedSources[0]).toMatchObject({
      source: '/nonexistent/path',
      code: 'SOURCE_NOT_FOUND',
    });
    expect(result.skippedSources[0]?.message).toContain('/nonexistent/path');
    // The KB is restored, not cleared into an empty result.
    expect(await readFile(join(kbDir, 'manual.md'), 'utf8')).toBe('manual');
  });

  it('syncs the good sources and reports the missing ones alongside them', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'stale.md'), 'stale');
    const sourceDir = join(testDir, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'fresh.md'), 'fresh doc', 'utf8');

    const result = await syncKnowledgeBase(campaignRoot, ['/nonexistent/path', sourceDir]);

    expect(result.copied).toEqual(['fresh.md']);
    expect(result.ingestedSources).toEqual([sourceDir]);
    expect(result.paths).toEqual(['fresh.md']);
    expect(result.skippedSources).toHaveLength(1);
    expect(result.skippedSources[0]?.code).toBe('SOURCE_NOT_FOUND');
    expect(await pathExists(join(kbDir, 'stale.md'))).toBe(false);
  });

  it('leaves the knowledge base untouched when every source is unsupported', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'manual.md'), 'manual');
    const unsupported = join(testDir, 'unsupported');
    await mkdir(unsupported, { recursive: true });
    await writeFile(join(unsupported, 'notes.bin'), 'binary', 'utf8');

    const result = await syncKnowledgeBase(campaignRoot, [unsupported]);

    expect(result.copied).toEqual([]);
    expect(result.ingestedSources).toEqual([]);
    expect(result.paths).toEqual(['manual.md']);
    expect(result.skippedSources).toHaveLength(1);
    expect(result.skippedSources[0]).toMatchObject({
      source: unsupported,
      code: 'NO_SUPPORTED_DOCS',
    });
    expect(await readFile(join(kbDir, 'manual.md'), 'utf8')).toBe('manual');
  });

  it('skips a reserved my-voice.md source and reports why', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'manual.md'), 'manual');
    const voice = join(testDir, 'my-voice.md');
    await writeFile(voice, 'voice');

    const result = await syncKnowledgeBase(campaignRoot, [voice]);

    expect(result.copied).toEqual([]);
    expect(result.paths).toEqual(['manual.md']);
    expect(result.skippedSources[0]).toMatchObject({ source: voice, code: 'RESERVED_FILE' });
    expect(await readFile(join(kbDir, 'manual.md'), 'utf8')).toBe('manual');
  });

  it('leaves no knowledge base behind when it did not exist and no source has a doc', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await rm(kbDir, { recursive: true, force: true });
    const unsupported = join(testDir, 'unsupported-empty');
    await mkdir(unsupported, { recursive: true });
    await writeFile(join(unsupported, 'notes.bin'), 'binary', 'utf8');

    const result = await syncKnowledgeBase(campaignRoot, [unsupported]);

    expect(result.copied).toEqual([]);
    expect(result.ingestedSources).toEqual([]);
    expect(result.paths).toEqual([]);
    expect(result.skippedSources[0]?.code).toBe('NO_SUPPORTED_DOCS');
    await expect(listKnowledgeBase(campaignRoot)).resolves.toEqual([]);
    // The KB did not exist before the sync, so no empty directory is left.
    await expect(pathExists(kbDir)).resolves.toBe(false);
  });

  it('leaves the knowledge base untouched when the only source is missing', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'manual.md'), 'manual');

    const result = await syncKnowledgeBase(campaignRoot, [join(testDir, 'gone')]);

    expect(result.copied).toEqual([]);
    expect(result.paths).toEqual(['manual.md']);
    expect(result.skippedSources[0]?.code).toBe('SOURCE_NOT_FOUND');
    expect(await readFile(join(kbDir, 'manual.md'), 'utf8')).toBe('manual');
  });
});

describe('kb-ingest list and ingest edge cases', () => {
  let testDir: string;
  let campaignRoot: string;

  beforeEach(async () => {
    testDir = join(tmpdir(), `jho-kb-edge-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    campaignRoot = join(testDir, 'campaign');
    await mkdir(join(campaignRoot, 'knowledge-base'), { recursive: true });
  });

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  it('lists docs recursively in subdirectories', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'top.md'), 'top doc', 'utf8');
    await mkdir(join(kbDir, 'sub'), { recursive: true });
    await writeFile(join(kbDir, 'sub', 'nested.md'), 'nested doc', 'utf8');
    await writeFile(join(kbDir, 'sub', 'notes.json'), '{ "x": 1 }', 'utf8');

    const listed = await listKnowledgeBase(campaignRoot);

    expect(listed).toEqual(['sub/nested.md', 'top.md']);
  });

  it('excludes github subfolder and json files from listing', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'doc1.md'), 'doc1', 'utf8');
    await writeFile(join(kbDir, 'cache.json'), '{}', 'utf8');
    await writeFile(join(kbDir, DEFAULT_MY_VOICE_FILENAME), 'voice', 'utf8');
    await mkdir(join(kbDir, KB_GITHUB), { recursive: true });
    await writeFile(join(kbDir, KB_GITHUB, 'readme.md'), 'github readme', 'utf8');

    const listed = await listKnowledgeBase(campaignRoot);

    expect(listed).toEqual(['doc1.md']);
  });

  it('skips non-CV files when ingesting from a directory', async () => {
    const sourceDir = join(testDir, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'doc.md'), 'doc content', 'utf8');
    await writeFile(join(sourceDir, 'image.png'), 'binary data', 'utf8');
    await writeFile(join(sourceDir, 'data.json'), 'json data', 'utf8');

    const copied = await ingestKnowledgeBase(campaignRoot, sourceDir);

    expect(copied).toEqual(['doc.md']);
  });

  it('skips the github subfolder when ingesting from a directory', async () => {
    const sourceDir = join(testDir, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'doc.md'), 'doc content', 'utf8');
    await mkdir(join(sourceDir, KB_GITHUB), { recursive: true });
    await writeFile(join(sourceDir, KB_GITHUB, 'readme.md'), 'github readme', 'utf8');

    const copied = await ingestKnowledgeBase(campaignRoot, sourceDir);

    expect(copied).toEqual(['doc.md']);
    expect(await pathExists(join(campaignRoot, 'knowledge-base', KB_GITHUB, 'readme.md'))).toBe(
      false,
    );
  });

  it('ingests files with all supported extensions', async () => {
    const sourceDir = join(testDir, 'source');
    await mkdir(sourceDir, { recursive: true });

    for (const ext of CV_EXTENSIONS) {
      await writeFile(join(sourceDir, `doc.${ext}`), `content for ${ext}`, 'utf8');
    }

    const copied = await ingestKnowledgeBase(campaignRoot, sourceDir);

    expect(copied).toHaveLength(CV_EXTENSIONS.length);
    for (const ext of CV_EXTENSIONS) {
      expect(copied).toContain(`doc.${ext}`);
    }
  });

  it('returns empty array when KB dir does not exist for listKnowledgeBase', async () => {
    const listed = await listKnowledgeBase(join(testDir, 'nonexistent-campaign'));
    expect(listed).toEqual([]);
  });

  it('skips non-CV files when listing knowledge base (L145-146)', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'doc.md'), 'doc content', 'utf8');
    await writeFile(join(kbDir, 'image.png'), 'binary data', 'utf8');
    await writeFile(join(kbDir, 'data.json'), 'json data', 'utf8');

    const listed = await listKnowledgeBase(campaignRoot);

    expect(listed).toEqual(['doc.md']);
  });

  it('skips my-voice.md and path-traversal sources when ingesting a single file (L178-180)', async () => {
    const sourceFile = join(testDir, 'my-voice.md');
    await writeFile(sourceFile, 'voice from source', 'utf8');

    const copied = await ingestKnowledgeBase(campaignRoot, sourceFile);

    // copyOne skips my-voice.md by name — nothing is copied.
    expect(copied).toEqual([]);
    expect(await pathExists(join(campaignRoot, 'knowledge-base', 'my-voice.md'))).toBe(false);
  });

  it('re-scans in place when sources is empty for syncKnowledgeBase', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'existing.md'), 'existing doc', 'utf8');

    // No sources — should just re-scan and return existing docs
    const result = await syncKnowledgeBase(campaignRoot, []);

    expect(result.paths).toEqual(['existing.md']);
    expect(result.copied).toEqual([]);
    expect(result.skippedSources).toEqual([]);
  });
});

describe('kb-ingest batch dedupe and per-file failures', () => {
  let testDir: string;
  let campaignRoot: string;

  beforeEach(async () => {
    testDir = join(tmpdir(), `jho-kb-batch-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    campaignRoot = join(testDir, 'campaign');
    await mkdir(join(campaignRoot, 'knowledge-base'), { recursive: true });
  });

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  async function writeSource(relativePath: string, content: string): Promise<string> {
    const source = join(testDir, 'source', relativePath);
    await mkdir(dirname(source), { recursive: true });
    await writeFile(source, content, 'utf8');
    return source;
  }

  it('copies files and reports them in a batch result', async () => {
    const folder = join(testDir, 'source', 'set');
    await mkdir(join(folder, 'sub'), { recursive: true });
    await writeFile(join(folder, 'a.md'), 'A');
    await writeFile(join(folder, 'sub', 'b.txt'), 'B');

    const result = await ingestKnowledgeBaseBatch(campaignRoot, [folder]);

    expect(result.copied.sort()).toEqual(['a.md', 'sub/b.txt']);
    expect(result.skipped).toEqual([]);
    expect(result.ignored).toEqual([]);
    expect(result.failures).toEqual([]);
    expect(result.ingestedSources).toEqual([folder]);
    expect(await readFile(join(campaignRoot, 'knowledge-base', 'sub/b.txt'), 'utf8')).toBe('B');
  });

  it('copies a single file to the KB root using its basename', async () => {
    const nested = await writeSource('sub/deep.txt', 'D');

    const result = await ingestKnowledgeBaseBatch(campaignRoot, [nested]);

    expect(result.copied).toEqual(['deep.txt']);
  });

  it('skips re-adding identical content and replaces changed content', async () => {
    const source = await writeSource('notes.md', 'v1');
    await ingestKnowledgeBaseBatch(campaignRoot, [source]);

    const second = await ingestKnowledgeBaseBatch(campaignRoot, [source]);
    expect(second.copied).toEqual([]);
    expect(second.skipped).toEqual(['notes.md']);
    expect(second.failures).toEqual([]);

    await writeFile(source, 'v2', 'utf8');
    const third = await ingestKnowledgeBaseBatch(campaignRoot, [source]);
    expect(third.copied).toEqual(['notes.md']);
    expect(third.failures).toEqual([]);
    expect(await readFile(join(campaignRoot, 'knowledge-base', 'notes.md'), 'utf8')).toBe('v2');
  });

  it('skips identical files when re-adding a whole folder', async () => {
    const folder = join(testDir, 'source', 'set');
    await mkdir(join(folder, 'sub'), { recursive: true });
    await writeFile(join(folder, 'a.md'), 'A');
    await writeFile(join(folder, 'sub', 'b.txt'), 'B');

    await ingestKnowledgeBaseBatch(campaignRoot, [folder]);
    const second = await ingestKnowledgeBaseBatch(campaignRoot, [folder]);

    expect(second.copied).toEqual([]);
    expect(second.skipped.sort()).toEqual(['a.md', 'sub/b.txt']);
    expect(second.failures).toEqual([]);
  });

  it('reports a missing source without failing the rest of the batch', async () => {
    const good = await writeSource('good.md', 'good');
    const missing = join(testDir, 'source', 'missing.md');

    const result = await ingestKnowledgeBaseBatch(campaignRoot, [good, missing]);

    expect(result.copied).toEqual(['good.md']);
    expect(result.ingestedSources).toEqual([good]);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]).toMatchObject({ name: missing, code: 'SOURCE_NOT_FOUND' });
    expect(result.failures[0]?.message).toContain('missing.md');
  });

  it('reports an explicitly unsupported file as a per-file failure', async () => {
    const bad = await writeSource('bad.exe', 'binary');

    const result = await ingestKnowledgeBaseBatch(campaignRoot, [bad]);

    expect(result.copied).toEqual([]);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]).toMatchObject({ name: bad, code: 'UNSUPPORTED_TYPE' });
    expect(result.failures[0]?.message).toContain('.exe');
    expect(result.failures[0]?.message).toContain('.pdf, .docx, .md, .txt');
  });

  it('ignores unsupported files while scanning a folder but still copies supported ones', async () => {
    const folder = join(testDir, 'source', 'folder');
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'keep.md'), 'keep');
    await writeFile(join(folder, 'image.png'), 'png');
    await writeFile(join(folder, 'my-voice.md'), 'voice');

    const result = await ingestKnowledgeBaseBatch(campaignRoot, [folder]);

    expect(result.copied).toEqual(['keep.md']);
    expect(result.ignored.sort()).toEqual(['image.png', 'my-voice.md']);
    expect(result.failures).toEqual([]);
    expect(await pathExists(join(campaignRoot, 'knowledge-base', 'my-voice.md'))).toBe(false);
  });

  it('reports a folder that contains no supported documents', async () => {
    const folder = join(testDir, 'source', 'empty');
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'image.png'), 'png');

    const result = await ingestKnowledgeBaseBatch(campaignRoot, [folder]);

    expect(result.copied).toEqual([]);
    expect(result.ignored).toEqual(['image.png']);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]).toMatchObject({ name: folder, code: 'NO_SUPPORTED_DOCS' });
  });

  it('rejects an explicit my-voice.md source', async () => {
    const voice = await writeSource('my-voice.md', 'voice');

    const result = await ingestKnowledgeBaseBatch(campaignRoot, [voice]);

    expect(result.copied).toEqual([]);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]).toMatchObject({ code: 'RESERVED_FILE' });
  });

  it.skipIf(process.platform === 'win32')(
    'refuses to write through a symlinked destination',
    async () => {
      const outside = join(testDir, 'outside.md');
      await writeFile(outside, 'outside', 'utf8');
      await symlink(outside, join(campaignRoot, 'knowledge-base', 'link.md'));

      const source = await writeSource('link.md', 'new content');
      const result = await ingestKnowledgeBaseBatch(campaignRoot, [source]);

      expect(result.copied).toEqual([]);
      expect(result.failures).toHaveLength(1);
      expect(result.failures[0]).toMatchObject({ code: 'SYMLINK_DESTINATION' });
      expect(await readFile(outside, 'utf8')).toBe('outside');
    },
  );

  it.skipIf(process.platform === 'win32')(
    'reports symlinks inside a folder as ignored',
    async () => {
      const folder = join(testDir, 'source', 'with-symlink');
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, 'real.md'), 'real');
      await symlink(join(folder, 'real.md'), join(folder, 'link.md'));

      const result = await ingestKnowledgeBaseBatch(campaignRoot, [folder]);

      expect(result.copied).toEqual(['real.md']);
      expect(result.ignored).toContain('link.md');
      expect(result.failures).toEqual([]);
    },
  );

  it('does not record a single-file source whose copy fails', async () => {
    await mkdir(join(campaignRoot, 'knowledge-base', 'notes.md'), { recursive: true });
    const source = await writeSource('notes.md', 'new content');

    const result = await ingestKnowledgeBaseBatch(campaignRoot, [source]);

    expect(result.copied).toEqual([]);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.code).toBe('COPY_FAILED');
    expect(result.ingestedSources).toEqual([]);
  });

  it('does not record a folder whose files all fail', async () => {
    await writeFile(join(campaignRoot, 'knowledge-base', 'sub'), 'not a directory');
    const folder = join(testDir, 'source', 'allfail');
    await mkdir(join(folder, 'sub'), { recursive: true });
    await writeFile(join(folder, 'sub', 'notes.md'), 'notes');

    const result = await ingestKnowledgeBaseBatch(campaignRoot, [folder]);

    expect(result.copied).toEqual([]);
    expect(result.failures).toHaveLength(1);
    expect(result.ingestedSources).toEqual([]);
  });

  it('records a folder once at least one file is ingested', async () => {
    await writeFile(join(campaignRoot, 'knowledge-base', 'sub'), 'not a directory');
    const folder = join(testDir, 'source', 'partial');
    await mkdir(join(folder, 'sub'), { recursive: true });
    await writeFile(join(folder, 'sub', 'notes.md'), 'notes');
    await writeFile(join(folder, 'good.md'), 'good');

    const result = await ingestKnowledgeBaseBatch(campaignRoot, [folder]);

    expect(result.copied).toEqual(['good.md']);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.message).toContain('sub/notes.md');
    expect(result.ingestedSources).toEqual([folder]);
  });

  it('sync restores the knowledge base when a recorded source fails to re-pull', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'manual.md'), 'manual');
    await writeFile(join(kbDir, 'good.md'), 'good old');
    await mkdir(join(kbDir, 'bad.md'), { recursive: true });

    const folder = join(testDir, 'source', 'sync-mixed');
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'good.md'), 'good new');
    await writeFile(join(folder, 'bad.md'), 'bad new');

    await expect(syncKnowledgeBase(campaignRoot, [folder])).rejects.toThrow(KbError);

    expect(await readFile(join(kbDir, 'manual.md'), 'utf8')).toBe('manual');
    expect(await readFile(join(kbDir, 'good.md'), 'utf8')).toBe('good old');
    expect((await stat(join(kbDir, 'bad.md'))).isDirectory()).toBe(true);
  });

  const canTestReadOnlyFs = process.platform !== 'win32' && (process.getuid?.() ?? 1) !== 0;

  it.skipIf(!canTestReadOnlyFs)(
    'keeps the backup and reports both errors when the restore fails',
    async () => {
      const kbDir = join(campaignRoot, 'knowledge-base');
      await writeFile(join(kbDir, 'manual.md'), 'manual');
      await writeFile(join(kbDir, 'good.md'), 'good old');
      await mkdir(join(kbDir, 'bad.md'), { recursive: true });

      const folder = join(testDir, 'source', 'sync-restore-fail');
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, 'good.md'), 'good new');
      await writeFile(join(folder, 'bad.md'), 'bad new');

      // The clear (inside the writable KB dir) succeeds, but the restore cannot
      // stage a replacement because the campaign root is read-only.
      await chmod(campaignRoot, 0o555);
      let backupKb: string | undefined;
      try {
        const err = await syncKnowledgeBase(campaignRoot, [folder]).catch((e) => e);
        expect(err).toBeInstanceOf(KbError);
        expect(err.message).toContain('bad.md');
        expect(err.message).toContain('Restore also failed');
        const match = /backed up at (.+)$/.exec(err.message);
        expect(match).not.toBeNull();
        const backup = match?.[1];
        expect(backup).toBeDefined();
        if (!backup) {
          throw new Error('missing backup path');
        }
        backupKb = backup;
        expect(await readFile(join(backupKb, 'manual.md'), 'utf8')).toBe('manual');
        expect(await readFile(join(backupKb, 'good.md'), 'utf8')).toBe('good old');
      } finally {
        await chmod(campaignRoot, 0o755);
        if (backupKb) {
          await rm(dirname(backupKb), { recursive: true, force: true });
        }
      }
    },
  );

  it('fails cleanly when the snapshot itself fails', async () => {
    if (process.platform === 'win32' || (process.getuid?.() ?? 1) === 0) {
      // Permission-based test skipped on Windows/root.
      return;
    }
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'manual.md'), 'manual');
    await writeFile(join(kbDir, 'locked.md'), 'locked');
    await chmod(join(kbDir, 'locked.md'), 0o000);

    const source = await writeSource('clean.md', 'clean');
    const backups = async () =>
      (await readdir(tmpdir())).filter((entry) => entry.startsWith('jho-kb-sync-'));
    const before = await backups();

    try {
      const err = await syncKnowledgeBase(campaignRoot, [source]).catch((e) => e);
      expect(err).toBeInstanceOf(KbError);
      expect(err.message).toMatch(/back up/i);
      // The snapshot failed before the clear, so the KB is untouched.
      expect(await readFile(join(kbDir, 'manual.md'), 'utf8')).toBe('manual');
      // The partial backup is cleaned up.
      const after = await backups();
      expect(after.filter((entry) => !before.includes(entry))).toEqual([]);
    } finally {
      await chmod(join(kbDir, 'locked.md'), 0o600);
    }
  });

  it('cleans up the backup after a successful sync', async () => {
    const kbDir = join(campaignRoot, 'knowledge-base');
    await writeFile(join(kbDir, 'manual.md'), 'manual');
    const source = await writeSource('clean.md', 'clean');

    const backups = async () =>
      (await readdir(tmpdir())).filter((entry) => entry.startsWith('jho-kb-sync-'));
    const before = await backups();

    await syncKnowledgeBase(campaignRoot, [source]);

    // A parallel test could hold a legitimate backup briefly; wait for it to
    // clear, then assert this sync left none behind.
    const deadline = Date.now() + 2000;
    let after = await backups();
    while (after.some((entry) => !before.includes(entry)) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      after = await backups();
    }
    expect(after.filter((entry) => !before.includes(entry))).toEqual([]);
  });

  it('contains an unreadable subdirectory and still records the folder', async () => {
    if (process.platform === 'win32' || (process.getuid?.() ?? 1) === 0) {
      expect(true).toBe(true); // permission-based test skipped on Windows/root
      return;
    }
    const folder = join(testDir, 'source', 'partial-read');
    await mkdir(join(folder, 'good'), { recursive: true });
    await writeFile(join(folder, 'good', 'a.md'), 'a');
    await mkdir(join(folder, 'locked'), { recursive: true });
    await writeFile(join(folder, 'locked', 'b.md'), 'b');
    await chmod(join(folder, 'locked'), 0o000);

    try {
      const result = await ingestKnowledgeBaseBatch(campaignRoot, [folder]);

      expect(result.copied).toEqual(['good/a.md']);
      expect(result.failures).toHaveLength(1);
      expect(result.failures[0]?.code).toBe('COPY_FAILED');
      expect(result.failures[0]?.message).toContain('locked');
      expect(result.ingestedSources).toEqual([folder]);
    } finally {
      await chmod(join(folder, 'locked'), 0o700);
    }
  });

  it('rejects an empty batch', async () => {
    const result = await ingestKnowledgeBaseBatch(campaignRoot, []);

    expect(result.copied).toEqual([]);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]).toMatchObject({ name: '(batch)', code: 'INVALID_REQUEST' });
  });

  it('keeps the legacy single-source ingest overwriting unchanged content', async () => {
    const source = await writeSource('notes.md', 'same');
    await writeFile(join(campaignRoot, 'knowledge-base', 'notes.md'), 'same', 'utf8');

    const copied = await ingestKnowledgeBase(campaignRoot, source);

    expect(copied).toEqual(['notes.md']);
    expect(await readFile(join(campaignRoot, 'knowledge-base', 'notes.md'), 'utf8')).toBe('same');
  });

  it('reports a destination directory as a per-file failure', async () => {
    await mkdir(join(campaignRoot, 'knowledge-base', 'notes.md'), { recursive: true });
    const source = await writeSource('notes.md', 'new content');

    const result = await ingestKnowledgeBaseBatch(campaignRoot, [source]);

    expect(result.copied).toEqual([]);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.code).toBe('COPY_FAILED');
    expect(result.failures[0]?.message).toContain('is a directory');
  });

  it('reports a copy failure and still copies the other files in the batch', async () => {
    // A file where the destination subdirectory should be makes mkdir fail.
    await writeFile(join(campaignRoot, 'knowledge-base', 'sub'), 'not a directory');
    const folder = join(testDir, 'source', 'broken');
    await mkdir(join(folder, 'sub'), { recursive: true });
    await writeFile(join(folder, 'sub', 'notes.md'), 'notes');
    await writeFile(join(folder, 'top.md'), 'top');

    const result = await ingestKnowledgeBaseBatch(campaignRoot, [folder]);

    expect(result.copied).toEqual(['top.md']);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.code).toBe('COPY_FAILED');
    expect(result.failures[0]?.message).toContain('sub/notes.md');
  });

  it('legacy ingest throws KbError for a missing source', async () => {
    const missing = join(testDir, 'source', 'missing.md');

    await expect(ingestKnowledgeBase(campaignRoot, missing)).rejects.toThrow(KbError);
    await expect(ingestKnowledgeBase(campaignRoot, missing)).rejects.toThrow('Source not found');
  });
});

describe('kb-ingest re-sync skip records', () => {
  it('builds a SOURCE_NOT_FOUND skip from the failure', () => {
    expect(
      toSyncSkip('/gone', {
        name: '/gone',
        code: 'SOURCE_NOT_FOUND',
        message: 'Source not found: /gone',
      }),
    ).toEqual({
      source: '/gone',
      code: 'SOURCE_NOT_FOUND',
      message: 'Source not found: /gone',
    });
  });

  it('builds a RESERVED_FILE skip from the failure', () => {
    expect(
      toSyncSkip('/kb/my-voice.md', {
        name: 'my-voice.md',
        code: 'RESERVED_FILE',
        message: '"my-voice.md" is tool-owned and cannot be added.',
      }),
    ).toEqual({
      source: '/kb/my-voice.md',
      code: 'RESERVED_FILE',
      message: '"my-voice.md" is tool-owned and cannot be added.',
    });
  });

  it('builds a NO_SUPPORTED_DOCS skip from the failure', () => {
    expect(
      toSyncSkip('/src', {
        name: '/src',
        code: 'NO_SUPPORTED_DOCS',
        message: 'No supported docs (.pdf, .docx, .md, .txt) found at /src.',
      }),
    ).toEqual({
      source: '/src',
      code: 'NO_SUPPORTED_DOCS',
      message: 'No supported docs (.pdf, .docx, .md, .txt) found at /src.',
    });
  });

  it('builds a NO_SUPPORTED_DOCS skip with the default message when the batch reports no failure', () => {
    expect(toSyncSkip('/src', undefined)).toEqual({
      source: '/src',
      code: 'NO_SUPPORTED_DOCS',
      message: 'No supported documents (PDF, DOCX, MD, TXT) found at /src.',
    });
  });
});
