import type {
  CampaignConfigPatch,
  CampaignConfigValues,
  CampaignSourcesPatch,
} from '@/src/lib/settings/sources';
import type { KnowledgeBasePatch } from '@/src/lib/settings/knowledge-base';
import type { GithubConfigPatch, GithubConfigValues } from '@/src/lib/settings/github';
import type {
  GeneralConfigPatch,
  GeneralConfigValues,
  GeneralLogLevel,
} from '@/src/lib/settings/general';
import { GENERAL_LOG_LEVELS } from '@/src/lib/settings/general';
import type { CampaignSummary } from '@/src/mcp/types';
import type {
  LlmEntryConfig,
  LlmListPatchEntry,
  LlmTestRequest,
  LlmTestResult,
} from '@/src/lib/settings/llm';

/** Message sent from the popup or content script to the background worker. */
export type BridgeRequest =
  | { type: 'bridge/status' }
  | { type: 'bridge/campaigns' }
  | { type: 'bridge/applications'; campaign: string }
  | { type: 'bridge/track'; campaign: string; url: string }
  | { type: 'bridge/setBridgeUrl'; url: string }
  | { type: 'bridge/setCampaign'; campaign: string }
  | { type: 'bridge/campaignConfig' }
  | { type: 'bridge/setCampaignConfig'; patch: CampaignConfigPatch }
  | { type: 'bridge/createCampaign'; campaign: string }
  | { type: 'bridge/renameCampaign'; from: string; to: string }
  | { type: 'bridge/removeCampaign'; campaign: string }
  | { type: 'bridge/globalLlmConfig' }
  | { type: 'bridge/setGlobalLlm'; llm: LlmListPatchEntry[] }
  | { type: 'bridge/globalGithubConfig' }
  | { type: 'bridge/setGlobalGithub'; patch: GithubConfigPatch }
  | { type: 'bridge/globalGeneralConfig' }
  | { type: 'bridge/setGlobalGeneral'; patch: GeneralConfigPatch }
  | ({ type: 'bridge/testLlm' } & LlmTestRequest);

/** Message returned by the background worker. */
export type BridgeResponse =
  | { type: 'bridge/status'; ok: boolean; url: string; campaign: string; error?: string }
  | { type: 'bridge/campaigns'; ok: true; campaigns: unknown[] }
  | { type: 'bridge/campaigns'; ok: false; error: string }
  | { type: 'bridge/applications'; ok: true; entries: unknown[] }
  | { type: 'bridge/applications'; ok: false; error: string }
  | { type: 'bridge/track'; ok: true; slug: string }
  | { type: 'bridge/track'; ok: false; error: string }
  | ({ type: 'bridge/campaignConfig'; ok: true } & CampaignConfigValues)
  | { type: 'bridge/campaignConfig'; ok: false; error: string }
  | {
      type: 'bridge/renameCampaign';
      ok: true;
      from: string;
      to: string;
      /** Campaign list after the rename; omitted when the refresh read failed. */
      campaigns?: CampaignSummary[];
    }
  | { type: 'bridge/renameCampaign'; ok: false; error: string }
  | {
      type: 'bridge/createCampaign';
      ok: true;
      /** Name of the created campaign, as reported by the backend. */
      campaign: string;
      /** Campaign list after creation; omitted when the refresh read failed. */
      campaigns?: CampaignSummary[];
    }
  | { type: 'bridge/createCampaign'; ok: false; error: string }
  | {
      type: 'bridge/removeCampaign';
      ok: true;
      /** Name of the removed campaign, as requested. */
      campaign: string;
      /** Campaign list after the removal; omitted when the refresh read failed. */
      campaigns?: CampaignSummary[];
    }
  | { type: 'bridge/removeCampaign'; ok: false; error: string }
  | { type: 'bridge/globalLlmConfig'; ok: true; llm: LlmEntryConfig[] }
  | { type: 'bridge/globalLlmConfig'; ok: false; error: string }
  | ({ type: 'bridge/globalGithubConfig'; ok: true } & GithubConfigValues)
  | { type: 'bridge/globalGithubConfig'; ok: false; error: string }
  | ({ type: 'bridge/globalGeneralConfig'; ok: true } & GeneralConfigValues)
  | { type: 'bridge/globalGeneralConfig'; ok: false; error: string }
  | { type: 'bridge/testLlm'; ok: true; result: LlmTestResult }
  | { type: 'bridge/testLlm'; ok: false; error: string }
  | { type: 'bridge/setting'; ok: true }
  | { type: 'bridge/error'; ok: false; error: string };

/**
 * Narrow an untrusted runtime message to a recognised bridge request.
 *
 * @param message - Raw message received from the extension runtime.
 * @returns True when the message has a known type and the fields that type needs.
 */
export function isBridgeRequest(message: unknown): message is BridgeRequest {
  if (typeof message !== 'object' || message === null || !('type' in message)) {
    return false;
  }

  const candidate = message as Record<string, unknown>;

  switch (candidate.type) {
    case 'bridge/status':
    case 'bridge/campaigns':
      return true;

    case 'bridge/applications':
      return typeof candidate.campaign === 'string';

    case 'bridge/track':
      return typeof candidate.campaign === 'string' && typeof candidate.url === 'string';

    case 'bridge/setBridgeUrl':
      return typeof candidate.url === 'string';

    case 'bridge/setCampaign':
      return typeof candidate.campaign === 'string';

    case 'bridge/campaignConfig':
      return true;

    case 'bridge/setCampaignConfig':
      return isCampaignConfigPatch(candidate.patch);

    case 'bridge/createCampaign':
      return typeof candidate.campaign === 'string' && candidate.campaign.length > 0;

    case 'bridge/renameCampaign':
      return (
        typeof candidate.from === 'string' &&
        candidate.from.length > 0 &&
        typeof candidate.to === 'string' &&
        candidate.to.length > 0
      );

    case 'bridge/removeCampaign':
      return typeof candidate.campaign === 'string' && candidate.campaign.length > 0;

    case 'bridge/globalLlmConfig':
      return true;

    case 'bridge/globalGithubConfig':
      return true;

    case 'bridge/testLlm':
      return true;

    case 'bridge/setGlobalLlm':
      return Array.isArray(candidate.llm);

    case 'bridge/setGlobalGithub':
      return isGithubPatch(candidate.patch);

    case 'bridge/globalGeneralConfig':
      return true;

    case 'bridge/setGlobalGeneral':
      return isGeneralPatch(candidate.patch);

    default:
      return false;
  }
}

/** Check the section form of the Sources tab patch. */
function isCampaignSourcesPatch(value: unknown): value is CampaignSourcesPatch {
  return isStringSection(value, 'cv', 'path') && isStringSection(value, 'linkedin', 'url');
}

/** Check the section form of a campaign config patch: sources or knowledge base. */
function isCampaignConfigPatch(value: unknown): value is CampaignConfigPatch {
  return isCampaignSourcesPatch(value) || isKnowledgeBasePatch(value);
}

/** Check the section form of a knowledge base patch. */
function isKnowledgeBasePatch(value: unknown): value is KnowledgeBasePatch {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }

  const section = (value as Record<string, unknown>)['knowledgeBase'];

  if (typeof section !== 'object' || section === null || Array.isArray(section)) {
    return false;
  }

  const patch = section as Record<string, unknown>;

  // The write path spreads the raw section, so a key the form does not offer
  // would be persisted: reject it here instead of letting the server strip it.
  if (
    !Object.keys(patch).every((key) => key === 'dir' || key === 'maxChars' || key === 'sources')
  ) {
    return false;
  }

  if (typeof patch['dir'] !== 'string') {
    return false;
  }

  const maxChars = patch['maxChars'];
  const sources = patch['sources'];

  return (
    (maxChars === undefined || (Number.isInteger(maxChars) && (maxChars as number) > 0)) &&
    Array.isArray(sources) &&
    sources.every((entry) => typeof entry === 'string')
  );
}

/** Check the patch form of the General settings. */
function isGeneralPatch(value: unknown): value is GeneralConfigPatch {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }

  const patch = value as Record<string, unknown>;

  // The General endpoint owns only the logging and fetch sections; any
  // other top-level key would be merged into the stored config by
  // update_config, so reject it instead of silently writing it.
  if (!Object.keys(patch).every((key) => key === 'logging' || key === 'fetch')) {
    return false;
  }

  const logging = patch['logging'];
  const fetchSection = patch['fetch'];

  if (typeof logging !== 'object' || logging === null || Array.isArray(logging)) {
    return false;
  }

  if (typeof fetchSection !== 'object' || fetchSection === null || Array.isArray(fetchSection)) {
    return false;
  }

  const loggingSection = logging as Record<string, unknown>;
  const fetchValues = fetchSection as Record<string, unknown>;

  // Reject unknown keys inside each section too: updateGlobalConfig spreads
  // the raw nested values, so they would be persisted even though the schema
  // strips them from the parsed copy.
  if (
    !Object.keys(loggingSection).every(
      (key) =>
        key === 'level' || key === 'file' || key === 'disableFileLogging' || key === 'redactPaths',
    ) ||
    !Object.keys(fetchValues).every((key) => key === 'timeoutMs')
  ) {
    return false;
  }

  const redactPaths = loggingSection['redactPaths'];

  return (
    isLogLevel(loggingSection['level']) &&
    typeof loggingSection['file'] === 'string' &&
    typeof loggingSection['disableFileLogging'] === 'boolean' &&
    Array.isArray(redactPaths) &&
    redactPaths.every((path) => typeof path === 'string') &&
    typeof fetchValues['timeoutMs'] === 'number' &&
    Number.isInteger(fetchValues['timeoutMs'])
  );
}

/** Check a github patch: a `github` object with a string user, string repos, and an optional string token. */
function isGithubPatch(value: unknown): value is GithubConfigPatch {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }

  const github = (value as Record<string, unknown>)['github'];

  if (typeof github !== 'object' || github === null || Array.isArray(github)) {
    return false;
  }

  const section = github as Record<string, unknown>;
  const token = section['token'];

  return (
    typeof section['user'] === 'string' &&
    Array.isArray(section['repos']) &&
    section['repos'].every((repo) => typeof repo === 'string') &&
    (token === undefined || typeof token === 'string')
  );
}

/** True when the value is one of the log levels the UI offers. */
function isLogLevel(value: unknown): value is GeneralLogLevel {
  return typeof value === 'string' && (GENERAL_LOG_LEVELS as readonly string[]).includes(value);
}

/** Check one string field of a patch section. */
function isStringSection(value: unknown, section: string, field: string): boolean {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const sectionValue = (value as Record<string, unknown>)[section];

  return typeof sectionValue === 'object' && sectionValue !== null
    ? typeof (sectionValue as Record<string, unknown>)[field] === 'string'
    : false;
}
