/**
 * GitHub account settings as the Settings UI sees them. Never includes the
 * token: the MCP `read_config` payload redacts it, and the UI only needs to
 * know whether one is stored.
 */
export interface GithubConfigValues {
  /** GitHub username from `global.github.user`, empty when unset. */
  user: string;
  /** Repos to mine, in stored order. Empty means "all public repos". */
  repos: readonly string[];
  /** Whether a token is stored; the value itself is never returned. */
  hasToken: boolean;
}

/**
 * The patch sent to `update_config`. `token` is omitted when the draft is
 * empty so the stored token survives; the server merges the patch into the
 * current github section instead of replacing it.
 */
export interface GithubConfigPatch {
  github: {
    user: string;
    repos: string[];
    /** Newly typed token; omit to keep the stored value. */
    token?: string;
  };
}

/**
 * Build the github patch for validated form values.
 *
 * The user and repos are always sent; the token is sent only when the
 * trimmed draft is non-empty, so a whitespace-only draft keeps the stored
 * token. Empty repos entries are dropped and every value is trimmed.
 *
 * @param values - Form values, including the untyped token draft.
 * @returns The patch in the shape `update_config` expects.
 */
export function toGithubConfigPatch(values: {
  user: string;
  token: string;
  repos: readonly string[];
}): GithubConfigPatch {
  const token = values.token.trim();

  return {
    github: {
      user: values.user.trim(),
      repos: values.repos.map((repo) => repo.trim()).filter((repo) => repo !== ''),
      ...(token !== '' ? { token } : {}),
    },
  };
}

/**
 * Decode a `read_config` payload into the GitHub values the UI edits.
 *
 * The tool redacts the token, so a non-empty redacted value maps to
 * `hasToken: true` with no key material; an empty token maps to false.
 * Missing or malformed sections degrade to empty values rather than throwing.
 *
 * @param config - Decoded `read_config` payload.
 * @returns The GitHub user, repos, and whether a token is stored.
 */
export function extractGithubConfigValues(config: unknown): GithubConfigValues {
  const github = asRecord(asRecord(config)?.['github']);

  return {
    user: typeof github?.['user'] === 'string' ? github['user'] : '',
    repos: Array.isArray(github?.['repos'])
      ? github['repos'].filter((repo): repo is string => typeof repo === 'string')
      : [],
    hasToken: typeof github?.['token'] === 'string' && github['token'] !== '',
  };
}

/** Narrow an unknown value to a string record, or null. */
function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
