/**
 * Extension-side settings, persisted in `browser.storage.local`.
 *
 * The bridge URL defaults to the port `jho mcp --http` binds
 * (`DEFAULT_HTTP_PORT` = 7331, see `docs/mcp-http-transport.md`). It is
 * overridable in the popup because the transport is dev-only and the port may
 * be changed with `--port`.
 */

/** Host the local jho MCP bridge listens on. */
export const DEFAULT_BRIDGE_HOST = 'http://127.0.0.1:7331';

/**
 * URL path the bridge serves MCP on.
 *
 * A convention, not a server requirement: `src/mcp/http-server.ts` forwards the
 * request path to the MCP transport, which ignores it, so the transport answers
 * on any path (verified with both `/` and `/mcp`). Kept as `/mcp` to match the
 * extension's `host_permissions` and the README.
 */
export const BRIDGE_PATH = '/mcp';

/** Default Streamable HTTP endpoint of the local jho MCP bridge. */
export const DEFAULT_BRIDGE_URL = `${DEFAULT_BRIDGE_HOST}${BRIDGE_PATH}`;

/** Campaign used when the user has not picked one. */
export const DEFAULT_CAMPAIGN = 'default';

const BRIDGE_URL_KEY = 'bridgeUrl';
const CAMPAIGN_KEY = 'campaign';

/** Error shown when a bridge address is not a local, credential-free `http://` URL. */
export const BRIDGE_URL_ERROR =
  'Use a local bridge address like http://127.0.0.1:7331/mcp, without any user or password.';

/** Hostnames the extension may reach — loopback only, matching `host_permissions`. */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost']);

/**
 * Check whether a value is a usable bridge address.
 *
 * The bridge is local-only: `host_permissions` covers loopback ports on
 * `localhost` and `127.0.0.1` and nothing else, so any other origin can never
 * be reached and would only produce a confusing failure at call time.
 *
 * @param url - Candidate address.
 * @returns True when it is a non-empty, credential-free `http://` URL on a loopback host.
 */
export function isValidBridgeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed === '') return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  // `fetch` rejects URLs with userinfo, so an address with credentials could
  // never connect and would only look like a stopped bridge.
  if (parsed.username !== '' || parsed.password !== '') return false;

  return parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname);
}

/**
 * Read the configured bridge URL, falling back to {@link DEFAULT_BRIDGE_URL}.
 *
 * @returns The Streamable HTTP endpoint to call.
 */
export async function getBridgeUrl(): Promise<string> {
  const stored = await browser.storage.local.get(BRIDGE_URL_KEY);
  const value = stored[BRIDGE_URL_KEY];

  return typeof value === 'string' && value !== '' ? value : DEFAULT_BRIDGE_URL;
}

/**
 * Persist the bridge URL.
 *
 * @param url - Streamable HTTP endpoint to call.
 */
export async function setBridgeUrl(url: string): Promise<void> {
  await browser.storage.local.set({ [BRIDGE_URL_KEY]: url });
}

/**
 * Read the active campaign, falling back to {@link DEFAULT_CAMPAIGN}.
 *
 * @returns The campaign name.
 */
export async function getCampaign(): Promise<string> {
  const stored = await browser.storage.local.get(CAMPAIGN_KEY);
  const value = stored[CAMPAIGN_KEY];

  return typeof value === 'string' && value !== '' ? value : DEFAULT_CAMPAIGN;
}

/**
 * Persist the active campaign.
 *
 * @param campaign - Campaign name.
 */
export async function setCampaign(campaign: string): Promise<void> {
  await browser.storage.local.set({ [CAMPAIGN_KEY]: campaign });
}
