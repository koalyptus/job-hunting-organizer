/**
 * Paths in the global config that hold secrets. The value at each
 * path is replaced by {@link REDACTION_MARKER} unless the caller
 * passes `reveal: true`. The `envVar` field appears in the
 * replacement string so the user can recover by setting the variable.
 *
 * `SECRET_PATHS` covers the non-LLM secrets (`github.token`). LLM keys
 * are handled by {@link redactSecrets} for both the legacy object and
 * the canonical array shapes, since literal paths cannot express array
 * indices. Pino's array-aware LLM paths live in
 * `LLM_API_KEY_REDACT_PATHS` in `config/redact-paths.ts`.
 *
 * The campaign config carries no secrets, so the paths here only
 * apply when redaction runs on a global config. The generic
 * {@link redactSecrets} still works on a campaign config because the
 * `setAtPath` walker silently aborts on missing branches.
 *
 * Exported (not just module-private) so `core/logger.ts` can derive
 * its default redaction paths from the same source — single source
 * of truth for "where do secrets live".
 */
export const SECRET_PATHS: ReadonlyArray<{ keyPath: readonly string[]; envVar: string }> = [
  { keyPath: ['github', 'token'], envVar: 'GITHUB_TOKEN' },
];

/** The string substituted for secret values when `reveal` is `false`. */
const REDACTION_MARKER = '***';

/**
 * Return a deep clone of `config` with secret values replaced by a
 * redaction marker that names the environment variable the user should
 * set. Uses {@link structuredClone} so nested objects, arrays, and
 * dates are duplicated without sharing references with the caller.
 *
 * Generic over `T` because the remaining secret paths are absolute
 * (`github.token`) and a campaign config that happens to lack those
 * branches is a no-op — the function silently skips missing paths.
 * This lets `renderConfig` call it on either the global or
 * campaign config without a cast.
 * @param config - The config to redact.
 * @returns A new object with the same shape as `config`, safe to print.
 */
export function redactSecrets<T>(config: T): T {
  const out = structuredClone(config);
  for (const { keyPath, envVar } of SECRET_PATHS) {
    // An empty string carries no secret; masking it would falsely signal
    // "set" to readers that only see the redacted payload.
    if (readStringAtPath(out, keyPath) !== '') {
      setAtPath(out, keyPath, `${REDACTION_MARKER} (set ${envVar})`);
    }
  }
  // LLM secrets live in either the legacy single-object shape or the
  // canonical array shape; handle both here instead of in SECRET_PATHS,
  // whose literal paths cannot express array indices.
  const llm = (out as { llm?: unknown }).llm;
  const llmMarker = `${REDACTION_MARKER} (set LLM_API_KEY)`;
  if (Array.isArray(llm)) {
    for (let i = 0; i < llm.length; i++) {
      const entry = (llm as unknown[])[i];
      if (isRecord(entry) && typeof entry.apiKey === 'string' && entry.apiKey !== '') {
        setAtPath(out, ['llm', String(i), 'apiKey'], llmMarker);
      }
    }
  } else if (isRecord(llm) && typeof llm.apiKey === 'string' && llm.apiKey !== '') {
    setAtPath(out, ['llm', 'apiKey'], llmMarker);
  }
  return out;
}

/**
 * Read a string value at a path, or '' when a branch is missing or the
 * value is not a string.
 * @param obj - Value to read from.
 * @param path - Key path to the value.
 * @returns The string value, or ''.
 */
function readStringAtPath(obj: unknown, path: readonly string[]): string {
  let cur: unknown = obj;

  for (const key of path) {
    if (typeof cur !== 'object' || cur === null) {
      return '';
    }
    cur = (cur as Record<string, unknown>)[key];
  }

  return typeof cur === 'string' ? cur : '';
}

/** Narrow an unknown value to a string record, or false. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Set `value` at the given path in a nested object, mutating it in
 * place. Walks `path[0..n-2]` and aborts silently if any intermediate
 * step is missing or non-object — secrets may be absent from a
 * minimal config, which is fine to leave alone.
 * @param obj - The object to mutate. Usually the cloned result of
 *   {@link redactSecrets}.
 * @param path - The key path. Empty paths are ignored.
 * @param value - The value to set at the leaf.
 */
export function setAtPath(obj: unknown, path: readonly string[], value: unknown): void {
  if (path.length === 0) {
    return;
  }
  let cur: unknown = obj;
  for (let i = 0; i < path.length - 1; i++) {
    if (typeof cur !== 'object' || cur === null) {
      return;
    }
    cur = (cur as Record<string, unknown>)[path[i] ?? ''];
  }
  if (typeof cur !== 'object' || cur === null) {
    return;
  }
  (cur as Record<string, unknown>)[path[path.length - 1] ?? ''] = value;
}
