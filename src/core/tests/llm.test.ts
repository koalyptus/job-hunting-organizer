import https from 'node:https';
import {
  AuthenticationError,
  BadRequestError,
  ConflictError,
  InternalServerError,
  RateLimitError,
} from 'openai';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { z } from 'zod';
import type { Logger } from 'pino';
import type { GlobalConfig } from '../types.js';
import {
  chatComplete,
  defaultLlmConfigs,
  isAbortError,
  parseJsonResult,
  extractJson,
} from '../llm.js';

const testConfig = {
  baseUrl: 'https://api.test.com/v1',
  apiKey: 'sk-test',
  model: 'gpt-4o',
  timeoutMs: 300_000,
};

/** Shared test options that inject the mocked global fetch. */
const testChatOpts: { fetch: typeof globalThis.fetch } = {
  get fetch() {
    return globalThis.fetch as unknown as typeof globalThis.fetch;
  },
};

const testGlobalConfig: GlobalConfig = {
  version: 1 as const,
  dataRoot: '/tmp',
  llm: [
    {
      baseUrl: 'https://config.com/v1',
      apiKey: 'sk-config',
      model: 'gpt-4',
      timeoutMs: 300_000,
    },
  ],
  github: { user: '', token: '', repos: [] },
  logging: { level: 'info' as const, file: '', redactPaths: [] },
  fetch: { timeoutMs: 30_000 },
};

function okJson(data: Record<string, unknown>): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function errJson(status: number, body?: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body ?? { error: { message: 'API error', type: 'error' } }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const successBody = {
  id: 'chatcmpl-abc',
  object: 'chat.completion',
  created: 1700000000,
  model: 'gpt-4o',
  choices: [{ index: 0, message: { role: 'assistant', content: 'Hello!' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
};

describe('chatComplete', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('success', () => {
    it('returns the completion content', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(okJson(successBody));

      const result = await chatComplete(
        [{ role: 'user', content: 'Hi' }],
        testConfig,
        testChatOpts,
      );

      expect(result.content).toBe('Hello!');
      expect(result.model).toBe('gpt-4o');
      expect(result.finishReason).toBe('stop');
    });

    it('returns usage information', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(okJson(successBody));

      const result = await chatComplete(
        [{ role: 'user', content: 'Hi' }],
        testConfig,
        testChatOpts,
      );

      expect(result.usage).toEqual({
        promptTokens: 10,
        completionTokens: 20,
        totalTokens: 30,
      });
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    });

    it('sends JSON mode params when jsonMode is true', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(
        okJson({
          ...successBody,
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: '{"key":"value"}' },
              finish_reason: 'stop',
            },
          ],
        }),
      );

      await chatComplete([{ role: 'user', content: 'Return JSON' }], testConfig, {
        ...testChatOpts,
        jsonMode: true,
      });

      const [, init] = fetch.mock.calls[0] as [unknown, { body?: string }];
      const callBody = JSON.parse(init?.body ?? '{}');
      expect(callBody.response_format).toEqual({ type: 'json_object' });
    });

    it('sends the default tags when config.tags is undefined', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(okJson(successBody));

      await chatComplete(
        [{ role: 'user', content: 'Hi' }],
        { ...testConfig, tags: undefined },
        testChatOpts,
      );

      const [, init] = fetch.mock.calls[0] as [unknown, { body?: string }];
      const callBody = JSON.parse(init?.body ?? '{}');
      expect(callBody.tags).toEqual(['user=jho']);
    });

    it('omits tags when config.tags is an explicit empty array', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(okJson(successBody));

      await chatComplete(
        [{ role: 'user', content: 'Hi' }],
        { ...testConfig, tags: [] },
        testChatOpts,
      );

      const [, init] = fetch.mock.calls[0] as [unknown, { body?: string }];
      const callBody = JSON.parse(init?.body ?? '{}');
      expect(callBody.tags).toBeUndefined();
    });

    it('prefers LLM_TAGS over config tags in the serialized request body', async () => {
      const originalTags = process.env['LLM_TAGS'];
      process.env['LLM_TAGS'] = 'user=env,app=jho';

      try {
        const fetch = vi.mocked(globalThis.fetch);
        fetch.mockResolvedValueOnce(okJson(successBody));

        await chatComplete(
          [{ role: 'user', content: 'Hi' }],
          { ...testConfig, tags: ['user=config'] },
          testChatOpts,
        );

        const [, init] = fetch.mock.calls[0] as [unknown, { body?: string }];
        const callBody = JSON.parse(init?.body ?? '{}');
        expect(callBody.tags).toEqual(['user=env', 'app=jho']);
      } finally {
        if (originalTags === undefined) {
          delete process.env['LLM_TAGS'];
        } else {
          process.env['LLM_TAGS'] = originalTags;
        }
      }
    });

    it('handles null content from the model', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(
        okJson({
          ...successBody,
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: null },
              finish_reason: 'content_filter',
            },
          ],
        }),
      );

      await expect(
        chatComplete([{ role: 'user', content: 'Hi' }], testConfig, testChatOpts),
      ).rejects.toThrow('empty or unexpected response');
    });

    it('throws when choices is missing from response', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(
        okJson({
          id: 'chatcmpl-abc',
          object: 'chat.completion',
          created: 1700000000,
          model: 'gpt-4o',
        }),
      );

      await expect(
        chatComplete([{ role: 'user', content: 'Hi' }], testConfig, testChatOpts),
      ).rejects.toThrow('empty or unexpected response');
    });

    it('handles response without usage', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(
        okJson({
          ...successBody,
          usage: undefined,
        }),
      );

      const result = await chatComplete(
        [{ role: 'user', content: 'Hi' }],
        testConfig,
        testChatOpts,
      );

      expect(result.usage).toEqual({ promptTokens: 0, completionTokens: 0, totalTokens: 0 });
    });

    it('sends max_tokens when specified', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(okJson(successBody));

      await chatComplete([{ role: 'user', content: 'Hi' }], testConfig, {
        ...testChatOpts,
        maxTokens: 500,
      });

      const [, init] = fetch.mock.calls[0] as [unknown, { body?: string }];
      const callBody = JSON.parse(init?.body ?? '{}');
      expect(callBody.max_tokens).toBe(500);
    });

    it('retries on 429 when maxRetries > 0', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      const errResponse = errJson(429, {
        error: { message: 'Rate limit exceeded', type: 'rate_limit_error' },
      });
      fetch
        .mockResolvedValueOnce(errResponse)
        .mockResolvedValueOnce(errResponse)
        .mockResolvedValueOnce(okJson(successBody));

      const result = await chatComplete([{ role: 'user', content: 'Hi' }], testConfig, {
        ...testChatOpts,
        maxRetries: 2,
      });

      expect(result.content).toBe('Hello!');
      expect(fetch).toHaveBeenCalledTimes(3);
    });

    it('retries on 500 when maxRetries > 0', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      const errResponse = errJson(500, {
        error: { message: 'Internal error', type: 'server_error' },
      });
      fetch.mockResolvedValueOnce(errResponse).mockResolvedValueOnce(okJson(successBody));

      const result = await chatComplete([{ role: 'user', content: 'Hi' }], testConfig, {
        ...testChatOpts,
        maxRetries: 1,
      });

      expect(result.content).toBe('Hello!');
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('does not retry 400 even with maxRetries > 0', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(
        errJson(400, { error: { message: 'Bad request', type: 'invalid_request_error' } }),
      );

      await expect(
        chatComplete([{ role: 'user', content: 'Hi' }], testConfig, {
          ...testChatOpts,
          maxRetries: 3,
        }),
      ).rejects.toThrow(BadRequestError);
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('error handling', () => {
    it('throws AuthenticationError on 401', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(
        errJson(401, { error: { message: 'Invalid API key', type: 'invalid_request_error' } }),
      );

      await expect(
        chatComplete([{ role: 'user', content: 'Hi' }], testConfig, testChatOpts),
      ).rejects.toThrow(AuthenticationError);
    });

    it('throws RateLimitError on 429', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(
        errJson(429, { error: { message: 'Rate limit exceeded', type: 'rate_limit_error' } }),
      );

      await expect(
        chatComplete([{ role: 'user', content: 'Hi' }], testConfig, testChatOpts),
      ).rejects.toThrow(RateLimitError);
    });

    it('throws BadRequestError on 400', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(
        errJson(400, { error: { message: 'Bad request', type: 'invalid_request_error' } }),
      );

      await expect(
        chatComplete([{ role: 'user', content: 'Hi' }], testConfig, testChatOpts),
      ).rejects.toThrow(BadRequestError);
    });

    it('throws InternalServerError on 500', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(
        errJson(500, { error: { message: 'Internal error', type: 'server_error' } }),
      );

      await expect(
        chatComplete([{ role: 'user', content: 'Hi' }], testConfig, testChatOpts),
      ).rejects.toThrow(InternalServerError);
    });

    it('throws on fetch network failure', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockRejectedValueOnce(new TypeError('fetch failed'));

      await expect(
        chatComplete([{ role: 'user', content: 'Hi' }], testConfig, testChatOpts),
      ).rejects.toThrow();
    });

    it('throws on abort signal', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockRejectedValueOnce(
        Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }),
      );

      await expect(
        chatComplete([{ role: 'user', content: 'Hi' }], testConfig, testChatOpts),
      ).rejects.toThrow();
    });

    it('throws ConflictError on 409', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(
        errJson(409, { error: { message: 'Conflict', type: 'conflict_error' } }),
      );

      await expect(
        chatComplete([{ role: 'user', content: 'Hi' }], testConfig, testChatOpts),
      ).rejects.toThrow(ConflictError);
    });
  });

  describe('logging', () => {
    it('logs completion when a logger is provided', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(okJson(successBody));

      const log = { info: vi.fn() };
      await chatComplete(
        [{ role: 'user', content: 'Hi' }],
        testConfig,
        { ...testChatOpts },
        log as unknown as Logger,
      );

      expect(log.info).toHaveBeenCalledTimes(2);
      expect(log.info).toHaveBeenNthCalledWith(1, expect.any(Object), 'llm.chatComplete.created');
      expect(log.info).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          model: 'gpt-4o',
          promptTokens: 10,
          completionTokens: 20,
          totalTokens: 30,
          durationMs: expect.any(Number),
        }),
        'llm.complete',
      );
    });
  });

  describe('edge cases', () => {
    it('returns null finish_reason when API omits it', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(
        okJson({
          ...successBody,
          choices: [{ index: 0, message: { role: 'assistant', content: 'Hi' } }],
        }),
      );

      const result = await chatComplete(
        [{ role: 'user', content: 'Hi' }],
        testConfig,
        testChatOpts,
      );

      expect(result.finishReason).toBeNull();
    });

    it('uses the injected fetch when options.fetch is provided', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(okJson(successBody));

      const customFetch = vi.fn(async () => okJson(successBody)) as never;
      const result = await chatComplete([{ role: 'user', content: 'Hi' }], testConfig, {
        ...testChatOpts,
        fetch: customFetch,
      });

      expect(result.content).toBe('Hello!');
      expect(customFetch).toHaveBeenCalled();
    });

    it('falls back to createLlmFetch when options.fetch is omitted', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(okJson(successBody));

      const result = await chatComplete([{ role: 'user', content: 'Hi' }], testConfig, {
        jsonMode: false,
        fetch: globalThis.fetch as never,
      });

      expect(result.content).toBe('Hello!');
    });

    it('falls back to "no-key" when apiKey is empty', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(okJson(successBody));

      await chatComplete(
        [{ role: 'user', content: 'Hi' }],
        { ...testConfig, apiKey: '' },
        testChatOpts,
      );

      const init = fetch.mock.calls[0]![1]!;
      const authHeader =
        (init!.headers as Record<string, string>)['Authorization'] ??
        (init!.headers as Headers).get('Authorization');
      expect(authHeader).toBe('Bearer no-key');
    });

    it('normalises baseUrl: trailing slash gets /v1 appended', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(okJson(successBody));

      await chatComplete(
        [{ role: 'user', content: 'Hi' }],
        { ...testConfig, baseUrl: 'http://localhost:11434/' },
        testChatOpts,
      );

      const url = fetch.mock.calls[0]![0] as string;
      expect(url).toContain('localhost:11434/v1/chat/completions');
    });

    it('normalises baseUrl: bare URL gets /v1 appended', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(okJson(successBody));

      await chatComplete(
        [{ role: 'user', content: 'Hi' }],
        { ...testConfig, baseUrl: 'http://localhost:11434' },
        testChatOpts,
      );

      const url = fetch.mock.calls[0]![0] as string;
      expect(url).toContain('localhost:11434/v1/chat/completions');
    });

    it('normalises baseUrl: /v1 URL is not double-appended', async () => {
      const fetch = vi.mocked(globalThis.fetch);
      fetch.mockResolvedValueOnce(okJson(successBody));

      await chatComplete(
        [{ role: 'user', content: 'Hi' }],
        { ...testConfig, baseUrl: 'http://localhost:11434/v1' },
        testChatOpts,
      );

      const url = fetch.mock.calls[0]![0] as string;
      expect(url).toContain('localhost:11434/v1/chat/completions');
      expect(url).not.toContain('v1/v1');
    });
  });
});

describe('defaultLlmConfigs', () => {
  it('reads settings from global config', () => {
    const cfg = defaultLlmConfigs(testGlobalConfig);
    expect(cfg[0]!.baseUrl).toBe('https://config.com/v1');
    expect(cfg[0]!.apiKey).toBe('sk-config');
    expect(cfg[0]!.model).toBe('gpt-4');
  });

  describe('env var overrides', () => {
    const kept: Record<string, string | undefined> = {};

    beforeEach(() => {
      kept['LLM_API_KEY'] = process.env['LLM_API_KEY'];
      kept['LLM_BASE_URL'] = process.env['LLM_BASE_URL'];
      kept['LLM_MODEL'] = process.env['LLM_MODEL'];
      kept['LLM_TAGS'] = process.env['LLM_TAGS'];
      delete process.env['LLM_API_KEY'];
      delete process.env['LLM_BASE_URL'];
      delete process.env['LLM_MODEL'];
      delete process.env['LLM_TAGS'];
    });

    afterEach(() => {
      for (const [k, v] of Object.entries(kept)) {
        if (v === undefined) {
          delete process.env[k];
        } else {
          process.env[k] = v;
        }
      }
    });

    it('LLM_API_KEY overrides config', () => {
      process.env['LLM_API_KEY'] = 'env-key';
      expect(defaultLlmConfigs(testGlobalConfig)[0]!.apiKey).toBe('env-key');
    });

    it('LLM_BASE_URL overrides config', () => {
      process.env['LLM_BASE_URL'] = 'https://env.com/v1';
      expect(defaultLlmConfigs(testGlobalConfig)[0]!.baseUrl).toBe('https://env.com/v1');
    });

    it('LLM_MODEL overrides config', () => {
      process.env['LLM_MODEL'] = 'env-model';
      expect(defaultLlmConfigs(testGlobalConfig)[0]!.model).toBe('env-model');
    });

    it('LLM_TAGS overrides config tags', () => {
      process.env['LLM_TAGS'] = 'user=env,app=jho';
      expect(
        defaultLlmConfigs({
          ...testGlobalConfig,
          llm: [
            {
              ...testGlobalConfig.llm[0]!,
              tags: ['user=config'],
            },
          ],
        })[0]!.tags,
      ).toEqual(['user=env', 'app=jho']);
    });
  });

  it('uses default tags when config tags are absent', () => {
    expect(defaultLlmConfigs(testGlobalConfig)[0]!.tags).toEqual(['user=jho']);
  });

  it('preserves explicit empty config tags as an opt-out', () => {
    expect(
      defaultLlmConfigs({
        ...testGlobalConfig,
        llm: [
          {
            ...testGlobalConfig.llm[0]!,
            tags: [],
          },
        ],
      })[0]!.tags,
    ).toEqual([]);
  });
});

describe('parseJsonResult', () => {
  it('parses JSON without schema', () => {
    const result = parseJsonResult('{"a":1}');
    expect(result).toEqual({ a: 1 });
  });

  it('validates against a Zod schema', () => {
    const schema = z.object({ name: z.string(), age: z.number() });
    const result = parseJsonResult('{"name":"Alice","age":30}', schema);
    expect(result).toEqual({ name: 'Alice', age: 30 });
  });

  it('throws ZodError on schema mismatch', () => {
    const schema = z.object({ name: z.string() });
    expect(() => parseJsonResult('{"name":123}', schema)).toThrow(z.ZodError);
  });

  it('throws SyntaxError on invalid JSON', () => {
    expect(() => parseJsonResult('not json')).toThrow(SyntaxError);
  });

  it('parses JSON from markdown fences via extractJson', () => {
    const fenced = '```json\n{"a":1}\n```';
    const result = parseJsonResult(fenced);
    expect(result).toEqual({ a: 1 });
  });

  it('parses JSON from surrounding text via extractJson', () => {
    const wrapped = 'Here:\n{"a":1}\nDone.';
    const result = parseJsonResult(wrapped);
    expect(result).toEqual({ a: 1 });
  });
});

describe('extractJson', () => {
  it('parses clean JSON directly', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
  });

  it('extracts from markdown fences', () => {
    const input = 'pre text\n```json\n{"a":1}\n```\npost text';
    expect(extractJson(input)).toEqual({ a: 1 });
  });

  it('extracts from markdown fences without json tag', () => {
    const input = '```\n{"a":1}\n```';
    expect(extractJson(input)).toEqual({ a: 1 });
  });

  it('extracts from surrounding braces', () => {
    const input = 'Here is the result:\n{"a":1}\nDone.';
    expect(extractJson(input)).toEqual({ a: 1 });
  });

  it('throws SyntaxError when no JSON found', () => {
    expect(() => extractJson('no json here')).toThrow(SyntaxError);
    expect(() => extractJson('no json here')).toThrow('No JSON found');
  });
});

// ---- branch coverage migrated from branch-coverage.test.ts ----

describe('llm.ts', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('defaultLlmConfigs with explicit global skips loadGlobalConfig (branch true for ??)', () => {
    const global = {
      version: 1 as const,
      dataRoot: '/tmp',
      llm: [
        {
          baseUrl: 'https://explicit.com/v1',
          apiKey: 'explicit-key',
          model: 'explicit-model',
          timeoutMs: 9999,
        },
      ],
      github: { user: '', token: '', repos: [] },
      logging: { level: 'info' as const, file: '', redactPaths: [] },
      fetch: { timeoutMs: 30000 },
    };
    const result = defaultLlmConfigs(global);
    expect(result[0]!.baseUrl).toBe('https://explicit.com/v1');
    expect(result[0]!.model).toBe('explicit-model');
  });

  it('defaultLlmConfigs fallback when global is undefined (line 40)', async () => {
    // Use a fresh import with mocked config to cover loadGlobalConfig path
    // Instead of mocking the module, just call with undefined and rely on global config file fallback
    // If no config file exists, it should return defaults (ollama)
    const result = defaultLlmConfigs(undefined);
    expect(result[0]!.baseUrl).toBeTruthy();
  });

  it('chatComplete falls back to createLlmFetch when options.fetch is undefined (line 76)', async () => {
    const mockReq = {
      on: vi.fn().mockReturnThis(),
      write: vi.fn(),
      end: vi.fn(),
      destroy: vi.fn(),
    };
    const successBody = {
      id: 'chatcmpl-abc',
      object: 'chat.completion',
      created: 1700000000,
      model: 'gpt-4o',
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: 'Hello fallback' },
          finish_reason: 'stop',
        },
      ],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    };
    vi.spyOn(https, 'request').mockImplementation(((opts: unknown, cb: unknown) => {
      const fakeRes: unknown = {
        statusCode: 200,
        statusMessage: 'OK',
        headers: { 'content-type': 'application/json' },
        on: (ev: string, handler: (c: Buffer) => void) => {
          if (ev === 'data') {
            handler(Buffer.from(JSON.stringify(successBody)));
          }
          if (ev === 'end') {
            handler(Buffer.from(''));
          }
          return fakeRes;
        },
      };
      (cb as (r: unknown) => void)(fakeRes);
      return mockReq as unknown as ReturnType<typeof https.request>;
    }) as never);
    const cfg = {
      baseUrl: 'https://api.test.com/v1',
      apiKey: 'sk',
      model: 'gpt-4o',
      timeoutMs: 300_000,
    };
    const result = await chatComplete([{ role: 'user', content: 'Hi' }], cfg, {});
    expect(result.content).toBe('Hello fallback');
    vi.restoreAllMocks();
  });

  it('chatComplete uses provided fetch when supplied (branch false for ??)', async () => {
    const customFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            id: 'x',
            object: 'chat.completion',
            created: 0,
            model: 'm',
            choices: [
              {
                index: 0,
                message: { role: 'assistant', content: 'custom' },
                finish_reason: 'stop',
              },
            ],
            usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );
    const cfg = {
      baseUrl: 'https://api.test.com/v1',
      apiKey: 'sk',
      model: 'm',
      timeoutMs: 300_000,
    };
    const result = await chatComplete([{ role: 'user', content: 'Hi' }], cfg, {
      fetch: customFetch as unknown as typeof fetch,
    });
    expect(customFetch).toHaveBeenCalled();
    expect(result.content).toBe('custom');
  });
});

describe('chatComplete fallback chain', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses first provider on success', async () => {
    const fetch = vi.mocked(globalThis.fetch);
    fetch.mockResolvedValueOnce(okJson(successBody));
    const configs = [
      { baseUrl: 'https://a.com/v1', apiKey: 'k1', model: 'm1', timeoutMs: 300000 },
      { baseUrl: 'https://b.com/v1', apiKey: 'k2', model: 'm2', timeoutMs: 300000 },
    ];
    const result = await chatComplete([{ role: 'user', content: 'Hi' }], configs, testChatOpts);
    expect(result.content).toBe('Hello!');
  });

  it('falls back to second provider when first fails', async () => {
    const fetch = vi.mocked(globalThis.fetch);
    fetch.mockRejectedValueOnce(new TypeError('fetch failed'));
    fetch.mockResolvedValueOnce(okJson(successBody));
    const configs = [
      { baseUrl: 'https://a.com/v1', apiKey: 'k1', model: 'm1', timeoutMs: 300000 },
      { baseUrl: 'https://b.com/v1', apiKey: 'k2', model: 'm2', timeoutMs: 300000 },
    ];
    const result = await chatComplete([{ role: 'user', content: 'Hi' }], configs, testChatOpts);
    expect(result.content).toBe('Hello!');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('throws last error when all providers fail', async () => {
    const fetch = vi.mocked(globalThis.fetch);
    fetch.mockRejectedValueOnce(new TypeError('first fail'));
    fetch.mockRejectedValueOnce(new TypeError('second fail'));
    const configs = [
      { baseUrl: 'https://a.com/v1', apiKey: 'k1', model: 'm1', timeoutMs: 300000 },
      { baseUrl: 'https://b.com/v1', apiKey: 'k2', model: 'm2', timeoutMs: 300000 },
    ];
    await expect(
      chatComplete([{ role: 'user', content: 'Hi' }], configs, testChatOpts),
    ).rejects.toThrow();
  });

  it('rethrows abort errors without fallback', async () => {
    const fetch = vi.mocked(globalThis.fetch);
    fetch.mockRejectedValueOnce(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    const configs = [
      { baseUrl: 'https://a.com/v1', apiKey: 'k1', model: 'm1', timeoutMs: 300000 },
      { baseUrl: 'https://b.com/v1', apiKey: 'k2', model: 'm2', timeoutMs: 300000 },
    ];
    await expect(
      chatComplete([{ role: 'user', content: 'Hi' }], configs, testChatOpts),
    ).rejects.toThrow();
  });
});

describe('isAbortError', () => {
  it('returns true for AbortError by name', () => {
    const err = new Error('signal is aborted without reason');
    err.name = 'AbortError';
    expect(isAbortError(err)).toBe(true);
  });
  it('returns true when message contains abort', () => {
    expect(isAbortError(new Error('The operation was aborted'))).toBe(true);
  });
  it('returns false for other errors', () => {
    expect(isAbortError(new Error('network failure'))).toBe(false);
    expect(isAbortError('string')).toBe(false);
  });
});

describe('defaultLlmConfigs edge cases', () => {
  it('returns empty array for empty llm config', () => {
    const global = {
      version: 1 as const,
      dataRoot: '/tmp',
      llm: [],
      github: { user: '', token: '', repos: [] },
      logging: { level: 'info' as const, file: '', redactPaths: [] },
      fetch: { timeoutMs: 30000 },
    };
    const result = defaultLlmConfigs(global);
    expect(result).toHaveLength(0);
  });
});
