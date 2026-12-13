import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LLM_TEST_TIMEOUT_MS, testLlmConfig } from '../llm-test.js';

const openaiMock = vi.hoisted(() => ({
  create: vi.fn(),
  instances: [] as Array<Record<string, unknown>>,
}));

vi.mock('openai', () => ({
  default: class {
    chat = { completions: { create: openaiMock.create } };
    constructor(options: unknown) {
      openaiMock.instances.push(options as Record<string, unknown>);
    }
  },
}));

const baseConfig = {
  baseUrl: 'http://localhost:11434/v1',
  apiKey: 'key-1234567890',
  model: 'llama3.1',
  timeoutMs: 30_000,
  tags: [],
};

beforeEach(() => {
  openaiMock.create.mockReset();
  openaiMock.instances.length = 0;
});

describe('testLlmConfig', () => {
  it('sends a minimal completion and returns the model and duration', async () => {
    openaiMock.create.mockResolvedValue({ model: 'llama3.2' });

    const result = await testLlmConfig(baseConfig);

    expect(result.ok).toBe(true);
    expect(result.model).toBe('llama3.2');
    expect(typeof result.durationMs).toBe('number');
    expect(openaiMock.create).toHaveBeenCalledWith({
      model: 'llama3.1',
      messages: [{ role: 'user', content: 'Reply with OK.' }],
      max_tokens: 1,
      temperature: 0,
    });
    expect(openaiMock.instances[0]).toMatchObject({
      baseURL: 'http://localhost:11434/v1',
      apiKey: 'key-1234567890',
      maxRetries: 0,
      timeout: DEFAULT_LLM_TEST_TIMEOUT_MS,
    });
  });

  it('normalizes a base URL without /v1 and caps the timeout', async () => {
    openaiMock.create.mockResolvedValue({ model: 'm' });

    await testLlmConfig({ ...baseConfig, baseUrl: 'http://localhost:11434' }, 60_000);

    expect(openaiMock.instances[0]).toMatchObject({
      baseURL: 'http://localhost:11434/v1',
      timeout: 30_000,
    });
  });

  it('normalizes a trailing slash', async () => {
    openaiMock.create.mockResolvedValue({ model: 'm' });

    await testLlmConfig({ ...baseConfig, baseUrl: 'http://localhost:11434/' });

    expect(openaiMock.instances[0]).toMatchObject({
      baseURL: 'http://localhost:11434/v1',
    });
  });

  it('redacts the API key, bearer tokens and sk tokens from errors', async () => {
    openaiMock.create.mockRejectedValue(
      new Error('401 for key-1234567890 with Bearer abcdef123456 and sk-abcdef123456'),
    );

    const result = await testLlmConfig(baseConfig);

    expect(result.ok).toBe(false);
    expect(result.error).not.toContain('key-1234567890');
    expect(result.error).not.toContain('abcdef123456');
    expect(result.error).toContain('Bearer ***');
  });

  it('redacts a short API key from errors', async () => {
    openaiMock.create.mockRejectedValue(new Error('bad key: short'));

    const result = await testLlmConfig({ ...baseConfig, apiKey: 'short' });

    expect(result.error).toBe('bad key: ***');
  });

  it('supports keyless providers with the no-key sentinel', async () => {
    openaiMock.create.mockResolvedValue({ model: 'llama3.2' });

    const result = await testLlmConfig({ ...baseConfig, apiKey: '' });

    expect(result.ok).toBe(true);
    expect(openaiMock.instances[0]).toMatchObject({ apiKey: 'no-key' });
  });

  it('includes configured tags in the test request', async () => {
    openaiMock.create.mockResolvedValue({ model: 'llama3.2' });

    await testLlmConfig({ ...baseConfig, tags: ['user=jho'] });

    expect(openaiMock.create).toHaveBeenCalledWith(expect.objectContaining({ tags: ['user=jho'] }));
  });

  it('stringifies a non-Error rejection', async () => {
    openaiMock.create.mockRejectedValue('boom');

    const result = await testLlmConfig(baseConfig);

    expect(result).toEqual({ ok: false, error: 'boom' });
  });
});
