import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestServer, getTextContent } from './helpers.js';
import { registerTestLlm } from '../../tools/test-llm.js';
import { createStore } from '../../../storage/index.js';
import type { GlobalConfig } from '../../../core/types.js';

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
  loadGlobalConfig: vi.fn(),
}));

vi.mock('../../../core/tests/llm-test.js', () => ({
  testLlmConfig: vi.fn(),
}));

import { loadGlobalConfig } from '../../../lib/config/config.js';
import { DEFAULT_LLM_TIMEOUT_MS } from '../../../core/llm.js';
import { testLlmConfig } from '../../../core/tests/llm-test.js';
import { handleToolError } from '../../error-handler.js';

const entry = (overrides: Partial<GlobalConfig['llm'][number]> = {}) => ({
  baseUrl: 'http://one:11434/v1',
  apiKey: 'sk-stored',
  model: 'one-model',
  timeoutMs: 60_000,
  tags: [],
  ...overrides,
});

const storedConfig = (llm: GlobalConfig['llm']) => ({ llm }) as GlobalConfig;

describe('test_llm tool', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('tests a stored entry without overrides', async () => {
    vi.mocked(loadGlobalConfig).mockReturnValue(storedConfig([entry()]));
    vi.mocked(testLlmConfig).mockResolvedValue({ ok: true, model: 'one-model', durationMs: 5 });

    const { client } = await createTestServer((srv) => registerTestLlm(srv, createStore()));
    const result = await client.callTool({ name: 'test_llm', arguments: { index: 0 } });

    expect(testLlmConfig).toHaveBeenCalledWith({
      baseUrl: 'http://one:11434/v1',
      apiKey: 'sk-stored',
      model: 'one-model',
      timeoutMs: 60_000,
      tags: [],
    });
    expect(JSON.parse(getTextContent(result))).toEqual({
      ok: true,
      model: 'one-model',
      durationMs: 5,
    });
  });

  it('tests with overrides and a new API key', async () => {
    vi.mocked(loadGlobalConfig).mockReturnValue(storedConfig([entry()]));
    vi.mocked(testLlmConfig).mockResolvedValue({ ok: false, error: 'bad key' });

    const { client } = await createTestServer((srv) => registerTestLlm(srv, createStore()));
    const result = await client.callTool({
      name: 'test_llm',
      arguments: {
        index: 0,
        baseUrl: 'http://new:11434/v1',
        model: 'new-model',
        timeoutMs: 45_000,
        apiKey: 'sk-new',
      },
    });

    expect(testLlmConfig).toHaveBeenCalledWith({
      baseUrl: 'http://new:11434/v1',
      apiKey: 'sk-new',
      model: 'new-model',
      timeoutMs: 45_000,
      tags: [],
    });
    expect(JSON.parse(getTextContent(result))).toEqual({ ok: false, error: 'bad key' });
  });

  it('tests overrides without an index using defaults for missing fields', async () => {
    vi.mocked(loadGlobalConfig).mockReturnValue(storedConfig([entry()]));
    vi.mocked(testLlmConfig).mockResolvedValue({ ok: true });

    const { client } = await createTestServer((srv) => registerTestLlm(srv, createStore()));
    await client.callTool({
      name: 'test_llm',
      arguments: { baseUrl: 'http://new:11434/v1', model: 'new-model' },
    });

    expect(testLlmConfig).toHaveBeenCalledWith({
      baseUrl: 'http://new:11434/v1',
      apiKey: '',
      model: 'new-model',
      timeoutMs: DEFAULT_LLM_TIMEOUT_MS,
      tags: undefined,
    });
  });

  it('rejects an index without an entry', async () => {
    vi.mocked(loadGlobalConfig).mockReturnValue(storedConfig([entry()]));

    const { client } = await createTestServer((srv) => registerTestLlm(srv, createStore()));
    const result = await client.callTool({ name: 'test_llm', arguments: { index: 5 } });

    expect(JSON.parse(getTextContent(result))).toEqual({
      ok: false,
      error: 'LLM entry 5 was not found.',
    });
    expect(testLlmConfig).not.toHaveBeenCalled();
  });

  it('rejects a request with no index and no overrides', async () => {
    vi.mocked(loadGlobalConfig).mockReturnValue(storedConfig([entry()]));

    const { client } = await createTestServer((srv) => registerTestLlm(srv, createStore()));
    const result = await client.callTool({ name: 'test_llm', arguments: {} });

    expect(JSON.parse(getTextContent(result))).toEqual({
      ok: false,
      error: 'Provide an LLM index or connection settings to test.',
    });
    expect(testLlmConfig).not.toHaveBeenCalled();
  });

  it('returns the tool error when the core test throws', async () => {
    vi.mocked(loadGlobalConfig).mockReturnValue(storedConfig([entry()]));
    vi.mocked(testLlmConfig).mockRejectedValue(new Error('core down'));

    const { client } = await createTestServer((srv) => registerTestLlm(srv, createStore()));
    const result = await client.callTool({ name: 'test_llm', arguments: { index: 0 } });

    expect(handleToolError).toHaveBeenCalledWith(new Error('core down'));
    expect(result.isError).toBe(true);
  });
});
