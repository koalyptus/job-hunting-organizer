import OpenAI from 'openai';
import { performance } from 'node:perf_hooks';
import { createLlmFetch } from '../fetch.js';
import type { LlmConfig } from '../types.js';

/** Default timeout for a connection test (20 seconds). */
export const DEFAULT_LLM_TEST_TIMEOUT_MS = 20_000;

/** Result of a connection test. Never includes the API key. */
export interface LlmTestResult {
  ok: boolean;
  model?: string;
  durationMs?: number;
  error?: string;
}

function normalizeBaseUrl(url: string): string {
  if (url.endsWith('/v1')) {
    return url;
  }
  return url.endsWith('/') ? `${url}v1` : `${url}/v1`;
}

function sanitizeTestError(error: unknown, apiKey: string): string {
  const raw = error instanceof Error ? error.message : String(error);
  let message = raw.slice(0, 500);

  if (apiKey.length > 0) {
    message = message.split(apiKey).join('***');
  }
  message = message.replace(/\bbearer\s+[^\s]+/gi, 'Bearer ***');
  message = message.replace(/\b(sk-[A-Za-z0-9_-]{8,})\b/g, '***');

  return message;
}

/**
 * Send a minimal chat completion to verify an LLM entry.
 *
 * Uses the supplied API key (the caller may pass the stored key or a newly
 * typed one) and returns only a status, the model echo, and a sanitized error.
 * The key is never included in the result or logs.
 *
 * @param config - The provider configuration to test.
 * @param timeoutMs - Test timeout; capped by the entry's own timeout.
 * @returns The test result.
 */
export async function testLlmConfig(
  config: LlmConfig,
  timeoutMs = DEFAULT_LLM_TEST_TIMEOUT_MS,
): Promise<LlmTestResult> {
  const timeout = Math.min(timeoutMs, config.timeoutMs);
  const started = performance.now();
  const client = new OpenAI({
    baseURL: normalizeBaseUrl(config.baseUrl),
    apiKey: config.apiKey || 'no-key',
    maxRetries: 0,
    timeout,
    fetch: createLlmFetch(timeout),
  });

  try {
    const tags = (config.tags ?? []).filter((tag) => tag !== '');
    const extraBody: Record<string, unknown> = {};
    if (tags.length > 0) {
      extraBody.tags = tags;
    }

    const response = await client.chat.completions.create({
      model: config.model,
      messages: [{ role: 'user', content: 'Reply with OK.' }],
      max_tokens: 1,
      temperature: 0,
      ...extraBody,
    });

    return {
      ok: true,
      model: response.model,
      durationMs: Math.round(performance.now() - started),
    };
  } catch (error) {
    return { ok: false, error: sanitizeTestError(error, config.apiKey) };
  }
}
