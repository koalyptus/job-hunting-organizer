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
 * Whether a path is absolute for POSIX or Windows (drive letter or UNC).
 */
function isAbsolutePath(value: string): boolean {
  return value.startsWith('/') || /^[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\');
}

/**
 * Validate the source list: no blank entries, no NUL characters, and
 * absolute paths (relative paths resolve against the MCP server's CWD,
 * which users can't see, so they are rejected rather than guessed).
 *
 * @param sources - Source paths in form order.
 * @returns An error message, or `undefined` when the list is valid.
 */
export function validateKnowledgeBaseSources(sources: readonly string[]): string | undefined {
  for (const source of sources) {
    const trimmed = source.trim();

    if (trimmed === '') {
      return 'Knowledge base sources must not contain blank entries.';
    }

    if (trimmed.includes('\0')) {
      return 'Knowledge base sources must not contain a null character.';
    }

    if (!isAbsolutePath(trimmed)) {
      return 'Knowledge base sources must be absolute paths (for example /home/me/notes/me.md or C:\\notes\\me.md).';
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
