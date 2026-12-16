import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestServer, getTextContent } from './helpers.js';
import { z } from 'zod';
import { createCampaign as createCampaignCore } from '../../../workflow/campaign/create-campaign.js';
import { registerCreateCampaign } from '../../tools/create-campaign.js';
import { createStore } from '../../../storage/index.js';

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
  CreateCampaignInput: z.object({
    campaign: z.string().describe('Campaign name to create (must not already exist)'),
  }),
}));

vi.mock('../../logger.js', () => ({
  mcpLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../../../workflow/campaign/create-campaign.js', () => ({
  createCampaign: vi.fn().mockResolvedValue(undefined),
}));

describe('create_campaign tool', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates the campaign and returns its name', async () => {
    vi.mocked(createCampaignCore).mockResolvedValue(undefined);

    const { client } = await createTestServer((srv) => registerCreateCampaign(srv, createStore()));

    const result = await client.callTool({
      name: 'create_campaign',
      arguments: { campaign: 'freelance' },
    });
    expect(createCampaignCore).toHaveBeenCalledWith('freelance');
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed).toEqual({ campaign: 'freelance', created: true });
  });

  it('returns an error when the core create fails', async () => {
    vi.mocked(createCampaignCore).mockRejectedValue(
      new Error('campaign "freelance" already exists'),
    );

    const { client } = await createTestServer((srv) => registerCreateCampaign(srv, createStore()));

    const result = await client.callTool({
      name: 'create_campaign',
      arguments: { campaign: 'freelance' },
    });
    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain('campaign "freelance" already exists');
  });
});
