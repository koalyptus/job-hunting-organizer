import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { access, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createTestServer, getTextContent } from './helpers.js';
import { registerKbAddFiles } from '../../tools/kb-add-files.js';
import { registerKbSources } from '../../tools/kb-sources.js';
import { registerKbUpdate } from '../../tools/kb-update.js';
import { registerTools } from '../../tools.js';
import { createStore } from '../../../storage/index.js';
import {
  createTestCampaign,
  setupTestEnv,
  cleanupTestDir,
} from '../../../../integration-tests/helpers.js';

function encode(name: string, content: string): { name: string; dataBase64: string } {
  return { name, dataBase64: Buffer.from(content, 'utf8').toString('base64') };
}

/**
 * Probe whether a directory resolves names case-insensitively.
 * @param dir - Directory to probe.
 * @returns True when reading a lowercased variant of a probe file succeeds.
 */
async function isCaseInsensitive(dir: string): Promise<boolean> {
  const probe = join(dir, 'JhoCaseProbe.md');
  await writeFile(probe, 'probe');
  try {
    await access(join(dir, 'jhocaseprobe.md'));
    return true;
  } catch {
    return false;
  } finally {
    await rm(probe, { force: true });
  }
}

describe('kb_add_files tool (real core, in-process MCP)', () => {
  let env: Awaited<ReturnType<typeof createTestCampaign>>;
  let restore: () => void;

  beforeEach(async () => {
    env = await createTestCampaign();
    restore = setupTestEnv(env.configHome, env.dataRoot);
  });

  afterEach(async () => {
    restore();
    await cleanupTestDir(env.testHome);
  });

  it('writes base64 files into the knowledge base and records no sources', async () => {
    const { client } = await createTestServer((server) =>
      registerKbAddFiles(server, createStore()),
    );

    const result = await client.callTool({
      name: 'kb_add_files',
      arguments: {
        campaign: 'default',
        files: [encode('notes.md', '# Notes'), encode('sub/tips.txt', 'tip')],
      },
    });

    expect(result.isError ?? false).toBe(false);
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.ok).toBe(true);
    expect(parsed.copied).toEqual(['notes.md', 'sub/tips.txt']);
    expect(parsed.skipped).toEqual([]);
    expect(parsed.ignored).toEqual([]);
    expect(parsed.ingestedSources).toEqual([]);
    expect(parsed.failures).toEqual([]);
    await expect(
      readFile(join(env.dataRoot, 'campaigns', 'default', 'knowledge-base', 'notes.md'), 'utf8'),
    ).resolves.toBe('# Notes');

    const config = JSON.parse(
      await readFile(join(env.dataRoot, 'campaigns', 'default', 'config.json'), 'utf8'),
    ) as { knowledgeBase?: { sources?: string[] } };
    expect(config.knowledgeBase?.sources ?? []).toEqual([]);
  });

  it('reports per-file failures without failing the batch and writes nothing unsafe', async () => {
    const { client } = await createTestServer((server) =>
      registerKbAddFiles(server, createStore()),
    );

    const result = await client.callTool({
      name: 'kb_add_files',
      arguments: {
        campaign: 'default',
        files: [
          encode('good.md', 'good'),
          encode('bad.exe', 'nope'),
          encode('../evil.md', 'escape'),
          encode(join(env.testHome, 'absolute-evil.md'), 'escape'),
          { name: 'broken.md', dataBase64: 'not base64!!' },
          encode('my-voice.md', 'voice'),
        ],
      },
    });

    expect(result.isError ?? false).toBe(false);
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.ok).toBe(true);
    expect(parsed.copied).toEqual(['good.md']);
    expect(parsed.failures.map((failure: { code: string }) => failure.code)).toEqual([
      'UNSUPPORTED_TYPE',
      'INVALID_FILENAME',
      'INVALID_FILENAME',
      'INVALID_BASE64',
      'RESERVED_FILE',
    ]);

    const kbDir = join(env.dataRoot, 'campaigns', 'default', 'knowledge-base');
    await expect(readFile(join(kbDir, 'good.md'), 'utf8')).resolves.toBe('good');
    await expect(readFile(join(kbDir, 'evil.md'), 'utf8')).rejects.toThrow(/ENOENT/);
    await expect(readFile(join(env.testHome, 'absolute-evil.md'), 'utf8')).rejects.toThrow(
      /ENOENT/,
    );
  });

  it('rejects an oversized batch as an MCP error without writing', async () => {
    const { client } = await createTestServer((server) =>
      registerKbAddFiles(server, createStore()),
    );

    const files = Array.from({ length: 21 }, (_, index) => encode(`f${index}.md`, 'x'));
    const result = await client.callTool({
      name: 'kb_add_files',
      arguments: { campaign: 'default', files },
    });

    expect(result.isError).toBe(true);
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('TOO_MANY_FILES');

    const kbDir = join(env.dataRoot, 'campaigns', 'default', 'knowledge-base');
    let entries: string[] = [];
    try {
      entries = await readdir(kbDir);
    } catch {
      entries = [];
    }
    expect(entries).toEqual([]);
  });

  it('rejects an empty batch as an MCP error', async () => {
    const { client } = await createTestServer((server) =>
      registerKbAddFiles(server, createStore()),
    );

    const result = await client.callTool({
      name: 'kb_add_files',
      arguments: { campaign: 'default', files: [] },
    });

    expect(result.isError).toBe(true);
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('INVALID_REQUEST');
  });

  it('reports a re-add as skipped and a replacement as copied', async () => {
    const { client } = await createTestServer((server) =>
      registerKbAddFiles(server, createStore()),
    );

    const first = await client.callTool({
      name: 'kb_add_files',
      arguments: { campaign: 'default', files: [encode('notes.md', 'same')] },
    });
    expect(JSON.parse(getTextContent(first)).copied).toEqual(['notes.md']);

    const again = await client.callTool({
      name: 'kb_add_files',
      arguments: { campaign: 'default', files: [encode('notes.md', 'same')] },
    });
    const parsedAgain = JSON.parse(getTextContent(again));
    expect(parsedAgain.copied).toEqual([]);
    expect(parsedAgain.skipped).toEqual(['notes.md']);

    const replaced = await client.callTool({
      name: 'kb_add_files',
      arguments: { campaign: 'default', files: [encode('notes.md', 'changed')] },
    });
    expect(JSON.parse(getTextContent(replaced)).copied).toEqual(['notes.md']);
  });

  it('refuses a symlink destination and leaves the target untouched', async () => {
    const kbDir = join(env.dataRoot, 'campaigns', 'default', 'knowledge-base');
    await mkdir(kbDir, { recursive: true });
    const outside = join(env.testHome, 'outside.md');
    await writeFile(outside, 'original');
    await symlink(outside, join(kbDir, 'note.md'));

    const { client } = await createTestServer((server) =>
      registerKbAddFiles(server, createStore()),
    );
    const result = await client.callTool({
      name: 'kb_add_files',
      arguments: { campaign: 'default', files: [encode('note.md', 'new')] },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.ok).toBe(true);
    expect(parsed.copied).toEqual([]);
    expect(parsed.failures).toHaveLength(1);
    expect(parsed.failures[0].code).toBe('SYMLINK_DESTINATION');
    await expect(readFile(outside, 'utf8')).resolves.toBe('original');
  });
});

describe('KB tool registration is transport-aware', () => {
  it('exposes kb_add_files and kb_update but not kb_add or kb_sources over HTTP', async () => {
    const { client } = await createTestServer((server) =>
      registerTools(server, createStore(), 'http'),
    );

    const { tools } = await client.listTools();
    const names = tools.map((tool) => tool.name);
    expect(names).toContain('kb_add_files');
    expect(names).toContain('kb_update');
    expect(names).not.toContain('kb_add');
    expect(names).not.toContain('kb_sources');
  });

  it('exposes the path-based tool, kb_sources, and kb_add_files on stdio', async () => {
    const { client } = await createTestServer((server) =>
      registerTools(server, createStore(), 'stdio'),
    );

    const { tools } = await client.listTools();
    const names = tools.map((tool) => tool.name);
    expect(names).toContain('kb_add');
    expect(names).toContain('kb_add_files');
    expect(names).toContain('kb_sources');
    expect(names).toContain('kb_update');
  });
});

describe('kb_add_files review fixes', () => {
  let env: Awaited<ReturnType<typeof createTestCampaign>>;
  let restore: () => void;

  beforeEach(async () => {
    env = await createTestCampaign();
    restore = setupTestEnv(env.configHome, env.dataRoot);
  });

  afterEach(async () => {
    restore();
    await cleanupTestDir(env.testHome);
  });

  it('rejects duplicate names, including case-only variants, before writing', async () => {
    const { client } = await createTestServer((server) =>
      registerKbAddFiles(server, createStore()),
    );
    const kbDir = join(env.dataRoot, 'campaigns', 'default', 'knowledge-base');

    const duplicate = await client.callTool({
      name: 'kb_add_files',
      arguments: {
        campaign: 'default',
        files: [encode('a.md', 'first'), encode('a.md', 'second')],
      },
    });
    expect(duplicate.isError).toBe(true);
    const parsed = JSON.parse(getTextContent(duplicate));
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('INVALID_REQUEST');
    expect(parsed.error.message).toMatch(/duplicate/i);
    await expect(readFile(join(kbDir, 'a.md'), 'utf8')).rejects.toThrow(/ENOENT/);

    const caseVariant = await client.callTool({
      name: 'kb_add_files',
      arguments: {
        campaign: 'default',
        files: [encode('a.md', 'first'), encode('A.md', 'second')],
      },
    });
    expect(caseVariant.isError).toBe(true);
    const parsedCase = JSON.parse(getTextContent(caseVariant));
    expect(parsedCase.ok).toBe(false);
    expect(parsedCase.error.code).toBe('INVALID_REQUEST');
    expect(parsedCase.error.message).toMatch(/duplicate/i);
    await expect(readFile(join(kbDir, 'A.md'), 'utf8')).rejects.toThrow(/ENOENT/);
  });

  it('replaces a case-variant existing file instead of orphaning it', async () => {
    const campaignDir = join(env.dataRoot, 'campaigns', 'default');
    const kbDir = join(campaignDir, 'knowledge-base');
    await mkdir(kbDir, { recursive: true });
    await writeFile(join(kbDir, 'Resume.md'), 'old resume');

    const sourceDir = join(env.testHome, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'source.md'), 'source');
    const configPath = join(campaignDir, 'config.json');
    const config = JSON.parse(await readFile(configPath, 'utf8')) as {
      knowledgeBase: { sources?: string[] };
    };
    config.knowledgeBase.sources = [sourceDir];
    await writeFile(configPath, JSON.stringify(config));

    const { client } = await createTestServer((server) => {
      registerKbAddFiles(server, createStore());
      registerKbUpdate(server, createStore());
    });

    const added = await client.callTool({
      name: 'kb_add_files',
      arguments: { campaign: 'default', files: [encode('resume.md', 'new resume')] },
    });
    expect(added.isError ?? false).toBe(false);
    const parsed = JSON.parse(getTextContent(added));
    expect(parsed.copied).toEqual(['Resume.md']);
    expect(parsed.failures).toEqual([]);

    const updated = await client.callTool({
      name: 'kb_update',
      arguments: { campaign: 'default' },
    });
    expect(updated.isError ?? false).toBe(false);
    const parsedUpdate = JSON.parse(getTextContent(updated));
    expect(parsedUpdate.removed).not.toContain('Resume.md');
    await expect(readFile(join(kbDir, 'Resume.md'), 'utf8')).resolves.toBe('new resume');
    if (await isCaseInsensitive(kbDir)) {
      // The variant path resolves to the same file on case-insensitive filesystems.
      await expect(readFile(join(kbDir, 'resume.md'), 'utf8')).resolves.toBe('new resume');
    } else {
      await expect(readFile(join(kbDir, 'resume.md'), 'utf8')).rejects.toThrow(/ENOENT/);
    }

    const after = JSON.parse(await readFile(configPath, 'utf8')) as {
      knowledgeBase: { pinned?: string[] };
    };
    expect(after.knowledgeBase.pinned).toContain('Resume.md');
  });

  it('replaces a nested case-variant instead of duplicating it', async () => {
    const kbDir = join(env.dataRoot, 'campaigns', 'default', 'knowledge-base');
    await mkdir(join(kbDir, 'sub'), { recursive: true });
    await writeFile(join(kbDir, 'sub', 'Resume.md'), 'old resume');

    const { client } = await createTestServer((server) => {
      registerKbAddFiles(server, createStore());
      registerKbUpdate(server, createStore());
    });

    const added = await client.callTool({
      name: 'kb_add_files',
      arguments: { campaign: 'default', files: [encode('sub/resume.md', 'new resume')] },
    });
    expect(added.isError ?? false).toBe(false);
    const parsed = JSON.parse(getTextContent(added));
    expect(parsed.copied).toEqual(['sub/Resume.md']);
    expect(parsed.failures).toEqual([]);

    const updated = await client.callTool({
      name: 'kb_update',
      arguments: { campaign: 'default' },
    });
    expect(updated.isError ?? false).toBe(false);
    const parsedUpdate = JSON.parse(getTextContent(updated));
    expect(parsedUpdate.removed).not.toContain('sub/Resume.md');
    await expect(readFile(join(kbDir, 'sub', 'Resume.md'), 'utf8')).resolves.toBe('new resume');
    if (await isCaseInsensitive(kbDir)) {
      await expect(readFile(join(kbDir, 'sub', 'resume.md'), 'utf8')).resolves.toBe('new resume');
    } else {
      await expect(readFile(join(kbDir, 'sub', 'resume.md'), 'utf8')).rejects.toThrow(/ENOENT/);
    }

    const config = JSON.parse(
      await readFile(join(env.dataRoot, 'campaigns', 'default', 'config.json'), 'utf8'),
    ) as { knowledgeBase: { pinned?: string[] } };
    expect(config.knowledgeBase.pinned).toContain('sub/Resume.md');
  });

  it('rejects when multiple case variants already exist in the KB', async ({ skip }) => {
    const kbDir = join(env.dataRoot, 'campaigns', 'default', 'knowledge-base');
    await mkdir(kbDir, { recursive: true });
    if (await isCaseInsensitive(kbDir)) {
      // Two case variants cannot coexist on a case-insensitive filesystem.
      skip();
      return;
    }
    await writeFile(join(kbDir, 'Resume.md'), 'old one');
    await writeFile(join(kbDir, 'resume.md'), 'other one');

    const { client } = await createTestServer((server) =>
      registerKbAddFiles(server, createStore()),
    );

    const result = await client.callTool({
      name: 'kb_add_files',
      arguments: { campaign: 'default', files: [encode('Resume.md', 'new one')] },
    });
    expect(result.isError).toBe(true);
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('INVALID_REQUEST');
    expect(parsed.error.message).toMatch(/Multiple knowledge-base entries/);
    await expect(readFile(join(kbDir, 'Resume.md'), 'utf8')).resolves.toBe('old one');
    await expect(readFile(join(kbDir, 'resume.md'), 'utf8')).resolves.toBe('other one');
  });

  it('preserves an uploaded root file when a later kb_update resyncs from sources', async () => {
    const campaignDir = join(env.dataRoot, 'campaigns', 'default');
    const configPath = join(campaignDir, 'config.json');
    const sourceDir = join(env.testHome, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'source.md'), 'from source');

    const config = JSON.parse(await readFile(configPath, 'utf8')) as {
      knowledgeBase: { dir: string; sources?: string[]; pinned?: string[] };
    };
    config.knowledgeBase.sources = [sourceDir];
    await writeFile(configPath, JSON.stringify(config));

    const { client } = await createTestServer((server) => {
      registerKbAddFiles(server, createStore());
      registerKbUpdate(server, createStore());
    });

    const added = await client.callTool({
      name: 'kb_add_files',
      arguments: { campaign: 'default', files: [encode('notes.md', 'uploaded')] },
    });
    expect(added.isError ?? false).toBe(false);
    expect(JSON.parse(getTextContent(added)).copied).toEqual(['notes.md']);

    const updated = await client.callTool({
      name: 'kb_update',
      arguments: { campaign: 'default' },
    });
    expect(updated.isError ?? false).toBe(false);
    const parsed = JSON.parse(getTextContent(updated));
    expect(parsed.removed).not.toContain('notes.md');
    await expect(readFile(join(campaignDir, 'knowledge-base', 'notes.md'), 'utf8')).resolves.toBe(
      'uploaded',
    );

    const after = JSON.parse(await readFile(configPath, 'utf8')) as {
      knowledgeBase: { pinned?: string[] };
    };
    expect(after.knowledgeBase.pinned).toContain('notes.md');
  });
});

describe('kb_sources tool (real core, in-process MCP)', () => {
  let env: Awaited<ReturnType<typeof createTestCampaign>>;
  let restore: () => void;

  beforeEach(async () => {
    env = await createTestCampaign();
    restore = setupTestEnv(env.configHome, env.dataRoot);
  });

  afterEach(async () => {
    restore();
    await cleanupTestDir(env.testHome);
  });

  it('lists recorded sources and separates present from missing', async () => {
    const campaignDir = join(env.dataRoot, 'campaigns', 'default');
    const existing = join(env.testHome, 'existing.md');
    await writeFile(existing, 'source');
    const configPath = join(campaignDir, 'config.json');
    const config = JSON.parse(await readFile(configPath, 'utf8')) as {
      knowledgeBase: { dir: string; sources?: string[] };
    };
    config.knowledgeBase.sources = [existing, join(env.testHome, 'gone.md')];
    await writeFile(configPath, JSON.stringify(config));

    const { client } = await createTestServer((server) => registerKbSources(server, createStore()));
    const result = await client.callTool({
      name: 'kb_sources',
      arguments: { campaign: 'default' },
    });

    expect(result.isError ?? false).toBe(false);
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.ok).toBe(true);
    expect(parsed.sources).toEqual([existing, join(env.testHome, 'gone.md')]);
    expect(parsed.present).toEqual([existing]);
    expect(parsed.missing).toEqual([join(env.testHome, 'gone.md')]);
  });
});
