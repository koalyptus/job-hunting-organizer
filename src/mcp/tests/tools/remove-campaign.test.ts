import { describe, it, expect, vi, beforeEach } from 'vitest';
import { z } from 'zod';
import { createTestServer, getTextContent } from './helpers.js';
import { registerRemoveCampaign } from '../../tools/remove-campaign.js';
import { createStore } from '../../../storage/index.js';
import { removeCampaign } from '../../../workflow/campaign/remove-campaign.js';
import { mcpLogger } from '../../logger.js';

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

vi.mock('../../schemas.js', () => ({
  RemoveCampaignInput: z.object({
    campaign: z.string(),
    confirm: z.boolean().optional(),
    preventLastCampaign: z.boolean().optional(),
  }),
}));

vi.mock('../../logger.js', () => ({
  mcpLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../../../workflow/campaign/remove-campaign.js', () => ({
  removeCampaign: vi.fn().mockResolvedValue(undefined),
  RemoveCampaignError: class extends Error {
    constructor(msg: string) {
      super(msg);
      this.name = 'RemoveCampaignError';
    }
  },
  RemoveCancelled: class extends Error {
    reason: string;
    constructor(reason = 'cancelled') {
      super(reason);
      this.name = 'RemoveCancelled';
      this.reason = reason;
    }
  },
}));

describe('remove_campaign tool', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('removes a campaign when confirmation is explicit', async () => {
    const { client } = await createTestServer((srv) => registerRemoveCampaign(srv, createStore()));

    const result = await client.callTool({
      name: 'remove_campaign',
      arguments: { campaign: 'test-campaign', confirm: true },
    });
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.campaign).toBe('test-campaign');
    expect(parsed.removed).toBe(true);

    expect(vi.mocked(mcpLogger.debug)).toHaveBeenCalledWith(
      { campaign: 'test-campaign' },
      'tool.remove_campaign.start',
    );
    expect(vi.mocked(mcpLogger.debug)).toHaveBeenCalledWith(
      { campaign: 'test-campaign' },
      'tool.remove_campaign.done',
    );
  });

  it('refuses an omitted confirmation and deletes nothing', async () => {
    const { client } = await createTestServer((srv) => registerRemoveCampaign(srv, createStore()));

    const result = await client.callTool({
      name: 'remove_campaign',
      arguments: { campaign: 'test-campaign' },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain('requires explicit confirmation');
    expect(vi.mocked(removeCampaign)).not.toHaveBeenCalled();
  });

  it('refuses an explicit false and deletes nothing', async () => {
    const { client } = await createTestServer((srv) => registerRemoveCampaign(srv, createStore()));

    const result = await client.callTool({
      name: 'remove_campaign',
      arguments: { campaign: 'test-campaign', confirm: false },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain('requires explicit confirmation');
    expect(vi.mocked(removeCampaign)).not.toHaveBeenCalled();
  });

  it('passes preventLastCampaign through to the core function', async () => {
    const { client } = await createTestServer((srv) => registerRemoveCampaign(srv, createStore()));

    await client.callTool({
      name: 'remove_campaign',
      arguments: { campaign: 'test-campaign', confirm: true, preventLastCampaign: true },
    });

    expect(vi.mocked(removeCampaign)).toHaveBeenCalledWith('test-campaign', {
      skipConfirm: true,
      preventLastCampaign: true,
    });
  });

  it('passes preventLastCampaign false when it is omitted', async () => {
    const { client } = await createTestServer((srv) => registerRemoveCampaign(srv, createStore()));

    await client.callTool({
      name: 'remove_campaign',
      arguments: { campaign: 'test-campaign', confirm: true },
    });

    expect(vi.mocked(removeCampaign)).toHaveBeenCalledWith('test-campaign', {
      skipConfirm: true,
      preventLastCampaign: false,
    });
  });

  it('returns error when core function fails', async () => {
    vi.mocked(removeCampaign).mockRejectedValue(new Error('campaign not found'));

    const { client } = await createTestServer((srv) => registerRemoveCampaign(srv, createStore()));

    const result = await client.callTool({
      name: 'remove_campaign',
      arguments: { campaign: 'nonexistent', confirm: true },
    });
    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain('campaign not found');
  });
});
