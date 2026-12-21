/**
 * General (global) settings as the Settings UI sees them.
 *
 * The values come from the MCP `read_config` tool and are sent back to
 * `update_config` as a patch. Every field is part of the global config:
 * logging (level, file, file logging on/off, redaction paths) and the HTTP
 * fetch timeout. `dataRoot` is intentionally not represented here — no reader
 * currently resolves paths from the stored value, so editing it would change
 * nothing (see issue #163).
 */

import { LOG_LEVELS } from './validation';

/**
 * Log levels offered in the General tab. This is the same list the settings
 * form and the server schema accept, so every stored level can be displayed.
 */
export const GENERAL_LOG_LEVELS = LOG_LEVELS;

export type GeneralLogLevel = (typeof GENERAL_LOG_LEVELS)[number];

/** Smallest accepted HTTP fetch timeout, in milliseconds. */
export const MIN_TIMEOUT_MS = 5_000;

/** Largest accepted HTTP fetch timeout, in milliseconds. */
export const MAX_TIMEOUT_MS = 120_000;

/**
 * Current general settings, without secrets. `file` is the configured log
 * path; the empty string means "use the default log file".
 */
export interface GeneralConfigValues {
  /** Effective log level. */
  level: GeneralLogLevel;
  /** Custom log file path, or empty for the default. */
  file: string;
  /** Whether file logging is disabled. */
  disableFileLogging: boolean;
  /** Log redaction paths, in stored order. */
  redactPaths: string[];
  /** HTTP fetch timeout in milliseconds. */
  timeoutMs: number;
}

/**
 * The patch sent to `update_config`. Both sections are sent complete:
 * `update_config` shallow-merges top-level keys, so a partial `logging`
 * or `fetch` object would replace the stored section and drop its other
 * fields. `file: ''` explicitly restores the default log path.
 */
export interface GeneralConfigPatch {
  logging: {
    level: GeneralLogLevel;
    file: string;
    disableFileLogging: boolean;
    redactPaths: string[];
  };
  fetch: { timeoutMs: number };
}

/**
 * Build the `update_config` patch for validated form values.
 *
 * The whole logging and fetch sections are included so the stored sections
 * are replaced with exactly the edited values. The log file is trimmed; an
 * empty result means "default log file".
 *
 * @param values - Form values.
 * @returns The patch in the shape `update_config` expects.
 */
export function toGeneralConfigPatch(values: GeneralConfigValues): GeneralConfigPatch {
  return {
    logging: {
      level: values.level,
      file: values.file.trim(),
      disableFileLogging: values.disableFileLogging,
      redactPaths: [...values.redactPaths],
    },
    fetch: { timeoutMs: values.timeoutMs },
  };
}

/**
 * Decode a `read_config` payload into the general values the UI edits.
 *
 * Returns `null` when the logging or fetch section is missing or has a field
 * of the wrong type, so the UI can show an error instead of editing values
 * it did not actually read. A missing `file` means the default log path and
 * is read as the empty string. The timeout must be a finite integer inside
 * the schema bounds.
 *
 * @param config - Decoded `read_config` payload.
 * @returns The general values, or `null` when the payload is not usable.
 */
export function extractGeneralConfigValues(config: unknown): GeneralConfigValues | null {
  const logging = asRecord(asRecord(config)?.['logging']);
  const fetchSection = asRecord(asRecord(config)?.['fetch']);

  if (logging === null || fetchSection === null) {
    return null;
  }

  const { level, file: rawFile, disableFileLogging, redactPaths } = logging;
  // A missing log file means the default path; read it as the empty string.
  const filePath = rawFile === undefined ? '' : rawFile;
  const timeoutMs = fetchSection['timeoutMs'];

  if (
    typeof level !== 'string' ||
    !isLogLevel(level) ||
    typeof filePath !== 'string' ||
    typeof disableFileLogging !== 'boolean' ||
    !Array.isArray(redactPaths) ||
    !redactPaths.every((path) => typeof path === 'string') ||
    typeof timeoutMs !== 'number' ||
    !Number.isInteger(timeoutMs) ||
    timeoutMs < MIN_TIMEOUT_MS ||
    timeoutMs > MAX_TIMEOUT_MS
  ) {
    return null;
  }

  return {
    level,
    file: filePath,
    disableFileLogging,
    redactPaths: [...redactPaths],
    timeoutMs,
  };
}

/** Narrow an unknown value to a string record, or null. */
function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** True when the value is one of the levels the UI offers. */
function isLogLevel(value: string): value is GeneralLogLevel {
  return (GENERAL_LOG_LEVELS as readonly string[]).includes(value);
}
