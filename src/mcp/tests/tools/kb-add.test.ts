import { describe, it, expect, vi, beforeEach } from 'vitest';
import { z } from 'zod';
import { createTestServer, getTextContent } from './helpers.js';
import { registerKbAdd } from '../../tools/kb-add.js';
import { createStore } from '../../../storage/index.js';
import { ingestKnowledgeBaseBatch } from '../../../workflow/campaign/kb-ingest.js';
import { loadCampaignConfig, updateCampaignConfig } from '../../../lib/config/config.js';

const { KbError } = vi.hoisted(() => {
  class KbError extends Error {
    constructor(msg: string) {
      super(msg);
      this.name = 'KbError';
    }
  }
  return { KbError };
});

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
  KbAddInput: z.object({
    campaign: z.string(),
    paths: z.array(z.string()),
  }),
}));

vi.mock('../../logger.js', () => ({
  mcpLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../../../workflow/campaign/kb-ingest.js', () => ({
  ingestKnowledgeBaseBatch: vi.fn(),
  KbError,
}));

vi.mock('../../../lib/config/config.js', () => ({
  loadCampaignConfig: vi.fn().mockReturnValue({ knowledgeBase: { sources: [] } }),
  updateCampaignConfig: vi.fn(),
}));

function batchResult(overrides: Record<string, unknown> = {}) {
  return {
    copied: ['doc1.md', 'doc2.md'],
    skipped: [],
    ignored: [],
    failures: [],
    ingestedSources: ['/path/to/docs'],
    ...overrides,
  };
}

describe('kb_add tool', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('copies KB docs successfully and reports skipped/ignored entries', async () => {
    vi.mocked(ingestKnowledgeBaseBatch).mockResolvedValue(
      batchResult({ skipped: ['existing.md'], ignored: ['image.png'] }),
    );

    const { client } = await createTestServer((srv) => registerKbAdd(srv, createStore()));

    const result = await client.callTool({
      name: 'kb_add',
      arguments: { campaign: 'default', paths: ['/path/to/docs'] },
    });
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.ok).toBe(true);
    expect(parsed.copied).toEqual(['doc1.md', 'doc2.md']);
    expect(parsed.skipped).toEqual(['existing.md']);
    expect(parsed.ignored).toEqual(['image.png']);
    expect(parsed.failures).toEqual([]);
  });

  it('returns partial results when one path fails without failing the batch', async () => {
    vi.mocked(ingestKnowledgeBaseBatch).mockResolvedValue(
      batchResult({
        copied: ['doc1.md'],
        failures: [
          {
            name: '/missing.md',
            code: 'SOURCE_NOT_FOUND',
            message: 'Source not found: /missing.md',
          },
        ],
      }),
    );

    const { client } = await createTestServer((srv) => registerKbAdd(srv, createStore()));

    const result = await client.callTool({
      name: 'kb_add',
      arguments: { campaign: 'default', paths: ['/path/to/docs', '/missing.md'] },
    });
    expect(result.isError ?? false).toBe(false);
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.ok).toBe(true);
    expect(parsed.copied).toEqual(['doc1.md']);
    expect(parsed.failures).toHaveLength(1);
    expect(parsed.failures[0].code).toBe('SOURCE_NOT_FOUND');
  });

  it('returns an INVALID_REQUEST error for an empty path list', async () => {
    const { client } = await createTestServer((srv) => registerKbAdd(srv, createStore()));

    const result = await client.callTool({
      name: 'kb_add',
      arguments: { campaign: 'default', paths: [] },
    });
    expect(result.isError).toBe(true);
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('INVALID_REQUEST');
  });

  it('records ingested sources without duplicating them', async () => {
    vi.mocked(loadCampaignConfig).mockReturnValue({
      knowledgeBase: { sources: ['/old'] },
    } as never);
    vi.mocked(ingestKnowledgeBaseBatch).mockResolvedValue(
      batchResult({ ingestedSources: ['/old', '/new'] }),
    );

    const { client } = await createTestServer((srv) => registerKbAdd(srv, createStore()));

    const result = await client.callTool({
      name: 'kb_add',
      arguments: { campaign: 'default', paths: ['/path/to/docs'] },
    });
    expect(getTextContent(result)).toContain('"copied"');

    expect(updateCampaignConfig).toHaveBeenCalledWith('default', {
      knowledgeBase: { sources: ['/old', '/new'] },
    });
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.ingestedSources).toEqual(['/old', '/new']);
  });

  it('falls back to empty array when knowledgeBase.sources is undefined', async () => {
    vi.mocked(loadCampaignConfig).mockReturnValue({ knowledgeBase: {} } as never);
    vi.mocked(ingestKnowledgeBaseBatch).mockResolvedValue(batchResult());

    const { client } = await createTestServer((srv) => registerKbAdd(srv, createStore()));

    const result = await client.callTool({
      name: 'kb_add',
      arguments: { campaign: 'default', paths: ['/path/to/docs'] },
    });
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.copied).toEqual(['doc1.md', 'doc2.md']);
  });
});
