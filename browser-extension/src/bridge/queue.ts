import type { BridgeRequest, BridgeResponse } from './messages';

/**
 * Queue campaign-mutating messages so they run in arrival order.
 *
 * The background worker handles messages concurrently; campaign changes must
 * not interleave, or a rename can repoint the stored active campaign at a name
 * the user already moved on from.
 *
 * @param run - Handles one queued message.
 * @returns A function that enqueues a message and resolves with its response.
 */
export function createCampaignMutationQueue(
  run: (request: BridgeRequest) => Promise<BridgeResponse>,
): (request: BridgeRequest) => Promise<BridgeResponse> {
  let queue: Promise<void> = Promise.resolve();

  return (request) => {
    const result = queue.then(() => run(request));
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
}
