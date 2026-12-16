import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const locks = vi.hoisted(() => ({ targets: [] as string[] }));

vi.mock('../../lib/locks.js', () => ({
  acquireLock: vi.fn(async (target: string, fn: () => Promise<unknown>) => {
    locks.targets.push(target);
    return fn();
  }),
}));

import { withCampaignLifecycleLock, withCampaignsRootLock } from './locks.js';
import { renameCampaign } from './rename-campaign.js';
import { removeCampaign } from './remove-campaign.js';
import { runInit } from '../init/wizard.js';

// Lock order only: the write step is stubbed so this test never touches the
// network or the filesystem beyond the temp data root.
vi.mock('../init/write.js', () => ({
  runLockedInitSteps: vi.fn(async () => undefined),
  printInitSummary: vi.fn(),
}));

describe('campaign lifecycle locks', () => {
  let root: string;
  let restoreEnv: () => void;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'jho-lifecycle-locks-'));
    process.env['JHO_DATA'] = join(root, 'data');
    process.env['JHO_CONFIG_HOME'] = join(root, 'config');
    restoreEnv = () => {
      delete process.env['JHO_DATA'];
      delete process.env['JHO_CONFIG_HOME'];
    };
    locks.targets.length = 0;

    const campaignRoot = join(root, 'data', 'campaigns', 'default');
    await mkdir(campaignRoot, { recursive: true });
    await writeFile(join(campaignRoot, 'profile.md'), '# default\n');
  });

  afterEach(async () => {
    restoreEnv();
    await rm(root, { recursive: true, force: true });
  });

  const campaignsRoot = () => join(root, 'data', 'campaigns');

  it('takes the campaigns parent lock for a create', async () => {
    await withCampaignsRootLock(async () => undefined);

    expect(locks.targets).toEqual([campaignsRoot()]);
  });

  it('takes the campaigns parent lock before the campaign lock', async () => {
    const campaignRoot = join(root, 'data', 'campaigns', 'default');

    await withCampaignLifecycleLock(campaignRoot, async () => undefined);

    expect(locks.targets).toEqual([campaignsRoot(), campaignRoot]);
  });

  it('renames under the shared parent lock', async () => {
    await renameCampaign('default', 'other');

    expect(locks.targets[0]).toBe(campaignsRoot());
    expect(locks.targets[1]).toBe(join(root, 'data', 'campaigns', 'default'));
  });

  it('removes under the shared parent lock', async () => {
    await removeCampaign('default', { skipConfirm: true });

    expect(locks.targets[0]).toBe(campaignsRoot());
    expect(locks.targets[1]).toBe(join(root, 'data', 'campaigns', 'default'));
  });

  it('initializes under the shared parent lock', async () => {
    await runInit({ name: 'fresh', yes: true });

    expect(locks.targets[0]).toBe(campaignsRoot());
    expect(locks.targets[1]).toBe(join(root, 'data', 'campaigns', 'fresh'));
  });
});
