import type { CampaignConfigValues, CampaignSourcesPatch } from '@/src/lib/settings/sources';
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
  | { type: 'bridge/setCampaignConfig'; patch: CampaignSourcesPatch }
  | { type: 'bridge/globalLlmConfig' }
  | { type: 'bridge/setGlobalLlm'; llm: LlmListPatchEntry[] }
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
  | { type: 'bridge/globalLlmConfig'; ok: true; llm: LlmEntryConfig[] }
  | { type: 'bridge/globalLlmConfig'; ok: false; error: string }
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
      return isCampaignSourcesPatch(candidate.patch);

    case 'bridge/globalLlmConfig':
      return true;

    case 'bridge/testLlm':
      return true;

    case 'bridge/setGlobalLlm':
      return Array.isArray(candidate.llm);

    default:
      return false;
  }
}

/** Check the section form of a campaign config patch. */
function isCampaignSourcesPatch(value: unknown): value is CampaignSourcesPatch {
  return isStringSection(value, 'cv', 'path') && isStringSection(value, 'linkedin', 'url');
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
