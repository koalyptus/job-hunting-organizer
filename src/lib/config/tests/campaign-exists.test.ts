import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { campaignExists } from '../config.js';

describe('campaignExists', () => {
  const originalDataRoot = process.env['JHO_DATA'];
  let dataRoot: string;

  beforeEach(async () => {
    dataRoot = await mkdtemp(join(tmpdir(), 'jho-campaign-exists-'));
    process.env['JHO_DATA'] = dataRoot;
  });

  afterEach(async () => {
    if (originalDataRoot === undefined) {
      delete process.env['JHO_DATA'];
    } else {
      process.env['JHO_DATA'] = originalDataRoot;
    }
    await rm(dataRoot, { recursive: true, force: true });
  });

  it('returns true when the campaign directory exists', async () => {
    await mkdir(join(dataRoot, 'campaigns', 'default'), { recursive: true });
    expect(campaignExists('default')).toBe(true);
  });

  it('returns false when the campaign directory is missing', () => {
    expect(campaignExists('missing')).toBe(false);
  });
});
