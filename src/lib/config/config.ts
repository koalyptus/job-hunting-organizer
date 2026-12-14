import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  resolveConfigHome,
  resolveCampaignRoot,
  resolveConfigPath,
  getDefaultCampaignName,
} from '../paths.js';
import type { GlobalConfig, CampaignConfig, LlmConfig } from '../../core/types.js';
import { moduleLogger } from '../logger/logger.js';
import {
  GlobalConfigSchema,
  CampaignConfigSchema,
  CURRENT_GLOBAL_CONFIG_VERSION,
  CURRENT_CAMPAIGN_CONFIG_VERSION,
} from './config.schema.js';
import { GLOBAL_MIGRATIONS, CAMPAIGN_MIGRATIONS, runMigrations } from './migrations.js';

const log = moduleLogger(import.meta.url);

// Re-export for callers that import `getDefaultCampaignName` from
// `./config.js`. The canonical definition lives in `./paths.ts` so
// `resolveCampaignRoot` can use it as a default without a circular
// import.
export { getDefaultCampaignName };

/**
 * Module-level cache for the loaded global config. Populated lazily by
 * {@link loadGlobalConfig} and invalidated by
 * {@link updateGlobalConfig} and {@link clearConfigCache}. Holding a
 * process-wide singleton is fine because config is read-mostly and the
 * tool runs as a single short-lived process per CLI invocation.
 */
let _globalConfig: GlobalConfig | null = null;

/**
 * Per-campaign cache for loaded campaign configs. Keyed by campaign
 * name. Invalidated by {@link updateCampaignConfig} (per key) and
 * {@link clearConfigCache} (all).
 */
const _campaignConfigCache: Map<string, CampaignConfig> = new Map();

// ── Config resolution helpers ───────────────────────────────────────────────

/**
 * Resolve a config value with optional env var override and default.
 * Lookup order: config → env → default.
 * @param configValue - Value from config (may be undefined).
 * @param envKey - Environment variable name (optional).
 * @param defaultValue - Fallback if both config and env are missing.
 * @returns The resolved value.
 */
export function getConfigValue(
  configValue: string | undefined,
  envKey: string | undefined,
  defaultValue: string,
): string {
  if (configValue !== undefined && configValue !== '') {
    return configValue;
  }
  if (envKey !== undefined) {
    const envVal = process.env[envKey];
    if (envVal !== undefined && envVal !== '') {
      return envVal;
    }
  }
  return defaultValue;
}

// ── Config loading ──────────────────────────────────────────────────────────

/**
 * Load and validate the global config from
 * `<configHome>/config.json`. The result is cached
 * process-wide; call {@link clearConfigCache} to invalidate.
 *
 * On `ENOENT` the file is treated as an empty config and the schema
 * defaults are applied. On any other read/parse error a one-shot
 * warning is written to stderr and an empty config is also used — the
 * tool prefers to start up with a known-good defaults shape rather
 * than crash, so individual commands can re-surface the problem
 * through `jho doctor`.
 * @returns The parsed (and defaulted) global config.
 */
export function loadGlobalConfig(): GlobalConfig {
  if (_globalConfig !== null) {
    log.debug('config.global.cache_hit');
    return _globalConfig;
  }

  const configHome = resolveConfigHome();
  const configPath = resolveConfigPath(configHome);

  let rawConfig: Record<string, unknown> = {};
  try {
    const configContent = readFileSync(configPath, 'utf8');
    rawConfig = JSON.parse(configContent);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      log.warn({ path: configPath, error: err }, 'config.parse.failed');
    }
    rawConfig = {};
  }

  const migrated = runMigrations(rawConfig, GLOBAL_MIGRATIONS, CURRENT_GLOBAL_CONFIG_VERSION);
  const parsed = GlobalConfigSchema.parse(migrated);
  _globalConfig = parsed;
  return _globalConfig;
}

/**
 * Load and validate the campaign config for `campaignName` from
 * `<campaignRoot>/config.json`. Cached per campaign.
 * Same fallback rules as {@link loadGlobalConfig}: missing file →
 * empty object → schema defaults; other read/parse errors warn and
 * continue with defaults.
 * @param campaignName - The campaign identifier (folder name under
 *   `<dataRoot>/campaigns/`).
 * @returns The parsed campaign config.
 */
export function loadCampaignConfig(campaignName: string): CampaignConfig {
  const cacheKey = campaignName;
  if (_campaignConfigCache.has(cacheKey)) {
    log.debug({ campaign: campaignName }, 'config.campaign.cache_hit');
    return _campaignConfigCache.get(cacheKey) as CampaignConfig;
  }

  const campaignRoot = resolveCampaignRoot(campaignName);
  const configPath = resolveConfigPath(campaignRoot);

  let rawConfig: Record<string, unknown> = {};
  try {
    const configContent = readFileSync(configPath, 'utf8');
    rawConfig = JSON.parse(configContent);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      log.warn({ path: configPath, error: err }, 'config.parse.failed');
    }
    rawConfig = {};
  }

  const migrated = runMigrations(rawConfig, CAMPAIGN_MIGRATIONS, CURRENT_CAMPAIGN_CONFIG_VERSION);
  const parsed = CampaignConfigSchema.parse(migrated);
  _campaignConfigCache.set(cacheKey, parsed);
  return parsed;
}

/**
 * True when the campaign directory exists. Used to refuse writes for a
 * campaign name that was never created instead of materializing a new
 * `config.json` for it.
 * @param campaignName - The campaign identifier (folder name under the data root).
 * @returns True if `<dataRoot>/campaigns/<name>` exists.
 */
export function campaignExists(campaignName: string): boolean {
  return existsSync(resolveCampaignRoot(campaignName));
}

/**
 * Load both config layers and return them separately.
 *
 * The global and campaign keys are disjoint by design — the campaign
 * layer never overrides a global field; it only adds per-campaign
 * paths. Callers that need a single object can do
 * `{ ...global, ...campaign }` themselves; the result is not exposed
 * here because the intersection type can't be expressed without a
 * type lie (`as` cast), and the merge is trivial enough that callers
 * should own it.
 * @param campaignName - The campaign to load. Defaults to `'default'`,
 *   which is also the campaign auto-created on first
 *   `jho campaign init`.
 * @returns The two source configs.
 */
export function getConfig(campaignName: string = 'default'): {
  global: GlobalConfig;
  campaign: CampaignConfig;
} {
  const global = loadGlobalConfig();
  const campaign = loadCampaignConfig(campaignName);

  return { global, campaign };
}

/**
 * Merge one legacy single-object `llm` patch into the current first entry.
 *
 * @param current - The current first entry, if any.
 * @param patch - The patch object.
 * @returns The merged entry, or the patch when there is no current entry.
 */
function mergeLlmEntry(current: LlmConfig | undefined, patch: Record<string, unknown>): unknown {
  return current === undefined ? patch : { ...current, ...patch };
}

/**
 * Merge a partial `llm` list patch into the current list.
 *
 * A patch entry may carry `previousIndex`, the index of the current entry it
 * edits. The merge keeps the fields that entry omits (notably `apiKey`, which
 * the Settings UI never sends) and emits the entries in patch order, which is
 * the new list order. Entries without `previousIndex` are new. An empty array
 * clears the list. A single object is the legacy shape and patches the first
 * entry.
 *
 * @param current - The current LLM entries, in order.
 * @param patch - The patch: an array of entries, one legacy object, or invalid.
 * @returns The merged entries, still carrying any `previousIndex` for the
 * schema to strip.
 * @throws {Error} When `previousIndex` is present but not an integer, when it
 * does not reference a current entry exactly once, or the patch is neither an
 * array nor an object.
 */
function mergeLlmListPatch(current: readonly LlmConfig[], patch: unknown): unknown[] {
  if (!Array.isArray(patch)) {
    if (patch === null || typeof patch !== 'object') {
      throw new Error('Invalid LLM list patch: expected an array or an object.');
    }

    return [mergeLlmEntry(current[0], patch as Record<string, unknown>)];
  }

  const used = new Set<number>();

  return patch.map((entry) => {
    const record = isPlainObject(entry) ? entry : null;
    const rawIndex = record?.['previousIndex'];

    if (rawIndex === undefined) {
      return entry;
    }

    if (typeof rawIndex !== 'number' || !Number.isInteger(rawIndex)) {
      throw new Error('Invalid LLM list patch: previousIndex must be an integer.');
    }

    if (used.has(rawIndex) || current[rawIndex] === undefined) {
      throw new Error(
        'Invalid LLM list patch: previousIndex must reference a current entry exactly once.',
      );
    }

    used.add(rawIndex);
    return { ...current[rawIndex], ...record };
  });
}

/**
 * Merge a partial `github` patch into the current github section.
 *
 * A shallow top-level merge would replace the whole section and drop the
 * stored token when the patch omits it — the Settings UI sends `user` and
 * `repos` and omits `token` to keep it. Merge key-by-key instead; an
 * explicit `token`, including the empty string that clears it, replaces.
 *
 * @param current - The stored github section.
 * @param patch - The patch object.
 * @returns The merged github section.
 * @throws {Error} When the patch is not a non-null object.
 */
function mergeGithubConfig(
  current: GlobalConfig['github'],
  patch: unknown,
): GlobalConfig['github'] {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new Error('Invalid github patch: expected an object.');
  }

  return { ...current, ...(patch as Record<string, unknown>) };
}

/**
 * Shallow-merge `update` into the current global config, validate the
 * result, ensure the parent directory exists, then write the new
 * config atomically via {@link writeFileSync} (overwrite-in-place;
 * the global config is small and lives outside the per-app lock
 * domain). The global cache is invalidated on success.
 *
 * An `llm` array patch is merged entry-by-entry (see
 * {@link mergeLlmListPatch}) so a partial entry can keep the stored secret.
 *
 * Throws if the merged object fails `GlobalConfigSchema.parse` —
 * callers should let it bubble so `jho config` shows a clear error.
 * @param update - Partial fields to merge over the current config.
 */
export function updateGlobalConfig(update: Partial<GlobalConfig>): void {
  const current = loadGlobalConfig();
  const patch: Record<string, unknown> = { ...update };

  if (patch['llm'] !== undefined) {
    patch['llm'] = mergeLlmListPatch(current.llm, patch['llm']);
  }

  if (patch['github'] !== undefined) {
    patch['github'] = mergeGithubConfig(current.github, patch['github']);
  }

  const updated = { ...current, ...patch };
  // Validate the merged object (and normalize the legacy single-object
  // `llm` shape and `logging.redactPaths`), then write it back with
  // `llm` as an array while preserving every other key the caller supplied.
  const parsed = GlobalConfigSchema.parse(updated);
  const normalized = {
    ...updated,
    llm: parsed.llm,
    logging: { ...updated.logging, ...parsed.logging },
  };

  const globalRoot = resolveConfigHome();
  const configPath = resolveConfigPath(globalRoot);

  mkdirSync(dirname(configPath), { recursive: true });

  writeFileSync(configPath, JSON.stringify(normalized, null, 2), 'utf8');

  _globalConfig = null;
  log.info({ path: configPath }, 'config.global.written');
}

/**
 * Shallow-merge `update` into the current campaign config, validate,
 * write to disk, and invalidate this campaign's cache entry. Same
 * semantics as {@link updateGlobalConfig} but scoped to one campaign.
 * @param campaignName - The campaign whose config to update.
 * @param update - Partial fields to merge over the current config.
 */
export function updateCampaignConfig(campaignName: string, update: Partial<CampaignConfig>): void {
  const current = loadCampaignConfig(campaignName);
  const updated = { ...current, ...update };
  CampaignConfigSchema.parse(updated);

  const campaignRoot = resolveCampaignRoot(campaignName);
  const configPath = resolveConfigPath(campaignRoot);

  mkdirSync(dirname(configPath), { recursive: true });

  writeFileSync(configPath, JSON.stringify(updated, null, 2), 'utf8');

  _campaignConfigCache.delete(campaignName);
  log.info({ campaign: campaignName }, 'config.campaign.written');
}

/**
 * Top-level keys a campaign-config patch may set. Mirrors
 * `CampaignConfigSchema`; keep the two in sync.
 */
const CAMPAIGN_CONFIG_PATCH_KEYS = [
  'version',
  'profile',
  'cv',
  'linkedin',
  'applied',
  'knowledgeBase',
] as const;

/**
 * Accepted keys per nested object section of a campaign-config patch.
 * Mirrors `CampaignConfigSchema`; keep the two in sync.
 */
const CAMPAIGN_CONFIG_SECTION_KEYS: Record<string, readonly string[]> = {
  profile: ['path'],
  cv: ['path'],
  linkedin: ['url'],
  applied: ['dir'],
  knowledgeBase: ['dir', 'maxChars', 'sources'],
};

/**
 * True for plain JSON objects (arrays and nulls are not sections).
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Merge a partial campaign-config patch into the current config, rejecting
 * unknown keys before anything is written.
 *
 * Nested objects merge key-by-key, so a patch can set a single field
 * (e.g. `{ knowledgeBase: { maxChars: 4000 } }`) without dropping the
 * siblings already stored. The merged result is validated against
 * `CampaignConfigSchema`; an invalid patch throws and the caller must not
 * write.
 *
 * @param current - The loaded campaign config to merge into.
 * @param patch - Partial config patch supplied by the caller.
 * @returns The merged, schema-valid campaign config.
 * @throws Error if the patch contains an unknown key.
 * @throws Error if the merged config fails `CampaignConfigSchema`.
 */
export function mergeCampaignConfigPatch(
  current: CampaignConfig,
  patch: Record<string, unknown>,
): CampaignConfig {
  const unknownTopLevel = Object.keys(patch).filter(
    (key) => !(CAMPAIGN_CONFIG_PATCH_KEYS as readonly string[]).includes(key),
  );
  if (unknownTopLevel.length > 0) {
    throw new Error(
      `Unknown campaign config key(s): ${unknownTopLevel.join(', ')}. ` +
        `Allowed keys: ${CAMPAIGN_CONFIG_PATCH_KEYS.join(', ')}.`,
    );
  }

  const currentRecord = current as unknown as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...currentRecord };

  for (const [key, value] of Object.entries(patch)) {
    const sectionKeys = CAMPAIGN_CONFIG_SECTION_KEYS[key];
    if (sectionKeys === undefined) {
      // Scalar key (e.g. `version`); the schema validates it below.
      merged[key] = value;
      continue;
    }
    if (!isPlainObject(value)) {
      throw new Error(`"${key}" must be an object in a campaign config patch.`);
    }

    const unknownNested = Object.keys(value).filter((k) => !sectionKeys.includes(k));
    if (unknownNested.length > 0) {
      throw new Error(
        `Unknown key(s) in "${key}" patch: ${unknownNested.join(', ')}. ` +
          `Allowed keys: ${sectionKeys.join(', ')}.`,
      );
    }

    merged[key] = { ...(currentRecord[key] as Record<string, unknown>), ...value };
  }

  const parsed = CampaignConfigSchema.safeParse(merged);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid campaign config patch: ${details}`);
  }
  return parsed.data;
}

/**
 * Drop both caches. Used by tests and by the in-process path that
 * runs `jho config` updates so subsequent reads see the on-disk
 * truth. The MCP server should call this after every `update_config`
 * tool call (handled by the server, not the core layer).
 */
export function clearConfigCache(): void {
  _globalConfig = null;
  _campaignConfigCache.clear();
}
