import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestServer, getTextContent } from './helpers.js';
import { registerUpdateCampaignConfig } from '../../tools/update-campaign-config.js';
import { createStore } from '../../../storage/index.js';
import type { CampaignConfig } from '../../../core/types.js';

vi.mock('../../../lib/logger/logger.js', () => ({
  moduleLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
  getRootLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

vi.mock('../../error-handler.js', () => ({
  handleToolError: vi.fn((err: unknown) => ({
    content: [{ type: 'text' as const, text: err instanceof Error ? err.message : String(err) }],
    isError: true as const,
  })),
}));

vi.mock('../../logger.js', () => ({
  mcpLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../../../lib/config/config.js', () => ({
  campaignExists: vi.fn(),
  loadCampaignConfig: vi.fn(),
  mergeCampaignConfigPatch: vi.fn(),
  updateCampaignConfig: vi.fn(),
}));

import {
  campaignExists,
  loadCampaignConfig,
  mergeCampaignConfigPatch,
  updateCampaignConfig,
} from '../../../lib/config/config.js';
import { mcpLogger } from '../../logger.js';

describe('update_campaign_config tool', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(campaignExists).mockReturnValue(true);
  });

  it('merges the patch and writes the result', async () => {
    const current = { version: 1 } as CampaignConfig;
    const merged = { version: 1, cv: { path: '/data/cv.pdf' } } as CampaignConfig;
    vi.mocked(loadCampaignConfig).mockReturnValue(current);
    vi.mocked(mergeCampaignConfigPatch).mockReturnValue(merged);

    const { client } = await createTestServer((srv) =>
      registerUpdateCampaignConfig(srv, createStore()),
    );

    const result = await client.callTool({
      name: 'update_campaign_config',
      arguments: { campaign: 'default', patch: { cv: { path: '/data/cv.pdf' } } },
    });

    expect(mergeCampaignConfigPatch).toHaveBeenCalledWith(current, {
      cv: { path: '/data/cv.pdf' },
    });
    expect(updateCampaignConfig).toHaveBeenCalledWith('default', merged);
    expect(JSON.parse(getTextContent(result)).status).toBe('ok');
  });

  it('returns an error and writes nothing when the patch is invalid', async () => {
    vi.mocked(loadCampaignConfig).mockReturnValue({ version: 1 } as CampaignConfig);
    vi.mocked(mergeCampaignConfigPatch).mockImplementationOnce(() => {
      throw new Error('Unknown campaign config key(s): bogus.');
    });

    const { client } = await createTestServer((srv) =>
      registerUpdateCampaignConfig(srv, createStore()),
    );

    const result = await client.callTool({
      name: 'update_campaign_config',
      arguments: { campaign: 'default', patch: { bogus: 1 } },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain('Unknown campaign config key(s): bogus.');
    expect(updateCampaignConfig).not.toHaveBeenCalled();
  });

  it('logs patch keys, never patch values', async () => {
    vi.mocked(loadCampaignConfig).mockReturnValue({ version: 1 } as CampaignConfig);
    vi.mocked(mergeCampaignConfigPatch).mockImplementationOnce(() => {
      throw new Error('Unknown campaign config key(s): github.');
    });

    const { client } = await createTestServer((srv) =>
      registerUpdateCampaignConfig(srv, createStore()),
    );

    const result = await client.callTool({
      name: 'update_campaign_config',
      arguments: { campaign: 'default', patch: { github: { token: 'supersecret' } } },
    });

    expect(result.isError).toBe(true);
    expect(updateCampaignConfig).not.toHaveBeenCalled();

    const logPayload = vi.mocked(mcpLogger.debug).mock.calls.at(-1)?.[0];
    expect(logPayload).toEqual({ campaign: 'default', patchKeys: ['github'] });
    expect(JSON.stringify(logPayload)).not.toContain('supersecret');
  });

  it('rejects a campaign that does not exist without writing', async () => {
    vi.mocked(campaignExists).mockReturnValue(false);

    const { client } = await createTestServer((srv) =>
      registerUpdateCampaignConfig(srv, createStore()),
    );

    const result = await client.callTool({
      name: 'update_campaign_config',
      arguments: { campaign: 'missing', patch: { cv: { path: '/data/cv.pdf' } } },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain('Campaign not found: missing.');
    expect(mergeCampaignConfigPatch).not.toHaveBeenCalled();
    expect(updateCampaignConfig).not.toHaveBeenCalled();
  });

  it('rejects a campaign name with traversal before writing', async () => {
    const { client } = await createTestServer((srv) =>
      registerUpdateCampaignConfig(srv, createStore()),
    );

    const result = await client.callTool({
      name: 'update_campaign_config',
      arguments: { campaign: '../outside', patch: { cv: { path: '/data/cv.pdf' } } },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain('Invalid campaign name');
    expect(mergeCampaignConfigPatch).not.toHaveBeenCalled();
    expect(updateCampaignConfig).not.toHaveBeenCalled();
  });
});
