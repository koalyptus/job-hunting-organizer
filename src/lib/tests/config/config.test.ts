import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import {
  loadGlobalConfig,
  loadCampaignConfig,
  getConfig,
  updateCampaignConfig,
  updateGlobalConfig,
  clearConfigCache,
} from '../../config/config.js';
import { resolve, join } from 'node:path';
import { mkdtemp, rm, writeFile, mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { DEFAULT_CONFIG_FILENAME } from '../../paths.js';
import type { GlobalConfig, LlmConfig } from '../../../core/types.js';

describe('config', () => {
  let testHome: string;
  let originalHome: string | undefined;
  let originalUserProfile: string | undefined;
  let originalJhoData: string | undefined;
  let originalJhoConfigHome: string | undefined;
  let originalJhoDefaultCampaign: string | undefined;

  beforeEach(async () => {
    // Use a temporary directory for testing
    originalHome = process.env['HOME'];
    originalUserProfile = process.env['USERPROFILE'];
    originalJhoData = process.env['JHO_DATA'];
    originalJhoConfigHome = process.env['JHO_CONFIG_HOME'];
    originalJhoDefaultCampaign = process.env['JHO_DEFAULT_CAMPAIGN'];
    testHome = await mkdtemp(`${tmpdir()}/jho-test-`);
    process.env['HOME'] = testHome;
    process.env['USERPROFILE'] = testHome;
    delete process.env['JHO_DATA'];
    delete process.env['JHO_CONFIG_HOME'];
    delete process.env['JHO_DEFAULT_CAMPAIGN'];
    clearConfigCache();
  });

  afterEach(async () => {
    if (originalHome === undefined) {
      delete process.env['HOME'];
    } else {
      process.env['HOME'] = originalHome;
    }
    if (originalUserProfile === undefined) {
      delete process.env['USERPROFILE'];
    } else {
      process.env['USERPROFILE'] = originalUserProfile;
    }
    if (originalJhoData === undefined) {
      delete process.env['JHO_DATA'];
    } else {
      process.env['JHO_DATA'] = originalJhoData;
    }
    if (originalJhoConfigHome === undefined) {
      delete process.env['JHO_CONFIG_HOME'];
    } else {
      process.env['JHO_CONFIG_HOME'] = originalJhoConfigHome;
    }
    if (originalJhoDefaultCampaign === undefined) {
      delete process.env['JHO_DEFAULT_CAMPAIGN'];
    } else {
      process.env['JHO_DEFAULT_CAMPAIGN'] = originalJhoDefaultCampaign;
    }
    clearConfigCache();
    await rm(testHome, { recursive: true, force: true });
  });

  it('loads global config with defaults', () => {
    const config = loadGlobalConfig();
    expect(config.version).toBe(1);
    expect(Array.isArray(config.llm)).toBe(true);
    expect(config.llm).toHaveLength(1);
    expect(config.llm[0]!.baseUrl).toBe('http://localhost:11434/v1');
    expect(config.llm[0]!.model).toBe('llama3.1');
    expect(config.llm[0]!.apiKey).toBe('no-key');
    expect(config.llm[0]!.tags).toBeUndefined();
    expect(config.logging.redactPaths).toContain('llm[*].apiKey');
    expect(config.logging.redactPaths).not.toContain('config.llm.apiKey');
  });

  it('merges a legacy redactPaths list with LLM-aware paths', async () => {
    const configHome = resolve(testHome, '.job-hunting-organizer');
    await mkdir(configHome, { recursive: true });
    await writeFile(
      resolve(configHome, DEFAULT_CONFIG_FILENAME),
      JSON.stringify({
        version: 1,
        dataRoot: '/tmp/data',
        llm: [
          {
            baseUrl: 'http://old:11434/v1',
            apiKey: 'legacy-key',
            model: 'old-model',
            timeoutMs: 60_000,
          },
        ],
        logging: {
          level: 'info',
          disableFileLogging: false,
          redactPaths: ['config.llm.apiKey', 'custom.path'],
        },
      }),
      'utf8',
    );
    clearConfigCache();

    const config = loadGlobalConfig();
    const paths = config.logging.redactPaths;
    expect(paths).toContain('llm[*].apiKey');
    expect(paths).toContain('*.llm[*].apiKey');
    expect(paths).toContain('llm.apiKey');
    expect(paths).toContain('*.llm.apiKey');
    expect(paths).toContain('custom.path');
  });

  it('persists merged redactPaths when updating a legacy config', async () => {
    const configHome = resolve(testHome, '.job-hunting-organizer');
    await mkdir(configHome, { recursive: true });
    await writeFile(
      resolve(configHome, DEFAULT_CONFIG_FILENAME),
      JSON.stringify({
        version: 1,
        dataRoot: '/tmp/data',
        llm: [
          {
            baseUrl: 'http://old:11434/v1',
            apiKey: 'legacy-key',
            model: 'old-model',
            timeoutMs: 60_000,
          },
        ],
        logging: {
          level: 'info',
          disableFileLogging: false,
          redactPaths: ['config.llm.apiKey'],
        },
      }),
      'utf8',
    );
    clearConfigCache();

    updateGlobalConfig({
      logging: {
        level: 'info',
        disableFileLogging: false,
        redactPaths: ['config.llm.apiKey'],
      },
    });

    const written = JSON.parse(
      await readFile(resolve(configHome, DEFAULT_CONFIG_FILENAME), 'utf8'),
    ) as { logging: { redactPaths: string[] } };
    expect(written.logging.redactPaths).toContain('llm[*].apiKey');
    expect(written.logging.redactPaths).toContain('*.llm[*].apiKey');
    expect(written.logging.redactPaths).toContain('llm.apiKey');
    expect(written.logging.redactPaths).toContain('*.llm.apiKey');
  });

  it('respects JHO_DATA environment variable', () => {
    const customRoot = resolve(testHome, 'custom-jho-data');
    process.env.JHO_DATA = customRoot;

    const config = loadGlobalConfig();
    expect(config.dataRoot).toBe(customRoot);
  });

  it('loads campaign config', () => {
    const campaign = loadCampaignConfig('test-campaign');
    // Should have default values from schema
    expect(campaign.version).toBe(2);
    expect('profile' in campaign).toBe(false);
    expect('applied' in campaign).toBe(false);
  });

  it('global and campaign keys are disjoint', () => {
    const { global, campaign } = getConfig('test');
    // Global must NOT carry per-campaign fields.
    expect('profile' in global).toBe(false);
    expect('cv' in global).toBe(false);
    expect('applied' in global).toBe(false);
    expect('knowledgeBase' in global).toBe(false);
    // Campaign must NOT carry global fields.
    expect('llm' in campaign).toBe(false);
    expect('github' in campaign).toBe(false);
    expect('logging' in campaign).toBe(false);
  });

  it('getConfig uses default campaign name when not specified', () => {
    updateCampaignConfig('default', { cv: { path: '/campaign/cv.pdf' } });

    const { campaign } = getConfig(); // no campaign name specified
    expect(campaign.cv.path).toBe('/campaign/cv.pdf');
  });

  it('drops removed keys when a campaign config is next written', async () => {
    const campaignRoot = resolve(testHome, 'job-hunting-organizer-data', 'campaigns', 'default');
    await mkdir(campaignRoot, { recursive: true });
    await writeFile(
      join(campaignRoot, 'config.json'),
      JSON.stringify({
        version: 1,
        profile: { path: '/old/profile.md' },
        applied: { dir: '/old/applied' },
        cv: { path: '' },
        linkedin: { url: '' },
        knowledgeBase: { dir: '', sources: [] },
      }),
    );
    clearConfigCache();

    updateCampaignConfig('default', { cv: { path: '/new/cv.pdf' } });

    const written = JSON.parse(await readFile(join(campaignRoot, 'config.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    expect(written.version).toBe(2);
    expect('profile' in written).toBe(false);
    expect('applied' in written).toBe(false);
    expect((written.cv as { path: string }).path).toBe('/new/cv.pdf');
  });

  it('global config does not default profile / cv / applied / knowledgeBase', () => {
    const global = loadGlobalConfig();
    expect('profile' in global).toBe(false);
    expect('cv' in global).toBe(false);
    expect('applied' in global).toBe(false);
    expect('knowledgeBase' in global).toBe(false);
  });

  it('rejects a global config file with a wrong schema version', async () => {
    // Write a config file directly to disk with an outdated
    // schema version. The loader must surface a clear error
    // rather than silently defaulting.
    const configHome = resolve(testHome, '.job-hunting-organizer');
    await mkdir(configHome, { recursive: true });
    await writeFile(
      resolve(configHome, DEFAULT_CONFIG_FILENAME),
      JSON.stringify({ version: 0 }),
      'utf8',
    );

    expect(() => loadGlobalConfig()).toThrowError(/migration|schema version/i);
  });

  it('rejects a campaign config file with a wrong schema version', async () => {
    const campaignRoot = resolve(testHome, 'job-hunting-organizer-data', 'campaigns', 'stale');
    await mkdir(campaignRoot, { recursive: true });
    await writeFile(
      resolve(campaignRoot, DEFAULT_CONFIG_FILENAME),
      JSON.stringify({ version: 0, profile: {}, cv: {}, applied: {}, knowledgeBase: {} }),
      'utf8',
    );

    expect(() => loadCampaignConfig('stale')).toThrowError(/migration|schema version/i);
  });

  it('falls back to defaults and warns on corrupted global config JSON (non-ENOENT)', async () => {
    const configHome = resolve(testHome, '.job-hunting-organizer');
    await mkdir(configHome, { recursive: true });
    await writeFile(resolve(configHome, DEFAULT_CONFIG_FILENAME), '{ not json', 'utf8');
    clearConfigCache();
    const config = loadGlobalConfig();
    expect(config.version).toBe(1);
    expect(config.llm).toHaveLength(1);
    expect(config.llm[0]!.model).toBe('llama3.1');
  });

  it('falls back to defaults and warns on corrupted campaign config JSON (non-ENOENT)', async () => {
    const campaignRoot = resolve(testHome, 'job-hunting-organizer-data', 'campaigns', 'corrupt');
    await mkdir(campaignRoot, { recursive: true });
    await writeFile(resolve(campaignRoot, DEFAULT_CONFIG_FILENAME), '{ bad json', 'utf8');
    clearConfigCache();
    const config = loadCampaignConfig('corrupt');
    expect(config.version).toBe(2);
  });

  it('retries after corrupted file then valid file (cache invalidation)', async () => {
    const configHome = resolve(testHome, '.job-hunting-organizer');
    await mkdir(configHome, { recursive: true });
    await writeFile(resolve(configHome, DEFAULT_CONFIG_FILENAME), '{ bad', 'utf8');
    clearConfigCache();
    const first = loadGlobalConfig();
    expect(first.version).toBe(1);
    // overwrite with valid config and clear cache
    await writeFile(
      resolve(configHome, DEFAULT_CONFIG_FILENAME),
      JSON.stringify({ version: 1, llm: { model: 'custom-model' } }),
      'utf8',
    );
    clearConfigCache();
    const second = loadGlobalConfig();
    expect(second.llm).toHaveLength(1);
    expect(second.llm[0]!.model).toBe('custom-model');
  });

  it('normalizes a legacy single-object llm on read', async () => {
    const configHome = resolve(testHome, '.job-hunting-organizer');
    await mkdir(configHome, { recursive: true });
    await writeFile(
      resolve(configHome, DEFAULT_CONFIG_FILENAME),
      JSON.stringify({
        version: 1,
        dataRoot: '/tmp/data',
        llm: {
          baseUrl: 'http://old:11434/v1',
          apiKey: 'old-key',
          model: 'old-model',
          timeoutMs: 60_000,
        },
      }),
      'utf8',
    );
    clearConfigCache();

    const config = loadGlobalConfig();
    expect(Array.isArray(config.llm)).toBe(true);
    expect(config.llm).toHaveLength(1);
    expect(config.llm[0]!.baseUrl).toBe('http://old:11434/v1');
    expect(config.llm[0]!.apiKey).toBe('old-key');
    expect(config.llm[0]!.model).toBe('old-model');
    expect(config.llm[0]!.timeoutMs).toBe(60_000);
  });

  it('writes llm as an array when updating a legacy single-object config', async () => {
    const configHome = resolve(testHome, '.job-hunting-organizer');
    await mkdir(configHome, { recursive: true });
    await writeFile(
      resolve(configHome, DEFAULT_CONFIG_FILENAME),
      JSON.stringify({
        version: 1,
        dataRoot: '/tmp/data',
        llm: {
          baseUrl: 'http://old:11434/v1',
          apiKey: 'old-key',
          model: 'old-model',
          timeoutMs: 60_000,
        },
      }),
      'utf8',
    );
    clearConfigCache();

    updateGlobalConfig({ dataRoot: '/tmp/data' });

    const written = JSON.parse(
      await readFile(resolve(configHome, DEFAULT_CONFIG_FILENAME), 'utf8'),
    ) as {
      llm: unknown;
    };
    expect(Array.isArray(written.llm)).toBe(true);
    expect(written.llm).toEqual([
      {
        baseUrl: 'http://old:11434/v1',
        apiKey: 'old-key',
        model: 'old-model',
        timeoutMs: 60_000,
      },
    ]);
  });

  async function seedLlm(entries: unknown): Promise<void> {
    const configHome = resolve(testHome, '.job-hunting-organizer');
    await mkdir(configHome, { recursive: true });
    await writeFile(
      resolve(configHome, DEFAULT_CONFIG_FILENAME),
      JSON.stringify({ version: 1, dataRoot: '/tmp/data', llm: entries }),
      'utf8',
    );
    clearConfigCache();
  }

  async function seedGithub(github: unknown): Promise<void> {
    const configHome = resolve(testHome, '.job-hunting-organizer');
    await mkdir(configHome, { recursive: true });
    await writeFile(
      resolve(configHome, DEFAULT_CONFIG_FILENAME),
      JSON.stringify({ version: 1, dataRoot: '/tmp/data', github }),
      'utf8',
    );
    clearConfigCache();
  }

  it('merges a partial llm entry and keeps the omitted apiKey', async () => {
    await seedLlm([
      {
        baseUrl: 'http://one:11434/v1',
        apiKey: 'first-key',
        model: 'first-model',
        timeoutMs: 60_000,
        tags: ['first-tag'],
      },
      {
        baseUrl: 'http://two:11434/v1',
        apiKey: 'second-key',
        model: 'second-model',
        timeoutMs: 60_000,
        tags: ['second-tag'],
      },
    ]);

    updateGlobalConfig({
      llm: [{ previousIndex: 0, model: 'renamed' }, { previousIndex: 1 }] as unknown as LlmConfig[],
    });

    const config = loadGlobalConfig();
    expect(config.llm).toEqual([
      {
        baseUrl: 'http://one:11434/v1',
        apiKey: 'first-key',
        model: 'renamed',
        timeoutMs: 60_000,
        tags: ['first-tag'],
      },
      {
        baseUrl: 'http://two:11434/v1',
        apiKey: 'second-key',
        model: 'second-model',
        timeoutMs: 60_000,
        tags: ['second-tag'],
      },
    ]);
    expect(config.llm[0]).not.toHaveProperty('previousIndex');
  });

  it('reorders the llm list by previousIndex and keeps each entry key', async () => {
    await seedLlm([
      {
        baseUrl: 'http://one:11434/v1',
        apiKey: 'first-key',
        model: 'first-model',
        timeoutMs: 60_000,
      },
      {
        baseUrl: 'http://two:11434/v1',
        apiKey: 'second-key',
        model: 'second-model',
        timeoutMs: 60_000,
      },
    ]);

    updateGlobalConfig({
      llm: [
        { previousIndex: 1, model: 'second-renamed' },
        { previousIndex: 0, model: 'first-renamed' },
      ] as unknown as LlmConfig[],
    });

    const config = loadGlobalConfig();
    expect(config.llm.map((entry) => entry.model)).toEqual(['second-renamed', 'first-renamed']);
    expect(config.llm[0]?.apiKey).toBe('second-key');
    expect(config.llm[1]?.apiKey).toBe('first-key');
  });

  it('appends new llm entries without previousIndex', async () => {
    await seedLlm([
      {
        baseUrl: 'http://one:11434/v1',
        apiKey: 'first-key',
        model: 'first-model',
        timeoutMs: 60_000,
      },
    ]);

    updateGlobalConfig({
      llm: [
        { previousIndex: 0, model: 'first-renamed' },
        {
          baseUrl: 'http://new:11434/v1',
          apiKey: 'new-key',
          model: 'new-model',
          timeoutMs: 30_000,
        },
      ] as unknown as LlmConfig[],
    });

    const config = loadGlobalConfig();
    expect(config.llm).toHaveLength(2);
    expect(config.llm[0]?.apiKey).toBe('first-key');
    expect(config.llm[1]).toEqual({
      baseUrl: 'http://new:11434/v1',
      apiKey: 'new-key',
      model: 'new-model',
      timeoutMs: 30_000,
    });
  });

  it('clears the llm list when the patch is empty', async () => {
    await seedLlm([
      {
        baseUrl: 'http://one:11434/v1',
        apiKey: 'first-key',
        model: 'first-model',
        timeoutMs: 60_000,
      },
    ]);

    updateGlobalConfig({ llm: [] });

    expect(loadGlobalConfig().llm).toEqual([]);
  });

  it('patches the first entry when the llm patch is a legacy object', async () => {
    await seedLlm({
      baseUrl: 'http://old:11434/v1',
      apiKey: 'old-key',
      model: 'old-model',
      timeoutMs: 60_000,
    });

    updateGlobalConfig({
      llm: { model: 'renamed' },
    } as unknown as Partial<GlobalConfig>);

    const config = loadGlobalConfig();
    expect(Array.isArray(config.llm)).toBe(true);
    expect(config.llm).toEqual([
      { baseUrl: 'http://old:11434/v1', apiKey: 'old-key', model: 'renamed', timeoutMs: 60_000 },
    ]);
  });

  it('rejects a patch that reuses a previousIndex', async () => {
    await seedLlm([
      {
        baseUrl: 'http://one:11434/v1',
        apiKey: 'first-key',
        model: 'first-model',
        timeoutMs: 60_000,
      },
      {
        baseUrl: 'http://two:11434/v1',
        apiKey: 'second-key',
        model: 'second-model',
        timeoutMs: 60_000,
      },
    ]);

    expect(() =>
      updateGlobalConfig({
        llm: [{ previousIndex: 0 }, { previousIndex: 0 }] as unknown as LlmConfig[],
      }),
    ).toThrow('exactly once');

    expect(loadGlobalConfig().llm).toHaveLength(2);
  });

  it('rejects a previousIndex outside the current list', async () => {
    await seedLlm([
      {
        baseUrl: 'http://one:11434/v1',
        apiKey: 'first-key',
        model: 'first-model',
        timeoutMs: 60_000,
      },
    ]);

    expect(() =>
      updateGlobalConfig({ llm: [{ previousIndex: 5 }] as unknown as LlmConfig[] }),
    ).toThrow('exactly once');
  });

  it('clears llm tags when the patch sends an empty array', async () => {
    await seedLlm([
      {
        baseUrl: 'http://one:11434/v1',
        apiKey: 'first-key',
        model: 'first-model',
        timeoutMs: 60_000,
        tags: ['first-tag'],
      },
    ]);

    updateGlobalConfig({
      llm: [{ previousIndex: 0, tags: [] }] as unknown as LlmConfig[],
    });

    expect(loadGlobalConfig().llm[0]?.tags).toEqual([]);
  });

  it('rejects a non-integer previousIndex instead of treating it as a new entry', async () => {
    await seedLlm([
      {
        baseUrl: 'http://one:11434/v1',
        apiKey: 'first-key',
        model: 'first-model',
        timeoutMs: 60_000,
      },
    ]);

    for (const value of ['0', 1.5, null]) {
      expect(() =>
        updateGlobalConfig({
          llm: [{ previousIndex: value }] as unknown as LlmConfig[],
        }),
      ).toThrow('must be an integer');
    }

    expect(loadGlobalConfig().llm).toHaveLength(1);
  });

  it('rejects an llm patch that is neither an array nor an object', async () => {
    await seedLlm([
      {
        baseUrl: 'http://one:11434/v1',
        apiKey: 'first-key',
        model: 'first-model',
        timeoutMs: 60_000,
      },
    ]);

    expect(() => updateGlobalConfig({ llm: 'nope' } as unknown as Partial<GlobalConfig>)).toThrow(
      'expected an array or an object',
    );
  });

  it('rejects a non-object entry in the llm patch', async () => {
    await seedLlm([
      {
        baseUrl: 'http://one:11434/v1',
        apiKey: 'first-key',
        model: 'first-model',
        timeoutMs: 60_000,
      },
    ]);

    expect(() =>
      updateGlobalConfig({ llm: ['nope'] } as unknown as Partial<GlobalConfig>),
    ).toThrow();
  });

  it('merges a partial github patch and keeps the omitted token', async () => {
    await seedGithub({ user: 'octocat', token: 'gh-secret', repos: ['octocat/repo'] });

    updateGlobalConfig({
      github: { user: 'new-user', repos: [] },
    } as unknown as Partial<GlobalConfig>);

    expect(loadGlobalConfig().github).toEqual({
      user: 'new-user',
      token: 'gh-secret',
      repos: [],
    });
  });

  it('replaces the github token when the patch supplies one', async () => {
    await seedGithub({ user: 'octocat', token: 'gh-secret', repos: ['octocat/repo'] });

    updateGlobalConfig({ github: { token: 'gh-new' } } as unknown as Partial<GlobalConfig>);

    expect(loadGlobalConfig().github).toEqual({
      user: 'octocat',
      token: 'gh-new',
      repos: ['octocat/repo'],
    });
  });

  it('rejects a github patch that is not an object', async () => {
    await seedGithub({ user: 'octocat', token: 'gh-secret', repos: [] });

    expect(() =>
      updateGlobalConfig({ github: 'nope' } as unknown as Partial<GlobalConfig>),
    ).toThrow('expected an object');

    expect(loadGlobalConfig().github.token).toBe('gh-secret');
  });
});
