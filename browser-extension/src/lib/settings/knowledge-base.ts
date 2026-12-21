/**
 * Knowledge base settings as the Settings UI sees them.
 *
 * The values come from the MCP `read_campaign_config` tool and are sent back
 * to `update_campaign_config` as a `knowledgeBase` patch. This tab is config
 * only: adding or ingesting files and re-syncing the knowledge base are M2
 * work (issue #173), so the panel never touches the filesystem and never
 * triggers an ingest.
 */

import type { SettingsValues } from './validation';

/**
 * Knowledge base values the panel edits.
 *
 * `maxChars` is the raw form string: the stored value may be unset, and an
 * empty input means "keep the current limit" rather than zero.
 */
export interface KnowledgeBaseValues {
  /** Knowledge base folder from `campaign.knowledgeBase.dir`, empty when unset. */
  dir: string;
  /** Max characters per document as a form string; empty when unset. */
  maxChars: string;
  /** Source paths from `campaign.knowledgeBase.sources`, in stored order. */
  sources: string[];
}

/**
 * The `knowledgeBase` section patch sent to `update_campaign_config`.
 *
 * `maxChars` is optional so an empty input leaves the stored limit alone; an
 * empty `sources` array is sent explicitly to clear the list.
 */
export interface KnowledgeBasePatch {
  knowledgeBase: {
    /** Knowledge base folder; empty means the campaign default. */
    dir: string;
    /** Maximum characters per document; omitted when the input is empty. */
    maxChars?: number;
    /** Source paths; empty means no sources. */
    sources: string[];
  };
}

/**
 * Build the knowledge base patch from validated form values and the source
 * list.
 *
 * @param values - Validated scalar values keyed by config path.
 * @param sources - Source paths in form order.
 * @returns The patch in the shape `update_campaign_config` expects.
 */
export function toKnowledgeBasePatch(
  values: SettingsValues,
  sources: readonly string[],
): KnowledgeBasePatch {
  const maxChars = values['knowledgeBase.maxChars'];

  return {
    knowledgeBase: {
      dir: values['knowledgeBase.dir'] ?? '',
      ...(maxChars === undefined ? {} : { maxChars: Number(maxChars) }),
      sources: [...sources],
    },
  };
}

/**
 * Decode a campaign config payload into the knowledge base values the UI
 * edits.
 *
 * Missing or malformed values degrade to empty rather than throwing, so a
 * changed tool shape shows empty fields instead of breaking the tab.
 *
 * @param config - Decoded campaign config payload.
 * @returns The knowledge base values.
 */
export function extractKnowledgeBaseValues(config: unknown): KnowledgeBaseValues {
  const record = asRecord(config);
  const section = asRecord(record?.['knowledgeBase']);
  const maxChars = section?.['maxChars'];

  return {
    dir: typeof section?.['dir'] === 'string' ? section['dir'] : '',
    // Only a positive integer is a usable limit; anything else is shown as
    // empty so the form does not claim a value the schema would reject.
    maxChars:
      typeof maxChars === 'number' && Number.isInteger(maxChars) && maxChars > 0
        ? String(maxChars)
        : '',
    sources: Array.isArray(section?.['sources'])
      ? section['sources'].filter((entry): entry is string => typeof entry === 'string')
      : [],
  };
}

/**
 * Validate the source list entries.
 *
 * Entries are paths: they must not be blank and must not contain a NUL
 * character (a path cannot contain one on any supported platform). Nothing
 * else is checked — the extension never touches the filesystem.
 *
 * @param sources - Source paths as held in the form.
 * @returns An error message, or undefined when the list is acceptable.
 */
export function validateKnowledgeBaseSources(sources: readonly string[]): string | undefined {
  for (const source of sources) {
    if (source.trim() === '') {
      return 'Knowledge base sources must not contain blank entries.';
    }

    if (source.includes('\0')) {
      return 'Knowledge base sources must not contain a null character.';
    }
  }

  return undefined;
}

/** Narrow an unknown value to a string record, or null. */
function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
