import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pathExists } from '../../lib/fs.js';
import { createCampaign, CreateCampaignError } from './create-campaign.js';
import { runLockedInitSteps } from '../init/write.js';
import type * as initWrite from '../init/write.js';

vi.mock('../init/write.js', async (importOriginal) => {
  const actual = await importOriginal<typeof initWrite>();
  return { ...actual, runLockedInitSteps: vi.fn(actual.runLockedInitSteps) };
});

describe('createCampaign', () => {
  let root: string;
  let restoreEnv: () => void;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'jho-create-campaign-'));
    process.env['JHO_DATA'] = join(root, 'data');
    process.env['JHO_CONFIG_HOME'] = join(root, 'config');
    restoreEnv = () => {
      delete process.env['JHO_DATA'];
      delete process.env['JHO_CONFIG_HOME'];
    };
  });

  afterEach(async () => {
    restoreEnv();
    await rm(root, { recursive: true, force: true });
  });

  it('creates the campaign skeleton and leaves the global config untouched', async () => {
    await mkdir(join(root, 'config'), { recursive: true });
    const globalPath = join(root, 'config', 'config.json');
    await writeFile(globalPath, '{"version":1}\n');
    const globalBefore = await readFile(globalPath, 'utf8');

    await createCampaign('freelance');

    const campaignRoot = join(root, 'data', 'campaigns', 'freelance');
    expect(await pathExists(join(campaignRoot, 'profile.md'))).toBe(true);
    expect(await pathExists(join(campaignRoot, 'knowledge-base', 'my-voice.md'))).toBe(true);

    const config = JSON.parse(await readFile(join(campaignRoot, 'config.json'), 'utf8')) as {
      profile: { path: string };
      knowledgeBase: { dir: string };
      cv: { path: string };
      linkedin: { url: string };
    };
    expect(config.profile.path).toBe(join(campaignRoot, 'profile.md'));
    expect(config.knowledgeBase.dir).toBe(join(campaignRoot, 'knowledge-base'));
    expect(config.cv.path).toBe('');
    expect(config.linkedin.url).toBe('');

    // No init side effects: the global config is byte-for-byte unchanged.
    expect(await readFile(globalPath, 'utf8')).toBe(globalBefore);
  });

  it('refuses a duplicate without reinitializing the existing campaign', async () => {
    const existingRoot = join(root, 'data', 'campaigns', 'default');
    await mkdir(existingRoot, { recursive: true });
    await writeFile(join(existingRoot, 'profile.md'), '# sentinel\n');

    await expect(createCampaign('default')).rejects.toThrow(CreateCampaignError);
    await expect(createCampaign('default')).rejects.toThrow('already exists');

    // `init` would reinitialize and overwrite this profile; create must not.
    expect(await readFile(join(existingRoot, 'profile.md'), 'utf8')).toBe('# sentinel\n');
  });

  it('refuses an invalid name and creates nothing', async () => {
    await expect(createCampaign('bad name')).rejects.toThrow(/invalid campaign name/);
    expect(await pathExists(join(root, 'data', 'campaigns', 'bad name'))).toBe(false);
  });

  it('removes the partial campaign when the write fails', async () => {
    vi.mocked(runLockedInitSteps).mockImplementationOnce(async () => {
      await mkdir(join(root, 'data', 'campaigns', 'freelance'), { recursive: true });
      await writeFile(join(root, 'data', 'campaigns', 'freelance', 'config.json'), '{}');
      throw new Error('simulated failure after step 10');
    });

    await expect(createCampaign('freelance')).rejects.toThrow('simulated failure after step 10');
    expect(await pathExists(join(root, 'data', 'campaigns', 'freelance'))).toBe(false);
  });
});
