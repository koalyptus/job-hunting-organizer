/**
 * LLM list types and pure helpers for the Settings LLM tab.
 *
 * The stored config is `global.llm`, an ordered array: the first entry is the
 * active provider and the rest are fallbacks (`firstLlmConfig` reads index 0,
 * `chatComplete` tries the array in order). The UI never sends an API key it
 * did not type; a patch entry without `apiKey` keeps the stored key, and
 * `previousIndex` ties a patch entry to the current entry it edits so reordering
 * cannot attach a key to the wrong provider.
 */

/** A stored provider as the Settings UI sees it. Never includes the API key. */
export interface LlmEntryConfig {
  /** OpenAI-compatible endpoint base URL. */
  baseUrl: string;
  /** Model identifier. */
  model: string;
  /** Request timeout in milliseconds. */
  timeoutMs: number;
  /** Provider tags; empty when the entry has none. */
  tags: readonly string[];
  /** Whether an API key is stored. The value itself is never returned. */
  hasApiKey: boolean;
}

/** One entry in a save patch. */
export interface LlmListPatchEntry {
  /**
   * Index of the current entry this patch entry edits. Omit it to add a new
   * entry. The server rejects a duplicate or out-of-range index.
   */
  previousIndex?: number;
  /** Base URL; omit to keep the stored value. */
  baseUrl?: string;
  /** API key; omit to keep the stored key. Send only a newly typed key. */
  apiKey?: string;
  /** Model; omit to keep the stored model. */
  model?: string;
  /** Timeout in milliseconds; omit to keep the stored timeout. */
  timeoutMs?: number;
  /** Tags; omit to keep the stored tags. Send an empty array to clear them. */
  tags?: readonly string[];
}

/** The full list patch sent to `update_config`. */
export interface LlmListPatch {
  llm: LlmListPatchEntry[];
}

/** Arguments for a connection test. Omit `apiKey` to use the stored key. */
export interface LlmTestRequest {
  /** Existing entry index; omit to test a new entry with the supplied overrides. */
  index?: number;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  /** A newly typed key; omit to use the stored key. */
  apiKey?: string;
}

/** Result of a connection test. Never includes the API key. */
export type LlmTestResult =
  { ok: true; model?: string; durationMs?: number } | { ok: false; error: string };

/** A form draft for one provider. */
export interface LlmEntryDraft {
  /** Typed row key, used for React keys and field errors. */
  key: string;
  /** Index of the current entry this row edits; absent for a new row. */
  previousIndex?: number;
  /** Whether the edited entry has a stored API key. */
  hasApiKey: boolean;
  baseUrl: string;
  /** The typed key; empty means "keep the stored key". Never the stored value. */
  apiKey: string;
  model: string;
  /** Timeout as a form string; empty means keep the stored timeout. */
  timeoutMs: string;
  /** Tags as a comma-separated form string. */
  tags: string;
  /** Tags the row started with; the save omits the field when unchanged. */
  initialTags: string;
}

/** Schema default base URL for a new provider. */
export const DEFAULT_LLM_BASE_URL = 'http://localhost:11434/v1';

/** Schema default model for a new provider. */
export const DEFAULT_LLM_MODEL = 'llama3.1';

/** Schema default timeout (ms) for a new provider. */
export const DEFAULT_LLM_TIMEOUT_MS = 1_200_000;

/** Narrow an unknown value to a string record, or null. */
function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

/** Read a string field, or '' when absent or malformed. */
function stringField(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value : '';
}

/** Read a number field, or the schema default when absent or malformed. */
function numberField(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  return typeof value === 'number' ? value : DEFAULT_LLM_TIMEOUT_MS;
}

/** Read a string array, dropping non-string entries; [] when absent. */
function stringArrayField(record: Record<string, unknown>, key: string): string[] {
  const value = record[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

/**
 * Decode a `read_config` payload into provider entries.
 *
 * The MCP tool redacts every API key, so the result never carries one: a
 * non-empty redacted value maps to `hasApiKey: true` with no key material.
 * Missing or malformed sections degrade to empty values rather than throwing,
 * so a changed tool shape shows an empty form instead of crashing the tab.
 * Missing tags normalize to [] for the form; the draft keeps the original
 * string so the save path can omit the field when unchanged, preserving the
 * server's omitted-vs-empty distinction.
 *
 * @param config - Decoded `read_config` payload.
 * @returns The provider entries, in config order.
 */
export function toLlmEntries(config: unknown): LlmEntryConfig[] {
  const llm = asRecord(config)?.['llm'];

  if (!Array.isArray(llm)) {
    return [];
  }

  return llm.filter(isRecord).map((entry) => ({
    baseUrl: stringField(entry, 'baseUrl'),
    model: stringField(entry, 'model'),
    timeoutMs: numberField(entry, 'timeoutMs'),
    tags: stringArrayField(entry, 'tags'),
    hasApiKey: stringField(entry, 'apiKey') !== '',
  }));
}

/** Narrow an unknown value to a string record, or null. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Convert stored entries into form drafts. Each row keeps its current index as
 * `previousIndex` so a save can edit it in place.
 *
 * @param entries - Stored providers.
 * @returns One draft per entry, in order.
 */
export function draftsFromEntries(entries: readonly LlmEntryConfig[]): LlmEntryDraft[] {
  return entries.map((entry, index) => ({
    key: `existing-${index}`,
    previousIndex: index,
    hasApiKey: entry.hasApiKey,
    baseUrl: entry.baseUrl,
    apiKey: '',
    model: entry.model,
    timeoutMs: String(entry.timeoutMs),
    tags: entry.tags.join(', '),
    initialTags: entry.tags.join(', '),
  }));
}

/**
 * Create a draft for a new provider, pre-filled with the schema defaults.
 *
 * @param key - Stable row key.
 * @returns A new-entry draft; `previousIndex` is absent.
 */
export function createLlmDraft(key: string): LlmEntryDraft {
  return {
    key,
    baseUrl: DEFAULT_LLM_BASE_URL,
    apiKey: '',
    hasApiKey: false,
    model: DEFAULT_LLM_MODEL,
    timeoutMs: String(DEFAULT_LLM_TIMEOUT_MS),
    tags: '',
    initialTags: '',
  };
}

/**
 * Split a comma-separated tags field into trimmed, non-empty tags.
 *
 * @param value - Raw tags field value.
 * @returns The parsed tags, in order.
 */
export function parseTags(value: string): string[] {
  return value
    .split(',')
    .map((tag) => tag.trim())
    .filter((tag) => tag !== '');
}
