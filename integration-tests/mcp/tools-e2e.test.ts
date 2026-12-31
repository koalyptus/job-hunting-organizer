import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { join } from 'node:path';
import { writeFile, mkdir, readFile, stat } from 'node:fs/promises';
import { createTestServer, getTextContent } from '../../src/mcp/tests/tools/helpers.js';
import { registerTrackApplication } from '../../src/mcp/tools/track-application.js';
import { registerListApplications } from '../../src/mcp/tools/list-applications.js';
import { registerShowApplication } from '../../src/mcp/tools/show-application.js';
import { registerAddInterview } from '../../src/mcp/tools/add-interview.js';
import { registerMarkInterview } from '../../src/mcp/tools/mark-interview.js';
import { registerListInterviews } from '../../src/mcp/tools/list-interviews.js';
import { registerGetRoot } from '../../src/mcp/tools/get-root.js';
import { registerGetCampaign } from '../../src/mcp/tools/get-campaign.js';
import { registerListCampaigns } from '../../src/mcp/tools/list-campaigns.js';
import { registerReadConfig } from '../../src/mcp/tools/read-config.js';
import { registerDoctor } from '../../src/mcp/tools/doctor-tool.js';
import { registerRemoveApplication } from '../../src/mcp/tools/remove-application.js';
import { registerRenameApplication } from '../../src/mcp/tools/rename-application.js';
import { registerAggregateRetros } from '../../src/mcp/tools/aggregate-retros.js';
import { registerAnswerQuestion } from '../../src/mcp/tools/answer-question.js';
import { registerAppendRetro } from '../../src/mcp/tools/append-retro-tool.js';
import { registerCoverLetter, registerReadCoverLetter } from '../../src/mcp/tools/cover-letter.js';
import { registerExtractJd } from '../../src/mcp/tools/extract-jd.js';
import { registerGetStats } from '../../src/mcp/tools/get-stats.js';
import { registerInit } from '../../src/mcp/tools/init-tool.js';
import { registerKbAdd } from '../../src/mcp/tools/kb-add.js';
import { registerKbUpdate } from '../../src/mcp/tools/kb-update.js';
import { registerOwnership } from '../../src/mcp/tools/ownership-tool.js';
import { registerPostMortem } from '../../src/mcp/tools/post-mortem.js';
import { registerPrepare } from '../../src/mcp/tools/prepare-tool.js';
import { registerReadCampaignConfig } from '../../src/mcp/tools/read-campaign-config.js';
import { registerReadLogs } from '../../src/mcp/tools/read-logs.js';
import { registerReadPrep } from '../../src/mcp/tools/read-prep.js';
import { registerReadProfile } from '../../src/mcp/tools/read-profile.js';
import { registerReadQa } from '../../src/mcp/tools/read-qa.js';
import { registerReadRetro } from '../../src/mcp/tools/read-retro.js';
import { registerRemoveCampaign } from '../../src/mcp/tools/remove-campaign.js';
import { registerRenameCampaign } from '../../src/mcp/tools/rename-campaign.js';
import { registerRepair } from '../../src/mcp/tools/repair-tool.js';
import { registerUpdateCampaignConfig } from '../../src/mcp/tools/update-campaign-config.js';
import { registerUpdateConfig } from '../../src/mcp/tools/update-config.js';
import { registerUpdateProfile } from '../../src/mcp/tools/update-profile.js';
import { createStore } from '../../src/storage/index.js';
import {
  createApplication,
  readApplication,
  listApplications,
  updateApplication,
} from '../../src/workflow/applications/applications.js';
import type { TestEnv } from '../helpers.js';
import { createTestCampaign, setupTestEnv, cleanupTestDir } from '../helpers.js';

import { mockLlmResponse, mockLlmJsonResponse } from '../mocks.js';

const mockChatComplete = vi.hoisted(() => vi.fn());

vi.mock('../../src/core/llm.js', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    chatComplete: mockChatComplete,
    defaultLlmConfigs: vi.fn(() => ({
      baseUrl: 'https://api.test.com/v1',
      apiKey: 'sk-test',
      model: 'gpt-4o-mini',
      timeoutMs: 300_000,
    })),
  };
});

vi.mock('../../src/workflow/prompts.js', () => ({
  loadPromptTemplate: vi.fn(async () => ({
    body: 'You are a job-hunting coach.',
    temperature: 0.6,
  })),
  loadPromptTemplateWithVoice: vi.fn(async () => ({
    body: 'You are a job-hunting coach.',
    temperature: 0.6,
  })),
}));

// The init tool builds a profile, which fetches the GitHub API. Stub the
// client so the suite never reaches the network (the fixture's placeholder
// user does not exist, and a real request would be flaky and non-hermetic).
vi.mock('../../src/core/github.js', () => ({
  fetchGithubUser: vi.fn(async (user: string) => ({
    login: user,
    name: 'Test User',
    bio: 'Test bio',
    public_repos: 1,
  })),
  fetchGithubRepos: vi.fn(async () => [
    {
      name: 'sample-repo',
      description: 'A sample repo',
      language: 'TypeScript',
      stargazers_count: 1,
      fork: false,
      archived: false,
    },
  ]),
}));

vi.mock('../../src/lib/logger/logger.js', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    getRootLogger: vi.fn(() => ({
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      flush: vi.fn(),
      child: vi.fn(() => ({
        debug: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        flush: vi.fn(),
      })),
    })),
    moduleLogger: vi.fn(() => ({
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      child: vi.fn(),
    })),
    childLogger: vi.fn(() => ({
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    })),
  };
});

async function createProfile(dataRoot: string, campaign = 'default'): Promise<void> {
  const campaignDir = join(dataRoot, 'campaigns', campaign);
  await writeFile(
    join(campaignDir, 'profile.md'),
    [
      '# Profile',
      '',
      '## Target roles',
      '',
      '### Senior Software Engineer [P1]',
      '- Level: Senior',
      '- Domain: Web',
      '- Stack: TypeScript, React, Node.js',
      '- Work style: Remote',
      '- Compensation: $150k-$180k',
      '- Notes: Strong backend focus',
    ].join('\n'),
  );
}

async function createRetroFile(appliedDir: string, slug: string): Promise<void> {
  const retroContent = [
    '<!-- jho:retro -->',
    '',
    '# Retro — Test App @ TestCo',
    '',
    '## Retro for interview: 2026-07-01 — Interview #1 [rejected]',
    '',
    '- Date: 2026-07-01',
    '- Interview id: 1',
    '- Status at the time: rejected',
    '',
    '### Weak topics',
    '',
    '- System design',
    '- Behavioural answers',
    '',
    '### Other notes',
    '',
    'Need to practice more.',
    '',
    '### Learning plan',
    '',
    'Focus on distributed systems and STAR method.',
  ].join('\n');
  await writeFile(join(appliedDir, slug, 'retro.md'), retroContent);
}

async function createPrepFile(appliedDir: string, slug: string): Promise<void> {
  const prepContent = [
    '<!-- jho:prepare -->',
    '',
    '# Prep plan',
    '',
    '## Topics',
    '',
    '### TypeScript (depth 2)',
    '',
    '**What to know:**',
    '- Advanced types',
    '',
    '**Resources:**',
    '- TypeScript handbook',
    '',
    '**Estimated time:** 2h',
  ].join('\n');
  await writeFile(join(appliedDir, slug, 'prepare.md'), prepContent);
}

async function createQaFile(appliedDir: string, slug: string): Promise<void> {
  const qaContent = [
    '# Q&A — Test App @ TestCo',
    '',
    '## 2026-07-01 10:00 — "Tell me about yourself" [text]',
    '',
    '- Source: application form',
    '- Answer:',
    '  > I am a software engineer with 5 years of experience.',
  ].join('\n');
  await writeFile(join(appliedDir, slug, 'qa.md'), qaContent);
}

describe('MCP tool handlers: track_application (real core)', () => {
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

  it('updates application status via track handler', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'Existing App',
      company: 'ExistingCo',
    });

    const { client } = await createTestServer(registerTrackApplication);

    const result = await client.callTool({
      name: 'track_application',
      arguments: { campaign: 'default', slug, status: 'interview', salary: '$100k' },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.slug).toBe(slug);
    expect(parsed.changed).toBe(true);

    const app = await readApplication(env.appliedDir, slug);
    expect(app.frontmatter.status).toBe('interview');
    expect(app.frontmatter.salary).toBe('$100k');
  });
});

describe('MCP tool handlers: list_applications (real core)', () => {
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

  it('lists all applications', async () => {
    await createApplication({ appliedDir: env.appliedDir, title: 'App A', company: 'Co A' });
    await createApplication({ appliedDir: env.appliedDir, title: 'App B', company: 'Co B' });

    const { client } = await createTestServer(registerListApplications);

    const result = await client.callTool({
      name: 'list_applications',
      arguments: { campaign: 'default' },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.entries).toHaveLength(2);
  });

  it('filters by status', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'App',
      company: 'Co',
    });
    await updateApplication(env.appliedDir, slug, { status: 'interview' });

    const { client } = await createTestServer(registerListApplications);

    const result = await client.callTool({
      name: 'list_applications',
      arguments: { campaign: 'default', status: 'interview' },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.entries[0]!.slug).toBe(slug);
  });
});

describe('MCP tool handlers: show_application (real core)', () => {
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

  it('shows application details', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'Show Me',
      company: 'ShowCo',
      location: 'Remote',
    });

    const { client } = await createTestServer(registerShowApplication);

    const result = await client.callTool({
      name: 'show_application',
      arguments: { campaign: 'default', slug },
    });

    const text = getTextContent(result);
    expect(text).toContain('Show Me');
    expect(text).toContain('ShowCo');
    expect(text).toContain('Remote');
  });

  it('returns error for nonexistent application', async () => {
    const { client } = await createTestServer(registerShowApplication);

    const result = await client.callTool({
      name: 'show_application',
      arguments: { campaign: 'default', slug: 'nonexistent' },
    });

    expect(result.isError).toBe(true);
  });
});

describe('MCP tool handlers: interview management (real core)', () => {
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

  it('adds interview', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'Interview App',
      company: 'InterviewCo',
    });

    const { client } = await createTestServer(registerAddInterview);

    const result = await client.callTool({
      name: 'add_interview',
      arguments: {
        campaign: 'default',
        slug,
        when: '2026-08-01 10:00',
        title: 'Technical Screen',
        type: 'technical',
        duration: 60,
        interviewers: ['Alice', 'Bob'],
        location: 'Zoom',
      },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.index).toBe(1);
  });

  it('lists interviews', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'List Interviews',
      company: 'ListCo',
    });

    const add = await createTestServer(registerAddInterview);
    await add.client.callTool({
      name: 'add_interview',
      arguments: {
        campaign: 'default',
        slug,
        when: '2026-08-01 10:00',
        title: 'Screen',
        type: 'hr',
      },
    });

    const { client } = await createTestServer(registerListInterviews);

    const result = await client.callTool({
      name: 'list_interviews',
      arguments: { campaign: 'default', slug },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.interviews).toHaveLength(1);
    expect(parsed.interviews[0]!.title).toBe('Screen');
  });

  it('marks interview status', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'Mark Interview',
      company: 'MarkCo',
    });

    const add = await createTestServer(registerAddInterview);
    await add.client.callTool({
      name: 'add_interview',
      arguments: {
        campaign: 'default',
        slug,
        when: '2026-08-01 10:00',
        title: 'Final Round',
        type: 'final',
      },
    });

    const { client } = await createTestServer(registerMarkInterview);

    const result = await client.callTool({
      name: 'mark_interview',
      arguments: {
        campaign: 'default',
        slug,
        index: 0,
        status: 'completed',
        notes: 'Went well',
      },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.success).toBe(true);
  });

  it('returns empty interviews for app with none', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'No Interviews',
      company: 'NoCo',
    });

    const { client } = await createTestServer(registerListInterviews);

    const result = await client.callTool({
      name: 'list_interviews',
      arguments: { campaign: 'default', slug },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.interviews).toHaveLength(0);
  });
});

describe('MCP tool handlers: campaign and config tools (real core)', () => {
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

  it('get_root returns data root', async () => {
    const { client } = await createTestServer(registerGetRoot);

    const result = await client.callTool({
      name: 'get_root',
      arguments: { campaign: 'default' },
    });

    const text = getTextContent(result);
    const parsed = JSON.parse(text);
    expect(parsed.root).toBe(join(env.dataRoot, 'campaigns', 'default'));
  });

  it('get_campaign returns campaign info', async () => {
    const { client } = await createTestServer(registerGetCampaign);

    const result = await client.callTool({
      name: 'get_campaign',
      arguments: { campaign: 'default' },
    });

    const text = getTextContent(result);
    const parsed = JSON.parse(text);
    expect(parsed.version).toBe(2);
  });

  it('list_campaigns returns campaigns', async () => {
    const { client } = await createTestServer(registerListCampaigns);

    const result = await client.callTool({ name: 'list_campaigns', arguments: {} });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.campaigns).toBeDefined();
    expect(parsed.campaigns.length).toBeGreaterThanOrEqual(1);
  });

  it('read_config returns config', async () => {
    const { client } = await createTestServer(registerReadConfig);

    const result = await client.callTool({ name: 'read_config', arguments: {} });

    const text = getTextContent(result);
    expect(text).toContain('dataRoot');
  });

  const campaignConfigPath = () => join(env.dataRoot, 'campaigns', 'default', 'config.json');

  const writeCampaignConfig = async (config: unknown): Promise<string> => {
    const path = campaignConfigPath();
    await writeFile(path, JSON.stringify(config));
    return path;
  };

  const baseCampaignConfig = {
    version: 2,
    cv: { path: '' },
    linkedin: { url: '' },
    knowledgeBase: { dir: '', sources: ['/kb/cv.pdf'] },
  };

  it('update_campaign_config merges a partial patch and a following read shows it', async () => {
    await writeCampaignConfig(baseCampaignConfig);

    const { client } = await createTestServer((srv) => {
      registerUpdateCampaignConfig(srv, createStore());
      registerReadCampaignConfig(srv, createStore());
    });

    const result = await client.callTool({
      name: 'update_campaign_config',
      arguments: { campaign: 'default', patch: { knowledgeBase: { maxChars: 4000 } } },
    });

    expect(result.isError ?? false).toBe(false);
    expect(JSON.parse(getTextContent(result)).status).toBe('ok');

    const readResult = await client.callTool({
      name: 'read_campaign_config',
      arguments: { campaign: 'default' },
    });
    const config = JSON.parse(getTextContent(readResult));
    expect(config.knowledgeBase).toEqual({
      dir: '',
      maxChars: 4000,
      sources: ['/kb/cv.pdf'],
    });

    const onDisk = JSON.parse(await readFile(campaignConfigPath(), 'utf8'));
    expect(onDisk.knowledgeBase).toEqual({
      dir: '',
      maxChars: 4000,
      sources: ['/kb/cv.pdf'],
    });
  });

  it('update_campaign_config merges sources and a following read shows them', async () => {
    await writeCampaignConfig(baseCampaignConfig);

    const { client } = await createTestServer((srv) => {
      registerUpdateCampaignConfig(srv, createStore());
      registerReadCampaignConfig(srv, createStore());
    });

    const patch = {
      cv: { path: '/cv/new.pdf' },
      linkedin: { url: 'https://lnkd.in/new' },
    };
    const result = await client.callTool({
      name: 'update_campaign_config',
      arguments: { campaign: 'default', patch },
    });

    expect(result.isError ?? false).toBe(false);
    expect(JSON.parse(getTextContent(result)).status).toBe('ok');

    const readResult = await client.callTool({
      name: 'read_campaign_config',
      arguments: { campaign: 'default' },
    });
    const config = JSON.parse(getTextContent(readResult));
    expect(config.cv).toEqual({ path: '/cv/new.pdf' });
    expect(config.linkedin).toEqual({ url: 'https://lnkd.in/new' });
    expect('profile' in config).toBe(false);
    expect('applied' in config).toBe(false);

    const onDisk = JSON.parse(await readFile(campaignConfigPath(), 'utf8'));
    expect(onDisk.cv).toEqual({ path: '/cv/new.pdf' });
    expect(onDisk.linkedin).toEqual({ url: 'https://lnkd.in/new' });
    expect('profile' in onDisk).toBe(false);
    expect('applied' in onDisk).toBe(false);
  });

  it('update_campaign_config merges a partial sources patch and preserves siblings', async () => {
    await writeCampaignConfig(baseCampaignConfig);

    const { client } = await createTestServer((srv) => {
      registerUpdateCampaignConfig(srv, createStore());
      registerReadCampaignConfig(srv, createStore());
    });

    const result = await client.callTool({
      name: 'update_campaign_config',
      arguments: { campaign: 'default', patch: { cv: { path: '/cv/only.pdf' } } },
    });

    expect(result.isError ?? false).toBe(false);
    expect(JSON.parse(getTextContent(result)).status).toBe('ok');

    const readResult = await client.callTool({
      name: 'read_campaign_config',
      arguments: { campaign: 'default' },
    });
    const config = JSON.parse(getTextContent(readResult));
    expect(config.cv).toEqual({ path: '/cv/only.pdf' });
    expect(config.linkedin).toEqual({ url: '' });
    expect(config.knowledgeBase).toEqual(baseCampaignConfig.knowledgeBase);

    const onDisk = JSON.parse(await readFile(campaignConfigPath(), 'utf8'));
    expect(onDisk.cv).toEqual({ path: '/cv/only.pdf' });
    expect(onDisk.linkedin).toEqual({ url: '' });
    expect('profile' in onDisk).toBe(false);
    expect('applied' in onDisk).toBe(false);
  });

  it('update_campaign_config rejects an unknown top-level key without writing', async () => {
    const path = await writeCampaignConfig(baseCampaignConfig);
    const { client } = await createTestServer((srv) =>
      registerUpdateCampaignConfig(srv, createStore()),
    );

    const result = await client.callTool({
      name: 'update_campaign_config',
      arguments: { campaign: 'default', patch: { bogus: 1 } },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain('Unknown campaign config key(s): bogus');
    expect(await readFile(path, 'utf8')).toBe(JSON.stringify(baseCampaignConfig));
  });

  it('update_campaign_config rejects an unknown nested key without writing', async () => {
    const path = await writeCampaignConfig(baseCampaignConfig);
    const { client } = await createTestServer((srv) =>
      registerUpdateCampaignConfig(srv, createStore()),
    );

    const result = await client.callTool({
      name: 'update_campaign_config',
      arguments: { campaign: 'default', patch: { cv: { bogus: 'x' } } },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain('Unknown key(s) in "cv" patch: bogus');
    expect(await readFile(path, 'utf8')).toBe(JSON.stringify(baseCampaignConfig));
  });

  it('update_campaign_config rejects an invalid value without writing', async () => {
    const path = await writeCampaignConfig(baseCampaignConfig);
    const { client } = await createTestServer((srv) =>
      registerUpdateCampaignConfig(srv, createStore()),
    );

    const result = await client.callTool({
      name: 'update_campaign_config',
      arguments: { campaign: 'default', patch: { knowledgeBase: { maxChars: 0 } } },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain(
      'Invalid campaign config patch: knowledgeBase.maxChars:',
    );
    expect(await readFile(path, 'utf8')).toBe(JSON.stringify(baseCampaignConfig));
  });

  it('update_campaign_config rejects a campaign that does not exist', async () => {
    const { client } = await createTestServer((srv) =>
      registerUpdateCampaignConfig(srv, createStore()),
    );

    const result = await client.callTool({
      name: 'update_campaign_config',
      arguments: { campaign: 'does-not-exist', patch: { cv: { path: '/data/cv.pdf' } } },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain('Campaign not found: does-not-exist.');
    await expect(stat(join(env.dataRoot, 'campaigns', 'does-not-exist'))).rejects.toThrow();
  });

  it('update_campaign_config rejects a campaign name with traversal', async () => {
    const { client } = await createTestServer((srv) =>
      registerUpdateCampaignConfig(srv, createStore()),
    );

    const result = await client.callTool({
      name: 'update_campaign_config',
      arguments: { campaign: '../outside', patch: { cv: { path: '/data/cv.pdf' } } },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain('Invalid campaign name');
    await expect(stat(join(env.dataRoot, 'outside', 'config.json'))).rejects.toThrow();
  });

  it('doctor diagnoses campaign', async () => {
    await createApplication({
      appliedDir: env.appliedDir,
      title: 'Diag App',
      company: 'DiagCo',
    });

    const { client } = await createTestServer(registerDoctor);

    const result = await client.callTool({
      name: 'doctor',
      arguments: { campaign: 'default' },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.issues).toBeDefined();
    expect(Array.isArray(parsed.issues)).toBe(true);
    expect(parsed.issues).toHaveLength(0);
  });

  it('doctor diagnoses single app', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'Diag Single',
      company: 'DiagSingleCo',
    });

    const { client } = await createTestServer(registerDoctor);

    const result = await client.callTool({
      name: 'doctor',
      arguments: { campaign: 'default', slug },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.issues).toBeDefined();
    expect(Array.isArray(parsed.issues)).toBe(true);
  });
});

describe('MCP tool handlers: remove and rename application (real core)', () => {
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

  it('removes application', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'Remove Me',
      company: 'RemoveCo',
    });

    let apps = await listApplications(env.appliedDir);
    expect(apps).toHaveLength(1);

    const { client } = await createTestServer(registerRemoveApplication);

    const result = await client.callTool({
      name: 'remove_application',
      arguments: { campaign: 'default', slug, confirm: true },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.removed).toBe(true);

    apps = await listApplications(env.appliedDir);
    expect(apps).toHaveLength(0);
  });

  it('renames application', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'Rename Me',
      company: 'RenameCo',
    });

    const newSlug = '2026-Jul-20-RN-RenameCo';
    const { client } = await createTestServer(registerRenameApplication);

    const result = await client.callTool({
      name: 'rename_application',
      arguments: { campaign: 'default', from: slug, to: newSlug },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.renamed).toBe(true);

    const app = await readApplication(env.appliedDir, newSlug);
    expect(app.frontmatter.slug).toBe(newSlug);
  });
});

describe('MCP tool handlers: aggregate_retros (real core)', () => {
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

  it('aggregates weak topics across applications', async () => {
    const slug1 = await createApplication({
      appliedDir: env.appliedDir,
      title: 'App A',
      company: 'Co A',
    });
    const slug2 = await createApplication({
      appliedDir: env.appliedDir,
      title: 'App B',
      company: 'Co B',
    });
    await createRetroFile(env.appliedDir, slug1);
    await createRetroFile(env.appliedDir, slug2);

    const { client } = await createTestServer(registerAggregateRetros);

    const result = await client.callTool({
      name: 'aggregate_retros',
      arguments: { campaign: 'default' },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBeGreaterThanOrEqual(1);
    const systemDesignTopic = parsed.find((t: { label: string }) => t.label === 'System design');
    expect(systemDesignTopic).toBeDefined();
    expect(systemDesignTopic.count).toBe(2);
  });

  it('returns empty array when no retros exist', async () => {
    await createApplication({ appliedDir: env.appliedDir, title: 'App', company: 'Co' });

    const { client } = await createTestServer(registerAggregateRetros);

    const result = await client.callTool({
      name: 'aggregate_retros',
      arguments: { campaign: 'default' },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed).toHaveLength(0);
  });
});

describe('MCP tool handlers: answer_question (LLM-backed)', () => {
  let env: TestEnv;
  let restore: () => void;

  beforeEach(async () => {
    env = await createTestCampaign();
    restore = setupTestEnv(env.configHome, env.dataRoot);
    await createProfile(env.dataRoot);
  });

  afterEach(async () => {
    restore();
    await cleanupTestDir(env.testHome);
  });

  it('answers a question and appends to qa.md', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'QA App',
      company: 'QACo',
    });
    mockLlmResponse(mockChatComplete, 'I am a passionate developer with strong TypeScript skills.');

    const { client } = await createTestServer(registerAnswerQuestion);

    const result = await client.callTool({
      name: 'answer_question',
      arguments: { campaign: 'default', slug, question: 'Tell me about yourself', noSave: false },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.answer).toContain('passionate developer');
    expect(parsed.wordCount).toBeGreaterThan(0);
  });

  it('answers without saving when noSave is true', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'NoSave',
      company: 'NoSaveCo',
    });
    mockLlmResponse(mockChatComplete, 'Short answer.');

    const { client } = await createTestServer(registerAnswerQuestion);

    const result = await client.callTool({
      name: 'answer_question',
      arguments: { campaign: 'default', slug, question: 'Why this role?', noSave: true },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.answer).toBe('Short answer.');
  });
});

describe('MCP tool handlers: append_retro (LLM-backed)', () => {
  let env: TestEnv;
  let restore: () => void;

  beforeEach(async () => {
    env = await createTestCampaign();
    restore = setupTestEnv(env.configHome, env.dataRoot);
    await createProfile(env.dataRoot);
  });

  afterEach(async () => {
    restore();
    await cleanupTestDir(env.testHome);
  });

  it('appends new section to existing retro', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'Retro App',
      company: 'RetroCo',
    });
    await createRetroFile(env.appliedDir, slug);
    mockLlmResponse(mockChatComplete, 'Updated learning plan: focus on system design patterns.');

    const { client } = await createTestServer(registerAppendRetro);

    const result = await client.callTool({
      name: 'append_retro',
      arguments: {
        campaign: 'default',
        slug,
        weakTopics: ['SQL queries', 'System design'],
        notes: 'Second attempt',
      },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.index).toBe(2);
    expect(parsed.content).toContain('learning plan');
  });

  it('returns error when no retro exists', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'No Retro',
      company: 'NoRetroCo',
    });

    const { client } = await createTestServer(registerAppendRetro);

    const result = await client.callTool({
      name: 'append_retro',
      arguments: { campaign: 'default', slug, weakTopics: ['System design'] },
    });

    expect(result.isError).toBe(true);
  });
});

describe('MCP tool handlers: cover_letter (LLM-backed)', () => {
  let env: TestEnv;
  let restore: () => void;

  beforeEach(async () => {
    env = await createTestCampaign();
    restore = setupTestEnv(env.configHome, env.dataRoot);
    await createProfile(env.dataRoot);
  });

  afterEach(async () => {
    restore();
    await cleanupTestDir(env.testHome);
  });

  it('generates cover letter and reads it back', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'CL App',
      company: 'CLCo',
      location: 'Remote',
    });
    mockLlmResponse(
      mockChatComplete,
      'Dear Hiring Manager,\n\nI am excited to apply for this role.\n\nBest regards',
    );

    const { client: genClient } = await createTestServer(registerCoverLetter);

    const genResult = await genClient.callTool({
      name: 'cover_letter',
      arguments: { campaign: 'default', slug, noSave: false },
    });

    const genParsed = JSON.parse(getTextContent(genResult));
    expect(genParsed.content).toContain('Dear Hiring Manager');
    expect(genParsed.wordCount).toBeGreaterThan(0);

    const { client: readClient } = await createTestServer(registerReadCoverLetter);

    const readResult = await readClient.callTool({
      name: 'read_cover_letter',
      arguments: { campaign: 'default', slug },
    });

    const readText = getTextContent(readResult);
    expect(readText).toContain('Dear Hiring Manager');
  });
});

describe('MCP tool handlers: extract_jd (LLM-backed)', () => {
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

  it('extracts JD from text', async () => {
    mockLlmJsonResponse(mockChatComplete, {
      title: 'Software Engineer',
      company: 'TechCo',
      location: 'Remote',
      description: 'Build amazing products',
      requirements: ['TypeScript', 'React'],
      salary: '$100k-$150k',
      url: '',
      employmentType: 'permanent',
    });

    const { client } = await createTestServer(registerExtractJd);

    const result = await client.callTool({
      name: 'extract_jd',
      arguments: { campaign: 'default', text: 'We are looking for a Software Engineer...' },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.title).toBe('Software Engineer');
    expect(parsed.company).toBe('TechCo');
  });
});

describe('MCP tool handlers: get_stats (real core)', () => {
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

  it('computes stats for applications', async () => {
    const slug1 = await createApplication({
      appliedDir: env.appliedDir,
      title: 'App 1',
      company: 'Co 1',
    });
    const _slug2 = await createApplication({
      appliedDir: env.appliedDir,
      title: 'App 2',
      company: 'Co 2',
    });
    await updateApplication(env.appliedDir, slug1, { status: 'interview' });

    const { client } = await createTestServer(registerGetStats);

    const result = await client.callTool({
      name: 'get_stats',
      arguments: { campaign: 'default' },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.total).toBe(2);
    expect(parsed.byStatus).toBeDefined();
  });

  it('returns zero stats for empty campaign', async () => {
    const { client } = await createTestServer(registerGetStats);

    const result = await client.callTool({
      name: 'get_stats',
      arguments: { campaign: 'default' },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.total).toBe(0);
  });
});

describe('MCP tool handlers: init (real core)', () => {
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

  /** Give the profile build a deterministic LLM response. */
  function mockProfileBuildLlm(): void {
    mockLlmResponse(mockChatComplete, '# Profile — Test User\n\n## Target roles\n');
  }

  it('init tool returns a result for a new campaign', async () => {
    mockProfileBuildLlm();
    const { client } = await createTestServer(registerInit);

    const result = await client.callTool({
      name: 'init',
      arguments: { campaign: 'new-campaign' },
    });

    expect(JSON.parse(getTextContent(result))).toEqual({ status: 'ok' });
  });

  it('init tool writes the supplied LLM settings into the global config', async () => {
    mockProfileBuildLlm();
    const { client } = await createTestServer(registerInit);

    const llmInput = {
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-integration',
      model: 'gpt-4o-mini',
    };

    const result = await client.callTool({
      name: 'init',
      arguments: {
        campaign: 'llm-campaign',
        llm: llmInput,
      },
    });

    expect(JSON.parse(getTextContent(result))).toEqual({ status: 'ok' });

    const written = JSON.parse(await readFile(join(env.configHome, 'config.json'), 'utf8'));
    expect(Array.isArray(written.llm)).toBe(true);
    expect(written.llm).toHaveLength(1);
    expect(written.llm[0]).toMatchObject(llmInput);
  });

  it('init tool keeps the pre-configured LLM when no llm argument is given', async () => {
    mockProfileBuildLlm();
    const { client } = await createTestServer(registerInit);

    const result = await client.callTool({
      name: 'init',
      arguments: { campaign: 'no-llm-campaign' },
    });

    expect(JSON.parse(getTextContent(result))).toEqual({ status: 'ok' });

    const written = JSON.parse(await readFile(join(env.configHome, 'config.json'), 'utf8'));
    expect(written.llm).toHaveLength(1);
    expect(written.llm[0]).toMatchObject({
      baseUrl: 'http://localhost:11434/v1',
      apiKey: 'test-key',
      model: 'test-model',
    });
  });

  it('init tool merges partial LLM settings over the existing config', async () => {
    mockProfileBuildLlm();
    const { client } = await createTestServer(registerInit);

    const result = await client.callTool({
      name: 'init',
      arguments: { campaign: 'partial-llm-campaign', llm: { model: 'gpt-4o-mini' } },
    });

    expect(JSON.parse(getTextContent(result))).toEqual({ status: 'ok' });

    const written = JSON.parse(await readFile(join(env.configHome, 'config.json'), 'utf8'));
    expect(written.llm).toHaveLength(1);
    expect(written.llm[0]).toMatchObject({
      baseUrl: 'http://localhost:11434/v1',
      apiKey: 'test-key',
      model: 'gpt-4o-mini',
    });
  });

  it('init tool keeps a stored apiKey when llm.apiKey is an empty string', async () => {
    mockProfileBuildLlm();
    const { client } = await createTestServer(registerInit);

    const result = await client.callTool({
      name: 'init',
      arguments: {
        campaign: 'empty-key-campaign',
        llm: { baseUrl: 'https://api.openai.com/v1', apiKey: '' },
      },
    });

    expect(JSON.parse(getTextContent(result))).toEqual({ status: 'ok' });

    const written = JSON.parse(await readFile(join(env.configHome, 'config.json'), 'utf8'));
    expect(written.llm).toHaveLength(1);
    expect(written.llm[0]).toMatchObject({
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'test-key',
    });
  });
});

describe('MCP tool handlers: kb_add and kb_update (real core)', () => {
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

  it('kb_add copies files into knowledge base', async () => {
    const tmpDir = join(env.testHome, 'kb-source');
    await mkdir(tmpDir, { recursive: true });
    await writeFile(join(tmpDir, 'notes.md'), '# Interview Notes\n\nPractice STAR method.');

    const { client } = await createTestServer(registerKbAdd);

    const result = await client.callTool({
      name: 'kb_add',
      arguments: { campaign: 'default', paths: [tmpDir] },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(Array.isArray(parsed.copied)).toBe(true);
    expect(parsed.copied.length).toBeGreaterThanOrEqual(1);
  });

  it('kb_add returns partial results when one path is missing', async () => {
    const tmpDir = join(env.testHome, 'kb-source-partial');
    await mkdir(tmpDir, { recursive: true });
    await writeFile(join(tmpDir, 'notes.md'), '# Interview Notes\n\nPractice STAR method.');

    const { client } = await createTestServer(registerKbAdd);

    const result = await client.callTool({
      name: 'kb_add',
      arguments: {
        campaign: 'default',
        paths: [tmpDir, join(env.testHome, 'missing.md')],
      },
    });

    expect(result.isError ?? false).toBe(false);
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.ok).toBe(true);
    expect(parsed.copied).toContain('notes.md');
    expect(parsed.failures).toHaveLength(1);
    expect(parsed.failures[0].code).toBe('SOURCE_NOT_FOUND');
    expect(parsed.ingestedSources).toContain(tmpDir);
  });

  it('kb_update syncs knowledge base', async () => {
    const { client } = await createTestServer(registerKbUpdate);

    const result = await client.callTool({
      name: 'kb_update',
      arguments: { campaign: 'default' },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.ok).toBe(true);
    expect(Array.isArray(parsed.present)).toBe(true);
    expect(parsed.copied).toEqual([]);
    expect(parsed.removed).toEqual([]);
  });

  it('kb_update reports a missing source and keeps the knowledge base', async () => {
    const { client } = await createTestServer(registerKbUpdate);
    const campaignDir = join(env.dataRoot, 'campaigns', 'default');
    const kbDir = join(campaignDir, 'knowledge-base');
    await mkdir(kbDir, { recursive: true });
    await writeFile(join(kbDir, 'manual.md'), 'manual');
    await writeFile(
      join(campaignDir, 'config.json'),
      JSON.stringify({
        version: 1,
        profile: { path: '' },
        cv: { path: '' },
        linkedin: { url: '' },
        applied: { dir: '' },
        knowledgeBase: { dir: kbDir, sources: [join(env.testHome, 'gone')] },
      }),
    );

    const result = await client.callTool({
      name: 'kb_update',
      arguments: { campaign: 'default' },
    });

    expect(result.isError ?? false).toBe(false);
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.ok).toBe(true);
    expect(parsed.present).toEqual(['manual.md']);
    expect(parsed.copied).toEqual([]);
    expect(parsed.skippedSources).toHaveLength(1);
    expect(parsed.skippedSources[0].code).toBe('SOURCE_NOT_FOUND');
    // The KB is restored, not cleared into an empty result.
    await expect(readFile(join(kbDir, 'manual.md'), 'utf8')).resolves.toBe('manual');
  });
});

describe('MCP tool handlers: ownership (real core)', () => {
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

  it('returns ownership table as markdown', async () => {
    const { client } = await createTestServer(registerOwnership);

    const result = await client.callTool({ name: 'ownership', arguments: {} });

    const text = getTextContent(result);
    expect(text).toContain('File ownership');
    expect(text).toContain('meta.md');
    expect(text).toContain('jd.md');
  });
});

describe('MCP tool handlers: post_mortem (LLM-backed)', () => {
  let env: TestEnv;
  let restore: () => void;

  beforeEach(async () => {
    env = await createTestCampaign();
    restore = setupTestEnv(env.configHome, env.dataRoot);
    await createProfile(env.dataRoot);
  });

  afterEach(async () => {
    restore();
    await cleanupTestDir(env.testHome);
  });

  it('generates a post-mortem learning plan', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'PM App',
      company: 'PMCo',
    });
    mockLlmResponse(
      mockChatComplete,
      'Learning plan: review system design patterns and practice behavioural questions.',
    );

    const { client } = await createTestServer(registerPostMortem);

    const result = await client.callTool({
      name: 'post_mortem',
      arguments: {
        campaign: 'default',
        slug,
        weakTopics: ['System design', 'Behavioural'],
        notes: 'Struggled with both',
      },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.content).toContain('Learning plan');
    expect(parsed.index).toBe(1);
  });

  it('returns error when no weak topics provided', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'NoTopics',
      company: 'NoTopicsCo',
    });

    const { client } = await createTestServer(registerPostMortem);

    const result = await client.callTool({
      name: 'post_mortem',
      arguments: { campaign: 'default', slug, weakTopics: [] },
    });

    expect(result.isError).toBe(true);
  });
});

describe('MCP tool handlers: prepare (LLM-backed)', () => {
  let env: TestEnv;
  let restore: () => void;

  beforeEach(async () => {
    env = await createTestCampaign();
    restore = setupTestEnv(env.configHome, env.dataRoot);
    await createProfile(env.dataRoot);
  });

  afterEach(async () => {
    restore();
    await cleanupTestDir(env.testHome);
  });

  it('generates prep plan and reads it back', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'Prep App',
      company: 'PrepCo',
    });
    mockLlmJsonResponse(mockChatComplete, {
      topics: [
        {
          title: 'TypeScript',
          whatToKnow: ['Generics'],
          resources: ['TS handbook'],
          estimatedTime: '2h',
          depth: 2,
        },
      ],
      behavioral: [{ question: 'Tell me about yourself', answer: 'I am a developer' }],
      timeline: [{ daysBefore: 7, task: 'Review notes' }],
      checklist: ['Prepare resume'],
      notes: 'Focus on strengths',
    });

    const { client: genClient } = await createTestServer(registerPrepare);

    const genResult = await genClient.callTool({
      name: 'prepare',
      arguments: { campaign: 'default', slug, days: 7 },
    });

    const genParsed = JSON.parse(getTextContent(genResult));
    expect(genParsed.wordCount).toBeGreaterThan(0);

    const { client: readClient } = await createTestServer(registerReadPrep);

    const readResult = await readClient.callTool({
      name: 'read_prep',
      arguments: { campaign: 'default', slug },
    });

    const readText = getTextContent(readResult);
    expect(readText).toContain('Prep plan');
  });

  it('appends topics without LLM', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'Topic App',
      company: 'TopicCo',
    });
    await createPrepFile(env.appliedDir, slug);

    const { client } = await createTestServer(registerPrepare);

    const result = await client.callTool({
      name: 'prepare',
      arguments: { campaign: 'default', slug, topics: ['React hooks', 'GraphQL'] },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.topicsAdded).toEqual(['React hooks', 'GraphQL']);
  });
});

describe('MCP tool handlers: read_campaign_config (real core)', () => {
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

  it('returns redacted campaign config', async () => {
    const { client } = await createTestServer(registerReadCampaignConfig);

    const result = await client.callTool({
      name: 'read_campaign_config',
      arguments: { campaign: 'default' },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.version).toBe(2);
    expect(parsed).not.toHaveProperty('profile');
    expect(parsed).not.toHaveProperty('applied');
  });
});

describe('MCP tool handlers: read_logs (real core)', () => {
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

  it('returns error when no log files exist', async () => {
    const { client } = await createTestServer(registerReadLogs);

    const result = await client.callTool({ name: 'read_logs', arguments: {} });

    expect(result.isError).toBe(true);
  });

  it('reads log content when log file exists', async () => {
    const logContent =
      JSON.stringify({ level: 30, msg: 'test log entry', time: Date.now() }) + '\n';
    await writeFile(join(env.configHome, 'jho.log'), logContent);

    const { client } = await createTestServer(registerReadLogs);

    const result = await client.callTool({ name: 'read_logs', arguments: {} });

    const text = getTextContent(result);
    expect(text).toContain('test log entry');
  });
});

describe('MCP tool handlers: read_prep (real core)', () => {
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

  it('reads existing prep plan', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'Prep Read',
      company: 'PrepReadCo',
    });
    await createPrepFile(env.appliedDir, slug);

    const { client } = await createTestServer(registerReadPrep);

    const result = await client.callTool({
      name: 'read_prep',
      arguments: { campaign: 'default', slug },
    });

    const text = getTextContent(result);
    expect(text).toContain('Prep plan');
  });

  it('returns error when no prep exists', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'No Prep',
      company: 'NoPrepCo',
    });

    const { client } = await createTestServer(registerReadPrep);

    const result = await client.callTool({
      name: 'read_prep',
      arguments: { campaign: 'default', slug },
    });

    expect(result.isError).toBe(true);
  });
});

describe('MCP tool handlers: read_profile (real core)', () => {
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

  it('reads existing profile', async () => {
    await createProfile(env.dataRoot);

    const { client } = await createTestServer(registerReadProfile);

    const result = await client.callTool({
      name: 'read_profile',
      arguments: { campaign: 'default' },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.content).toContain('Profile');
    expect(parsed.content).toContain('Senior Software Engineer');
  });

  it('returns error when no profile exists', async () => {
    const { client } = await createTestServer(registerReadProfile);

    const result = await client.callTool({
      name: 'read_profile',
      arguments: { campaign: 'default' },
    });

    expect(result.isError).toBe(true);
  });
});

describe('MCP tool handlers: read_qa (real core)', () => {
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

  it('reads existing Q&A entries', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'QA Read',
      company: 'QAReadCo',
    });
    await createQaFile(env.appliedDir, slug);

    const { client } = await createTestServer(registerReadQa);

    const result = await client.callTool({
      name: 'read_qa',
      arguments: { campaign: 'default', slug },
    });

    const text = getTextContent(result);
    expect(text).toContain('Q&A');
    expect(text).toContain('Tell me about yourself');
  });

  it('returns error when no Q&A exists', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'No QA',
      company: 'NoQACo',
    });

    const { client } = await createTestServer(registerReadQa);

    const result = await client.callTool({
      name: 'read_qa',
      arguments: { campaign: 'default', slug },
    });

    expect(result.isError).toBe(true);
  });
});

describe('MCP tool handlers: read_retro (real core)', () => {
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

  it('reads existing retro', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'Retro Read',
      company: 'RetroReadCo',
    });
    await createRetroFile(env.appliedDir, slug);

    const { client } = await createTestServer(registerReadRetro);

    const result = await client.callTool({
      name: 'read_retro',
      arguments: { campaign: 'default', slug },
    });

    const text = getTextContent(result);
    expect(text).toContain('Retro');
    expect(text).toContain('System design');
  });

  it('returns error when no retro exists', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'No Retro',
      company: 'NoRetroCo',
    });

    const { client } = await createTestServer(registerReadRetro);

    const result = await client.callTool({
      name: 'read_retro',
      arguments: { campaign: 'default', slug },
    });

    expect(result.isError).toBe(true);
  });
});

describe('MCP tool handlers: remove_campaign (real core)', () => {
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

  it('removes a campaign', async () => {
    const { client } = await createTestServer(registerRemoveCampaign);

    const result = await client.callTool({
      name: 'remove_campaign',
      arguments: { campaign: 'default', confirm: true },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.removed).toBe(true);
    expect(parsed.campaign).toBe('default');
  });

  it('refuses to remove the last campaign when preventLastCampaign is set', async () => {
    const { client } = await createTestServer(registerRemoveCampaign);

    const result = await client.callTool({
      name: 'remove_campaign',
      arguments: { campaign: 'default', confirm: true, preventLastCampaign: true },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain('last campaign');
    // The refusal must not have deleted the campaign.
    await expect(stat(join(env.dataRoot, 'campaigns', 'default'))).resolves.toBeDefined();
  });

  it('removes the last campaign when preventLastCampaign is not set', async () => {
    const { client } = await createTestServer(registerRemoveCampaign);

    const result = await client.callTool({
      name: 'remove_campaign',
      arguments: { campaign: 'default', confirm: true },
    });

    expect(JSON.parse(getTextContent(result)).removed).toBe(true);
  });

  it('refuses to remove when confirmation is omitted', async () => {
    const { client } = await createTestServer(registerRemoveCampaign);

    const result = await client.callTool({
      name: 'remove_campaign',
      arguments: { campaign: 'default' },
    });

    expect(result.isError).toBe(true);
    // The refusal must not have deleted the campaign.
    await expect(stat(join(env.dataRoot, 'campaigns', 'default'))).resolves.toBeDefined();
  });
});

describe('MCP tool handlers: rename_campaign (real core)', () => {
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

  it('renames a campaign', async () => {
    const { client } = await createTestServer(registerRenameCampaign);

    const result = await client.callTool({
      name: 'rename_campaign',
      arguments: { from: 'default', to: 'renamed' },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.renamed).toBe(true);
    expect(parsed.from).toBe('default');
    expect(parsed.to).toBe('renamed');
  });
});

describe('MCP tool handlers: repair (real core)', () => {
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

  it('repairs a single application', async () => {
    const slug = await createApplication({
      appliedDir: env.appliedDir,
      title: 'Repair App',
      company: 'RepairCo',
    });

    const { client } = await createTestServer(registerRepair);

    const result = await client.callTool({
      name: 'repair',
      arguments: { campaign: 'default', slug },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.actions).toBeDefined();
  });

  it('repairs entire campaign', async () => {
    await createApplication({
      appliedDir: env.appliedDir,
      title: 'Campaign Repair',
      company: 'CampRepairCo',
    });

    const { client } = await createTestServer(registerRepair);

    const result = await client.callTool({
      name: 'repair',
      arguments: { campaign: 'default' },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.actions).toBeDefined();
  });
});

describe('MCP tool handlers: update_config (real core)', () => {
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

  it('updates global config', async () => {
    const { client } = await createTestServer(registerUpdateConfig);

    const result = await client.callTool({
      name: 'update_config',
      arguments: { patch: { llm: { model: 'gpt-4o' } } },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.status).toBe('ok');
  });
});

describe('MCP tool handlers: update_profile (real core)', () => {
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

  it('writes profile content', async () => {
    const { client } = await createTestServer(registerUpdateProfile);

    const profileContent = '# Updated Profile\n\n## Target roles\n\n### Full Stack Dev [P1]';
    const result = await client.callTool({
      name: 'update_profile',
      arguments: { campaign: 'default', content: profileContent },
    });

    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.success).toBe(true);
  });
});
