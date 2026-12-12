/**
 * Pino redaction paths for LLM API keys in both the canonical array
 * and the legacy single-object form.
 *
 * Literal paths cannot address array elements, so the canonical
 * `llm` array needs an entry wildcard. llm[*].apiKey covers a
 * root-level array; *.llm[*].apiKey covers a patch logged under a wrapper
 * key such as `patch`. The literal llm.apiKey and *.llm.apiKey paths
 * cover the legacy object at the root and under the same wrapper.
 */
export const LLM_API_KEY_REDACT_PATHS = [
  'llm[*].apiKey',
  '*.llm[*].apiKey',
  'llm.apiKey',
  '*.llm.apiKey',
] as const;

/**
 * Merge the LLM redaction paths into an existing list, preserving
 * user-supplied paths and removing duplicates.
 */
export function withLlmRedactionPaths(paths: readonly string[]): string[] {
  return Array.from(new Set([...paths, ...LLM_API_KEY_REDACT_PATHS]));
}
