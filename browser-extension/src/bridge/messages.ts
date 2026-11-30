/** Message sent from the popup or content script to the background worker. */
export type BridgeRequest =
  | { type: 'bridge/status' }
  | { type: 'bridge/campaigns' }
  | { type: 'bridge/applications'; campaign: string }
  | { type: 'bridge/track'; campaign: string; url: string }
  | { type: 'bridge/setBridgeUrl'; url: string }
  | { type: 'bridge/setCampaign'; campaign: string };

/** Message returned by the background worker. */
export type BridgeResponse =
  | { type: 'bridge/status'; ok: boolean; url: string; campaign: string; error?: string }
  | { type: 'bridge/campaigns'; ok: true; campaigns: unknown[] }
  | { type: 'bridge/campaigns'; ok: false; error: string }
  | { type: 'bridge/applications'; ok: true; entries: unknown[] }
  | { type: 'bridge/applications'; ok: false; error: string }
  | { type: 'bridge/track'; ok: true; slug: string }
  | { type: 'bridge/track'; ok: false; error: string }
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

    default:
      return false;
  }
}
