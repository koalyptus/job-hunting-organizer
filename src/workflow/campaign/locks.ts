import { acquireLock } from '../../lib/locks.js';
import type { AcquireLockOptions } from '../../core/types.js';
import { ensureRoot, resolveCampaignsRoot, resolveDataRoot } from '../../lib/paths.js';

/**
 * Take the shared campaigns-parent lock.
 *
 * Every lifecycle operation that can create, rename or remove a campaign
 * holds this lock, so those operations cannot interleave with each other.
 *
 * @param fn - The work to run under the lock.
 * @returns The value returned by `fn`.
 */
export async function withCampaignsRootLock<T>(fn: () => Promise<T>): Promise<T> {
  const campaignsRoot = resolveCampaignsRoot(resolveDataRoot());
  await ensureRoot(campaignsRoot);
  return acquireLock(campaignsRoot, fn);
}

/**
 * Take the shared campaigns-parent lock and the campaign lock, in that order.
 *
 * The parent lock is acquired first everywhere so the nesting order is
 * consistent and cannot deadlock. Use this for operations on an existing
 * campaign; {@link withCampaignsRootLock} for creating one.
 *
 * @param campaignRoot - Absolute path of the campaign folder.
 * @param fn - The work to run under both locks.
 * @param options - Retry/backoff overrides for the campaign lock.
 * @returns The value returned by `fn`.
 */
export async function withCampaignLifecycleLock<T>(
  campaignRoot: string,
  fn: () => Promise<T>,
  options?: AcquireLockOptions,
): Promise<T> {
  return withCampaignsRootLock(() => acquireLock(campaignRoot, fn, options));
}
