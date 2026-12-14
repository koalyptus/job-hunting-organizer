import type { FieldSpec, SettingsValues } from './validation';

/**
 * Fields for the Sources tab: the two campaign settings that say what the
 * campaign is built from.
 *
 * Paths are never existence- or permission-checked; the form does not touch
 * the filesystem. URLs are checked only when non-empty (issue #158).
 */
export const SOURCES_FIELDS: readonly FieldSpec[] = [
  { key: 'cv.path', label: 'CV path', kind: 'path' },
  { key: 'linkedin.url', label: 'LinkedIn URL', kind: 'url' },
];

/** The two source values the extension stores for the active campaign. */
export interface CampaignConfigValues {
  /** CV path from `campaign.cv.path`, empty when unset. */
  cvPath: string;
  /** LinkedIn URL from `campaign.linkedin.url`, empty when unset. */
  linkedinUrl: string;
}

/**
 * Campaign config patch in the section form `update_campaign_config` merges.
 *
 * The patch keys are top-level sections, not dot paths: the tool merges
 * `cv` and `linkedin` key-by-key into the stored config.
 */
export interface CampaignSourcesPatch {
  cv: { path: string };
  linkedin: { url: string };
}

/**
 * Advanced campaign paths in the section form `update_campaign_config` merges.
 *
 * `applied.dir` is where the campaign reads applications from and
 * `profile.path` is where it reads profile.md from. Saving these only rewrites
 * the config; existing files are not moved (issue #162).
 */
export interface CampaignAdvancedPatch {
  applied: { dir: string };
  profile: { path: string };
}

/** Profile path patch in the section form `update_campaign_config` merges. */
export interface CampaignProfilePatch {
  profile: { path: string };
}

/** Any campaign config section patch the bridge can send. */
export type CampaignConfigPatch =
  CampaignSourcesPatch | CampaignAdvancedPatch | CampaignProfilePatch;

/**
 * Build the section patch the bridge sends for validated Sources values.
 *
 * @param values - Validated form values keyed by config path.
 * @returns The patch with `cv` and `linkedin` sections.
 */
export function toCampaignConfigPatch(values: SettingsValues): CampaignSourcesPatch {
  return {
    cv: { path: values['cv.path'] ?? '' },
    linkedin: { url: values['linkedin.url'] ?? '' },
  };
}

/**
 * Read the two source values out of a campaign config payload.
 *
 * Missing or non-string values degrade to the empty string rather than
 * throwing, so a changed tool shape shows empty fields instead of breaking
 * the tab.
 *
 * @param config - Decoded campaign config payload.
 * @returns The CV path and LinkedIn URL.
 */
export function extractCampaignConfigValues(config: unknown): CampaignConfigValues {
  const record = asRecord(config);

  return {
    cvPath: configString(record, 'cv', 'path'),
    linkedinUrl: configString(record, 'linkedin', 'url'),
  };
}

/** The two advanced campaign paths the Campaign tab can edit. */
export interface CampaignPathsValues {
  /** `applied.dir`, empty when unset (the campaign default). */
  appliedDir: string;
  /** `profile.path`, empty when unset (the campaign default). */
  profilePath: string;
}

/**
 * Build the advanced section patch the bridge sends for validated path values.
 *
 * @param values - Validated form values keyed by config path.
 * @returns The patch with `applied` and `profile` sections.
 */
export function toCampaignAdvancedPatch(values: SettingsValues): CampaignAdvancedPatch {
  return {
    applied: { dir: values['applied.dir'] ?? '' },
    profile: { path: values['profile.path'] ?? '' },
  };
}

/**
 * Read the advanced paths out of a campaign config payload.
 *
 * Missing or non-string values degrade to the empty string rather than
 * throwing, so a changed tool shape shows empty fields instead of breaking
 * the tab.
 *
 * @param config - Decoded campaign config payload.
 * @returns The applied folder and profile path.
 */
export function extractCampaignPathsValues(config: unknown): CampaignPathsValues {
  const record = asRecord(config);

  return {
    appliedDir: configString(record, 'applied', 'dir'),
    profilePath: configString(record, 'profile', 'path'),
  };
}

/** Narrow an unknown value to a string record, or null. */
function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

/** Read a string field from a config section, or '' when absent or malformed. */
function configString(
  config: Record<string, unknown> | null,
  section: string,
  field: string,
): string {
  const sectionValue = asRecord(config?.[section]);
  const fieldValue = sectionValue?.[field];

  return typeof fieldValue === 'string' ? fieldValue : '';
}
