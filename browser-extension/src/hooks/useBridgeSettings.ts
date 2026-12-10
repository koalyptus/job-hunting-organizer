import { useCallback, useEffect, useState } from 'react';
import type { BridgeRequest, BridgeResponse } from '@/src/bridge/messages';
import { BRIDGE_URL_ERROR, isValidBridgeUrl } from '@/src/bridge/settings';

/** State exposed by {@link useBridgeSettings}. */
export interface BridgeSettingsState {
  /** Configured bridge address, empty until the bridge replies. */
  url: string;
  /** Whether the bridge answered, or null while the first reply is in flight. */
  reachable: boolean | null;
  /**
   * Persist a bridge address and refresh the bridge state.
   *
   * @param url - Candidate address; trimmed before validation.
   * @throws {Error} When the address is not a local URL or the bridge rejects it.
   */
  saveUrl: (url: string) => Promise<void>;
  /** Re-read the configured address and whether the bridge answers. */
  refresh: () => Promise<void>;
}

/**
 * Send a message to the background worker and narrow the reply.
 *
 * @param request - Message to send.
 * @returns The decoded response, or `undefined` if the worker did not reply.
 */
async function send(request: BridgeRequest): Promise<BridgeResponse | undefined> {
  const response: unknown = await browser.runtime.sendMessage(request);

  return typeof response === 'object' && response !== null
    ? (response as BridgeResponse)
    : undefined;
}

/**
 * Bridge settings state: the configured address, whether the bridge answers,
 * and the action that saves a new address.
 *
 * @returns The current settings state and the save action.
 */
export function useBridgeSettings(): BridgeSettingsState {
  const [url, setUrl] = useState('');
  const [reachable, setReachable] = useState<boolean | null>(null);

  const read = useCallback(async () => {
    let response: BridgeResponse | undefined;

    try {
      response = await send({ type: 'bridge/status' });
    } catch {
      setReachable(false);
      return;
    }

    if (response?.type === 'bridge/status') {
      setUrl(response.url);
      setReachable(response.ok);
      return;
    }

    setReachable(false);
  }, []);

  useEffect(() => {
    void read();
  }, [read]);

  const saveUrl = useCallback(
    async (next: string) => {
      const trimmed = next.trim();

      if (!isValidBridgeUrl(trimmed)) {
        throw new Error(BRIDGE_URL_ERROR);
      }

      const response = await send({ type: 'bridge/setBridgeUrl', url: trimmed });

      if (response?.type === 'bridge/error') {
        throw new Error(response.error);
      }

      if (response?.type !== 'bridge/setting') {
        throw new Error('Could not save the bridge address.');
      }

      await read();
    },
    [read],
  );

  return { url, reachable, saveUrl, refresh: read };
}
