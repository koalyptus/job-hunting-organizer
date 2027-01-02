import { validateName } from '../core/validate.js';
import { campaignExists } from '../lib/config/config.js';

/**
 * Validate a campaign name without requiring the campaign to exist.
 *
 * @param campaign - Campaign name from tool arguments.
 * @throws Error when the name is invalid.
 */
export function assertValidCampaignName(campaign: string): void {
  const nameError = validateName(campaign);
  if (nameError !== null) {
    throw new Error(`Invalid campaign name "${campaign}": ${nameError}.`);
  }
}

/**
 * Validate a campaign name and require the campaign to exist.
 *
 * `validateName` rejects empty names, whitespace, dots, leading dashes, and
 * path separators/`..`, so the name can only name a folder directly under the
 * campaigns root. Existence is checked so a tool cannot resolve a valid-looking
 * but missing campaign (or partially write into one).
 *
 * @param campaign - Campaign name from tool arguments.
 * @throws Error when the name is invalid or the campaign does not exist.
 */
export function assertCampaignUsable(campaign: string): void {
  assertValidCampaignName(campaign);
  if (!campaignExists(campaign)) {
    throw new Error(`Campaign not found: ${campaign}.`);
  }
}
