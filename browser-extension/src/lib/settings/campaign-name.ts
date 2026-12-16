/**
 * Campaign name validation for the Settings form.
 *
 * The rules mirror the server-side `validateName` in `src/core/validate.ts`:
 * the backend keeps final authority, so this is the client-side front end
 * that blocks obvious mistakes before they reach the bridge. The extension
 * cannot import the core validator (it would couple the UI to the CLI), so
 * the rules are duplicated here and covered by tests.
 */

/** Characters forbidden in a campaign name (filesystem separators). */
const FORBIDDEN_CAMPAIGN = ['/', '\\'];

/** Maximum allowed length for a campaign name (filesystem safety). */
const MAX_NAME_LENGTH = 64;

/**
 * Validate a campaign name the way the server will.
 *
 * @param name - Candidate name, as typed (not trimmed).
 * @returns `undefined` when valid, or a reason string explaining the failure.
 */
export function validateCampaignName(name: string): string | undefined {
  if (name === '' || name.trim() === '') {
    return 'must not be empty or whitespace-only';
  }
  if (name !== name.trim()) {
    return 'must not have leading or trailing whitespace';
  }
  if (/\s/.test(name)) {
    return 'must not contain whitespace';
  }
  if (name.startsWith('-')) {
    return 'must not start with a dash';
  }
  if (name === '.' || name === '..') {
    return 'must not be "." or ".."';
  }
  if (name.includes('.')) {
    return 'must not contain dots';
  }
  if (name.length > MAX_NAME_LENGTH) {
    return `must not exceed ${MAX_NAME_LENGTH} characters`;
  }
  for (const ch of FORBIDDEN_CAMPAIGN) {
    if (name.includes(ch)) {
      return `must not contain "${ch}"`;
    }
  }
  return undefined;
}
