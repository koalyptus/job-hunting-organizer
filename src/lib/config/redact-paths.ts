/**
 * Pino redaction paths for array-form LLM API keys.
 *
 * Literal paths cannot address array elements, so the canonical
 * `llm` array needs an entry wildcard. `llm[*].apiKey` covers a
 * root-level `llm` array; `*.llm[*].apiKey` covers a patch logged
 * under a wrapper key such as `patch`.
 */
export const LLM_API_KEY_REDACT_PATHS = ['llm[*].apiKey', '*.llm[*].apiKey'] as const;
