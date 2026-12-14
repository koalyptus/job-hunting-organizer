/**
 * Validation for Settings form values.
 *
 * The settings page edits global and campaign config through the MCP bridge.
 * This module is the single source of truth for what a form value must look
 * like before it is sent: it is pure (no React, no `browser.*`, no file access)
 * so the tabs and the bridge save path share one implementation, and the rules
 * mirror the server schema below.
 *
 * Rules (issue #155):
 *
 * - Empty values are valid. How an empty value is treated is per field:
 *   - `clear`: the normalized value is `''`, so the stored value is cleared
 *   - `keep`: the field is left out of the result, so the stored value stays
 *   - `omit`: the field is left out of the result (numbers and enums cannot
 *     be an empty string, so clearing them is not meaningful)
 * - URLs are checked only when non-empty: http(s) by default, with optional
 *   loopback-only and no-credentials rules.
 * - Numbers are optional integers (when the field says so) with min/max bounds.
 * - Enums must be one of the allowed values.
 * - Paths are never existence- or permission-checked; the form does not touch
 *   the filesystem.
 *
 * The specs mirror the CLI/MCP config schema (`GlobalConfigSchema`,
 * `CampaignConfigSchema`, `llmSchema`). The server re-parses the merged config
 * on write and rejects what its schema rejects, so this validator is the
 * field-level front end, not the only write gate.
 */

/** Log levels accepted by the global `logging.level` setting (matches `ALL_LOG_LEVELS`). */
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/** Hosts a loopback-only URL may point at. */
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost']);

/** The kind of value a settings field holds. */
export type FieldKind = 'text' | 'path' | 'url' | 'number' | 'enum' | 'secret';

/**
 * What an empty value means for a field.
 *
 * - `clear`: the normalized value is `''`, so the stored value is cleared
 * - `keep`: the field is left out of the result, so the stored value stays
 * - `omit`: the field is left out of the result; used when an empty value has
 *   no valid stored form (numbers, enums) or when clearing is not intended
 */
export type EmptyPolicy = 'clear' | 'keep' | 'omit';

/** A single settings field and the rules its value must satisfy. */
export interface FieldSpec {
  /** Key the form uses for the field; also the key in the normalized values. */
  key: string;
  /** Human-readable label used in error messages. */
  label: string;
  /** Kind of value. */
  kind: FieldKind;
  /** What an empty value means; defaults per kind. */
  empty?: EmptyPolicy;
  /** When true, an empty value is an error instead of being empty-allowed. */
  required?: boolean;
  /** Minimum allowed value (numbers). */
  min?: number;
  /** Maximum allowed value (numbers). */
  max?: number;
  /** When true, the number must be an integer. */
  integer?: boolean;
  /** Allowed values (enums). */
  options?: readonly string[];
  /** When true, the URL must be on a loopback host. */
  loopbackOnly?: boolean;
  /** When false (the default), a URL may not include a username or password. */
  allowCredentials?: boolean;
  /** Protocols a URL may use; defaults to http and https. */
  protocols?: readonly ('http:' | 'https:')[];
  /** Replaces the generated error message for this field (e.g. the bridge). */
  message?: string;
}

/** Form values keyed by field key. */
export type SettingsValues = Record<string, string>;

/** Result of validating a form: either the values to save or the field errors. */
export type SettingsValidationResult =
  { ok: true; values: SettingsValues } | { ok: false; errors: Record<string, string> };

/** Default handling of an empty value, per field kind. */
const DEFAULT_EMPTY_POLICY: Record<FieldKind, EmptyPolicy> = {
  text: 'clear',
  path: 'clear',
  url: 'clear',
  number: 'omit',
  enum: 'omit',
  secret: 'keep',
};

type FieldValidator = (spec: FieldSpec, value: string) => string | null;

/** Replaces a generated message with the field's own, when it has one. */
function invalid(spec: FieldSpec, fallback: string): string {
  return spec.message ?? fallback;
}

function validateUrl(spec: FieldSpec, value: string): string | null {
  let parsed: URL;

  try {
    parsed = new URL(value);
  } catch {
    return invalid(spec, `${spec.label} must be a valid URL.`);
  }

  const protocols = spec.protocols ?? ['http:', 'https:'];

  if (!protocols.some((protocol) => protocol === parsed.protocol)) {
    return invalid(spec, `${spec.label} must be an http(s) URL.`);
  }

  if (!spec.allowCredentials && (parsed.username !== '' || parsed.password !== '')) {
    return invalid(spec, `${spec.label} must not include a username or password.`);
  }

  if (spec.loopbackOnly && !LOOPBACK_HOSTS.has(parsed.hostname)) {
    return invalid(spec, `${spec.label} must be a local address (127.0.0.1 or localhost).`);
  }

  return null;
}

const NUMBER_PATTERN = /^[+-]?\d+(\.\d+)?$/;

function validateNumber(spec: FieldSpec, value: string): string | null {
  if (!NUMBER_PATTERN.test(value)) {
    return invalid(spec, `${spec.label} must be a number.`);
  }

  const number = Number(value);

  if (spec.integer === true && !Number.isInteger(number)) {
    return invalid(spec, `${spec.label} must be a whole number.`);
  }

  if (spec.min !== undefined && number < spec.min) {
    return invalid(spec, `${spec.label} must be at least ${spec.min}.`);
  }

  if (spec.max !== undefined && number > spec.max) {
    return invalid(spec, `${spec.label} must be at most ${spec.max}.`);
  }

  return null;
}

function validateEnum(spec: FieldSpec, value: string): string | null {
  const options = spec.options ?? [];

  return options.includes(value)
    ? null
    : invalid(spec, `${spec.label} must be one of: ${options.join(', ')}.`);
}

/**
 * Reject a NUL character in a path.
 *
 * A path cannot contain NUL on any supported platform, so it is a format
 * error rather than an existence or permission question. Everything else
 * about a path (existence, permissions, separators) is left to the user and
 * the server.
 */
function validatePath(spec: FieldSpec, value: string): string | null {
  return value.includes('\0')
    ? invalid(spec, `${spec.label} must not contain a null character.`)
    : null;
}

const validators: Record<FieldKind, FieldValidator> = {
  text: (_spec, _value) => null,
  path: validatePath,
  secret: (_spec, _value) => null,
  url: validateUrl,
  number: validateNumber,
  enum: validateEnum,
};

/**
 * Validate one field's raw form value.
 *
 * The value is trimmed before it is checked. An empty value is valid unless
 * the field is `required`; the empty policy (`clear`/`keep`/`omit`) is applied
 * by {@link validateSettingsValues} when it builds the values to save.
 *
 * @param spec - Field rules.
 * @param raw - Raw form value.
 * @returns An error message, or null when the value is acceptable.
 */
export function validateField(spec: FieldSpec, raw: string): string | null {
  const value = raw.trim();

  if (value === '') {
    return spec.required ? invalid(spec, `${spec.label} is required.`) : null;
  }

  return validators[spec.kind](spec, value);
}

/**
 * Validate a whole form and return the values to save.
 *
 * Only fields listed in `specs` are considered; the result contains one entry
 * per field that should be written, keyed by the field key. Fields whose empty
 * policy is `keep` or `omit` are omitted from the result when empty, so the
 * caller leaves the stored value alone. When any field is invalid the result
 * is `ok: false` with a message per field and no values, so the caller can
 * refuse to save at all.
 *
 * @param values - Raw form values keyed by field key; missing keys count as empty.
 * @param specs - Field rules, usually one of the exported spec sets.
 * @returns The normalized values to save, or the field-level errors.
 */
export function validateSettingsValues(
  values: SettingsValues,
  specs: readonly FieldSpec[],
): SettingsValidationResult {
  const errors: Record<string, string> = {};
  const normalized: SettingsValues = {};

  for (const spec of specs) {
    const raw = values[spec.key] ?? '';
    const error = validateField(spec, raw);

    if (error !== null) {
      errors[spec.key] = error;
      continue;
    }

    const policy = spec.empty ?? DEFAULT_EMPTY_POLICY[spec.kind];
    const trimmed = raw.trim();

    if (trimmed === '' && (policy === 'keep' || policy === 'omit')) {
      continue;
    }

    normalized[spec.key] = trimmed;
  }

  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, values: normalized };
}

/** Fields for one entry of the global LLM list (`global.llm[]`). */
export const LLM_ENTRY_FIELDS: readonly FieldSpec[] = [
  { key: 'baseUrl', label: 'Base URL', kind: 'url', empty: 'omit' },
  { key: 'apiKey', label: 'API key', kind: 'secret', empty: 'keep' },
  { key: 'model', label: 'Model', kind: 'text', empty: 'omit' },
  {
    key: 'timeoutMs',
    label: 'Timeout (ms)',
    kind: 'number',
    min: 30_000,
    max: 3_600_000,
    integer: true,
    empty: 'omit',
  },
  { key: 'tags', label: 'Tags', kind: 'text', empty: 'clear' },
];

/** Fields for the global config outside the LLM list. */
export const GLOBAL_SETTINGS_FIELDS: readonly FieldSpec[] = [
  // Kept, not cleared: an empty data root has no safe interpretation.
  { key: 'dataRoot', label: 'Data root', kind: 'path', empty: 'omit' },
  { key: 'github.user', label: 'GitHub user', kind: 'text' },
  { key: 'github.token', label: 'GitHub token', kind: 'secret', empty: 'keep' },
  {
    key: 'fetch.timeoutMs',
    label: 'Fetch timeout (ms)',
    kind: 'number',
    min: 5_000,
    max: 120_000,
    integer: true,
    empty: 'omit',
  },
  { key: 'logging.level', label: 'Log level', kind: 'enum', options: LOG_LEVELS, empty: 'omit' },
  { key: 'logging.file', label: 'Log file', kind: 'path' },
];

/** Fields for a campaign config. */
export const CAMPAIGN_SETTINGS_FIELDS: readonly FieldSpec[] = [
  { key: 'profile.path', label: 'Profile path', kind: 'path' },
  { key: 'cv.path', label: 'CV path', kind: 'path' },
  { key: 'linkedin.url', label: 'LinkedIn URL', kind: 'url' },
  { key: 'applied.dir', label: 'Applied folder', kind: 'path' },
  { key: 'knowledgeBase.dir', label: 'Knowledge base folder', kind: 'path' },
  {
    key: 'knowledgeBase.maxChars',
    label: 'Knowledge base max characters',
    kind: 'number',
    min: 1,
    integer: true,
    empty: 'omit',
  },
];

/** Advanced campaign paths the Campaign tab edits (issue #162). */
export const CAMPAIGN_ADVANCED_FIELDS: readonly FieldSpec[] = [
  { key: 'applied.dir', label: 'Applied folder', kind: 'path' },
  { key: 'profile.path', label: 'Profile path', kind: 'path' },
];

/** The profile path field the Campaign tab edits (issue #162). */
export const CAMPAIGN_PROFILE_FIELD: FieldSpec = {
  key: 'profile.path',
  label: 'Profile path',
  kind: 'path',
};
