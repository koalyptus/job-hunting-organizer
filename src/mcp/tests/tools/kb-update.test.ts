import { describe, it, expect, vi, beforeEach } from 'vitest';
import { z } from 'zod';
import { createTestServer, getTextContent } from './helpers.js';
import { registerKbUpdate } from '../../tools/kb-update.js';
import { createStore } from '../../../storage/index.js';
import { syncKnowledgeBase } from '../../../workflow/campaign/kb-ingest.js';
import type { KbSyncResult } from '../../../workflow/campaign/kb-ingest.js';
import { loadCampaignConfig, campaignExists } from '../../../lib/config/config.js';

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
  KbUpdateInput: z.object({
    campaign: z.string(),
  }),
}));

vi.mock('../../logger.js', () => ({
  mcpLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../../../workflow/campaign/kb-ingest.js', () => ({
  syncKnowledgeBase: vi.fn(),
  KbError: class extends Error {
    constructor(msg: string) {
      super(msg);
      this.name = 'KbError';
    }
  },
}));

vi.mock('../../../lib/config/config.js', () => ({
  loadCampaignConfig: vi.fn().mockReturnValue({
    knowledgeBase: { sources: ['/path/to/docs'], pinned: ['keep.md'] },
  }),
  campaignExists: vi.fn(() => true),
}));

const syncResult: KbSyncResult = {
  paths: ['doc1.md', 'doc2.md'],
  copied: ['doc1.md'],
  removed: [],
  ingestedSources: ['/path/to/docs'],
  skippedSources: [
    {
      source: '/path/to/gone',
      code: 'SOURCE_NOT_FOUND',
      message: 'Source not found: /path/to/gone',
    },
  ],
};

describe('kb_update tool', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(syncKnowledgeBase).mockResolvedValue(syncResult);
    vi.mocked(campaignExists).mockReturnValue(true);
  });

  it('syncs KB successfully and reports skipped sources', async () => {
    const { client } = await createTestServer((srv) => registerKbUpdate(srv, createStore()));

    const result = await client.callTool({ name: 'kb_update', arguments: { campaign: 'default' } });
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.ok).toBe(true);
    expect(parsed.present).toEqual(['doc1.md', 'doc2.md']);
    expect(parsed.copied).toEqual(['doc1.md']);
    expect(parsed.removed).toEqual([]);
    expect(parsed.count).toEqual(2);
    expect(parsed.paths).toEqual(['doc1.md', 'doc2.md']);
    expect(parsed.ingestedSources).toEqual(['/path/to/docs']);
    expect(parsed.skippedSources).toEqual([
      {
        source: '/path/to/gone',
        code: 'SOURCE_NOT_FOUND',
        message: 'Source not found: /path/to/gone',
      },
    ]);
  });

  it('redacts source paths and returns counts on the HTTP transport', async () => {
    const { client } = await createTestServer((srv) =>
      registerKbUpdate(srv, createStore(), 'http'),
    );

    const result = await client.callTool({ name: 'kb_update', arguments: { campaign: 'default' } });
    expect(result.isError ?? false).toBe(false);
    const text = getTextContent(result);
    const parsed = JSON.parse(text);
    expect(parsed.ok).toBe(true);
    expect(parsed.ingestedSources).toEqual([]);
    expect(parsed.skippedSources).toEqual([]);
    expect(parsed.ingestedSourceCount).toBe(1);
    expect(parsed.skippedSourceCount).toBe(1);
    expect(text).not.toContain('/path/to/docs');
    expect(text).not.toContain('/path/to/gone');
  });

  it('reports removed root files', async () => {
    vi.mocked(syncKnowledgeBase).mockResolvedValue({ ...syncResult, removed: ['old.md'] });

    const { client } = await createTestServer((srv) => registerKbUpdate(srv, createStore()));

    const result = await client.callTool({ name: 'kb_update', arguments: { campaign: 'default' } });
    const parsed = JSON.parse(getTextContent(result));
    expect(parsed.removed).toEqual(['old.md']);
  });

  it('passes the recorded sources to the sync', async () => {
    const { client } = await createTestServer((srv) => registerKbUpdate(srv, createStore()));

    await client.callTool({ name: 'kb_update', arguments: { campaign: 'default' } });

    expect(vi.mocked(syncKnowledgeBase)).toHaveBeenCalledWith(
      expect.any(String),
      ['/path/to/docs'],
      ['keep.md'],
    );
  });

  it('returns error when sync fails', async () => {
    vi.mocked(syncKnowledgeBase).mockRejectedValue(new Error('sync failed'));

    const { client } = await createTestServer((srv) => registerKbUpdate(srv, createStore()));

    const result = await client.callTool({ name: 'kb_update', arguments: { campaign: 'default' } });
    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain('sync failed');
  });

  it('falls back to an empty source list when sources is undefined', async () => {
    vi.mocked(loadCampaignConfig).mockReturnValue({ knowledgeBase: {} } as never);

    const { client } = await createTestServer((srv) => registerKbUpdate(srv, createStore()));
    const result = await client.callTool({ name: 'kb_update', arguments: { campaign: 'default' } });
    const parsed = JSON.parse(getTextContent(result));

    expect(parsed.present).toEqual(['doc1.md', 'doc2.md']);
    expect(vi.mocked(syncKnowledgeBase)).toHaveBeenCalledWith(expect.any(String), [], []);
  });

  it('returns a generic error without paths on the HTTP transport', async () => {
    vi.mocked(syncKnowledgeBase).mockRejectedValue(
      new Error('Failed to copy "/abs/source/source.md" to "source.md": EACCES'),
    );

    const { client } = await createTestServer((srv) =>
      registerKbUpdate(srv, createStore(), 'http'),
    );

    const result = await client.callTool({ name: 'kb_update', arguments: { campaign: 'default' } });
    expect(result.isError).toBe(true);
    const text = getTextContent(result);
    expect(text).toContain('kb_update failed');
    expect(text).not.toContain('/abs/source');
  });

  it('requires the campaign to exist', async () => {
    vi.mocked(campaignExists).mockReturnValue(false);

    const { client } = await createTestServer((srv) => registerKbUpdate(srv, createStore()));
    const result = await client.callTool({ name: 'kb_update', arguments: { campaign: 'missing' } });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain('Campaign not found: missing.');
    expect(vi.mocked(syncKnowledgeBase)).not.toHaveBeenCalled();
  });
});
