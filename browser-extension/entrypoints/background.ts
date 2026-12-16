import { McpBridgeClient } from '@/src/mcp/client';
import { isBridgeRequest } from '@/src/bridge/messages';
import type { BridgeRequest, BridgeResponse } from '@/src/bridge/messages';
import {
  BRIDGE_URL_ERROR,
  getBridgeUrl,
  getCampaign,
  isValidBridgeUrl,
  setBridgeUrl,
  setCampaign,
} from '@/src/bridge/settings';
import {
  extractCampaignConfigValues,
  extractCampaignPathsValues,
} from '@/src/lib/settings/sources';
import { extractGithubConfigValues } from '@/src/lib/settings/github';
import { toLlmEntries, type LlmTestResult } from '@/src/lib/settings/llm';
import type { CampaignSummary } from '@/src/mcp/types';
import { createCampaignMutationQueue } from '@/src/bridge/queue';

/**
 * Background service worker: owns the MCP bridge session and answers the popup
 * and content scripts.
 *
 * The extension never touches the campaign filesystem — every read and write
 * goes to `jho mcp --http` as an MCP tool call, so the CLI/MCP writers (locks,
 * toolhash, atomic writes) stay the single source of truth. See spike #104 and
 * the #113 location decision.
 */

/** One live MCP client per bridge URL; rebuilt when the configured URL changes. */
let client: McpBridgeClient | undefined;
let clientUrl: string | undefined;

/** Serializes campaign-mutating messages so they apply in arrival order. */
const enqueueCampaignMutation = createCampaignMutationQueue((request) => handleMessage(request));

/**
 * Return a connected client for the configured bridge URL, connecting on first
 * use and reconnecting if the URL changed.
 *
 * @returns A ready-to-use MCP client.
 */
async function getClient(): Promise<McpBridgeClient> {
  const url = await getBridgeUrl();

  if (client === undefined || clientUrl !== url) {
    const next = new McpBridgeClient({ url });
    // Only cache the client once the handshake succeeds, so a failed
    // initialize() is retried on the next message instead of reusing a
    // half-open session.
    await next.initialize();
    client = next;
    clientUrl = url;
  }

  return client;
}

/**
 * Call a tool and flatten its text content into a single string.
 *
 * @param mcp - Connected client.
 * @param name - Tool name.
 * @param args - Tool arguments.
 * @returns The concatenated text content.
 */
async function callToolText(
  mcp: McpBridgeClient,
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  const result = await mcp.callTool(name, args);
  if (result.isError) {
    throw new Error(result.text.join('\n') || `${name} failed`);
  }

  return result.text.join('\n');
}

/**
 * Parse the JSON payload a jho tool returns inside its text content block.
 *
 * @param text - Concatenated text content.
 * @returns The decoded payload, or `undefined` when there is none.
 */
function parsePayload(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** True for messages that change campaign state (the active campaign or the list). */
function isCampaignMutation(request: BridgeRequest): boolean {
  return (
    request.type === 'bridge/setCampaign' ||
    request.type === 'bridge/createCampaign' ||
    request.type === 'bridge/renameCampaign' ||
    request.type === 'bridge/removeCampaign'
  );
}

/**
 * Handle one message from the popup or a content script.
 *
 * @param request - The incoming message.
 * @returns The response to send back.
 */
async function handleMessage(request: BridgeRequest): Promise<BridgeResponse> {
  switch (request.type) {
    case 'bridge/status': {
      try {
        const mcp = await getClient();
        await mcp.listTools();

        return {
          type: 'bridge/status',
          ok: true,
          url: await getBridgeUrl(),
          campaign: await getCampaign(),
        };
      } catch (err) {
        return {
          type: 'bridge/status',
          ok: false,
          url: await getBridgeUrl(),
          campaign: await getCampaign(),
          error: errorMessage(err),
        };
      }
    }

    case 'bridge/campaigns': {
      try {
        const text = await callToolText(await getClient(), 'list_campaigns', {});

        return {
          type: 'bridge/campaigns',
          ok: true,
          campaigns: asArray(parsePayload(text), 'campaigns'),
        };
      } catch (err) {
        return { type: 'bridge/campaigns', ok: false, error: errorMessage(err) };
      }
    }

    case 'bridge/applications': {
      try {
        const text = await callToolText(await getClient(), 'list_applications', {
          campaign: request.campaign,
        });

        return {
          type: 'bridge/applications',
          ok: true,
          entries: asArray(parsePayload(text)),
        };
      } catch (err) {
        return { type: 'bridge/applications', ok: false, error: errorMessage(err) };
      }
    }

    case 'bridge/track': {
      try {
        const text = await callToolText(await getClient(), 'track_application', {
          campaign: request.campaign,
          url: request.url,
        });

        return { type: 'bridge/track', ok: true, slug: extractSlug(text) };
      } catch (err) {
        return { type: 'bridge/track', ok: false, error: errorMessage(err) };
      }
    }

    case 'bridge/setBridgeUrl': {
      if (!isValidBridgeUrl(request.url)) {
        return { type: 'bridge/error', ok: false, error: BRIDGE_URL_ERROR };
      }

      try {
        await setBridgeUrl(request.url);
        client = undefined;
        clientUrl = undefined;

        return { type: 'bridge/setting', ok: true };
      } catch (err) {
        return { type: 'bridge/error', ok: false, error: errorMessage(err) };
      }
    }

    case 'bridge/setCampaign': {
      try {
        await setCampaign(request.campaign);

        return { type: 'bridge/setting', ok: true };
      } catch (err) {
        return { type: 'bridge/error', ok: false, error: errorMessage(err) };
      }
    }

    case 'bridge/createCampaign': {
      try {
        const mcp = await getClient();
        const text = await callToolText(mcp, 'create_campaign', { campaign: request.campaign });
        const payload = parsePayload(text) as { campaign?: unknown } | undefined;
        const campaign =
          typeof payload?.campaign === 'string' ? payload.campaign : request.campaign;

        const response: Extract<BridgeResponse, { type: 'bridge/createCampaign'; ok: true }> = {
          type: 'bridge/createCampaign',
          ok: true,
          campaign,
        };

        // Best-effort: the campaign already exists on success, so a failed
        // list refresh must not report the creation as failed.
        const campaigns = await refreshCampaigns(mcp);
        if (campaigns !== undefined) {
          response.campaigns = campaigns;
        }

        return response;
      } catch (err) {
        return { type: 'bridge/createCampaign', ok: false, error: errorMessage(err) };
      }
    }

    case 'bridge/renameCampaign': {
      try {
        // The extension's stored active campaign is authoritative: the MCP
        // self-rename guard inspects the server process cwd, which says
        // nothing about which campaign this extension is showing. A stale
        // `from` is refused instead of renaming a campaign the UI is not
        // displaying.
        const active = await getCampaign();

        if (request.from !== active) {
          return {
            type: 'bridge/renameCampaign',
            ok: false,
            error: `the extension's active campaign is "${active}", not "${request.from}"`,
          };
        }

        const mcp = await getClient();
        await callToolText(mcp, 'rename_campaign', { from: active, to: request.to });

        try {
          await setCampaign(request.to);
        } catch (err) {
          return {
            type: 'bridge/renameCampaign',
            ok: false,
            error: `renamed to "${request.to}" but the extension's active campaign could not be updated: ${errorMessage(err)}`,
          };
        }

        const response: Extract<BridgeResponse, { type: 'bridge/renameCampaign'; ok: true }> = {
          type: 'bridge/renameCampaign',
          ok: true,
          from: active,
          to: request.to,
        };

        // Best-effort: the rename and the stored campaign already succeeded,
        // so a failed list refresh must not report the rename as failed.
        const campaigns = await refreshCampaigns(mcp);
        if (campaigns !== undefined) {
          response.campaigns = campaigns;
        }

        return response;
      } catch (err) {
        return { type: 'bridge/renameCampaign', ok: false, error: errorMessage(err) };
      }
    }

    case 'bridge/removeCampaign': {
      try {
        // The extension's stored active campaign is authoritative. Deleting
        // it would leave the extension pointing at a campaign that no longer
        // exists, so the request is refused before the backend is touched.
        const active = await getCampaign();

        if (request.campaign === active) {
          return {
            type: 'bridge/removeCampaign',
            ok: false,
            error: `refusing to remove the active campaign "${active}"; switch to another campaign first`,
          };
        }

        const mcp = await getClient();

        // Read the list before deleting so the last campaign cannot be removed
        // and leave the extension without any campaign. This also covers a
        // stale active campaign: deleting the only remaining one would leave
        // no campaign to switch to. The read is strict: a malformed list is
        // refused rather than treated as "not last", because the guard cannot
        // run on a payload it cannot trust.
        const campaigns = await readCampaignListStrict(mcp);
        if (campaigns === undefined) {
          return {
            type: 'bridge/removeCampaign',
            ok: false,
            error: 'Failed to list campaigns, so the last campaign cannot be verified.',
          };
        }

        if (campaigns.length === 0) {
          return {
            type: 'bridge/removeCampaign',
            ok: false,
            error:
              'refusing to remove: the campaign list is empty, so the target cannot be verified',
          };
        }

        const only = campaigns.length === 1 ? campaigns[0] : undefined;
        if (only !== undefined && only.name === request.campaign) {
          return {
            type: 'bridge/removeCampaign',
            ok: false,
            error: `refusing to remove the last campaign "${request.campaign}"; there is no other campaign to switch to`,
          };
        }

        // The UI already asked the user explicitly. Passing confirm: true is
        // required: the MCP tool refuses to skip its prompt otherwise, so the
        // bridge can never delete on a default.
        await callToolText(mcp, 'remove_campaign', {
          campaign: request.campaign,
          confirm: true,
        });

        const response: Extract<BridgeResponse, { type: 'bridge/removeCampaign'; ok: true }> = {
          type: 'bridge/removeCampaign',
          ok: true,
          campaign: request.campaign,
        };

        // Best-effort: the removal already landed, so a failed list refresh
        // must not report it as failed.
        const refreshed = await readCampaignListStrict(mcp);
        if (refreshed !== undefined) {
          response.campaigns = refreshed;
        }

        return response;
      } catch (err) {
        return { type: 'bridge/removeCampaign', ok: false, error: errorMessage(err) };
      }
    }

    case 'bridge/campaignConfig': {
      try {
        const text = await callToolText(await getClient(), 'read_campaign_config', {
          campaign: await getCampaign(),
        });
        const config = parsePayload(text);

        if (typeof config !== 'object' || config === null) {
          return {
            type: 'bridge/campaignConfig',
            ok: false,
            error: 'Failed to read campaign config.',
          };
        }

        return {
          type: 'bridge/campaignConfig',
          ok: true,
          ...extractCampaignConfigValues(config),
          ...extractCampaignPathsValues(config),
        };
      } catch (err) {
        return { type: 'bridge/campaignConfig', ok: false, error: errorMessage(err) };
      }
    }

    case 'bridge/setCampaignConfig': {
      try {
        await callToolText(await getClient(), 'update_campaign_config', {
          campaign: await getCampaign(),
          patch: request.patch,
        });

        return { type: 'bridge/setting', ok: true };
      } catch (err) {
        return { type: 'bridge/error', ok: false, error: errorMessage(err) };
      }
    }

    case 'bridge/globalLlmConfig': {
      try {
        const text = await callToolText(await getClient(), 'read_config', {});
        const config = parsePayload(text);

        if (
          typeof config !== 'object' ||
          config === null ||
          !Array.isArray((config as { llm?: unknown }).llm)
        ) {
          return {
            type: 'bridge/globalLlmConfig',
            ok: false,
            error: 'Failed to read LLM settings.',
          };
        }

        return { type: 'bridge/globalLlmConfig', ok: true, llm: toLlmEntries(config) };
      } catch (err) {
        return { type: 'bridge/globalLlmConfig', ok: false, error: errorMessage(err) };
      }
    }

    case 'bridge/setGlobalLlm': {
      try {
        await callToolText(await getClient(), 'update_config', {
          patch: { llm: request.llm },
        });

        return { type: 'bridge/setting', ok: true };
      } catch (err) {
        return { type: 'bridge/error', ok: false, error: errorMessage(err) };
      }
    }

    case 'bridge/globalGithubConfig': {
      try {
        const text = await callToolText(await getClient(), 'read_config', {});
        const config = parsePayload(text);

        if (typeof config !== 'object' || config === null) {
          return {
            type: 'bridge/globalGithubConfig',
            ok: false,
            error: 'Failed to read GitHub settings.',
          };
        }

        return {
          type: 'bridge/globalGithubConfig',
          ok: true,
          ...extractGithubConfigValues(config),
        };
      } catch (err) {
        return { type: 'bridge/globalGithubConfig', ok: false, error: errorMessage(err) };
      }
    }

    case 'bridge/setGlobalGithub': {
      try {
        await callToolText(await getClient(), 'update_config', {
          patch: request.patch,
        });

        return { type: 'bridge/setting', ok: true };
      } catch (err) {
        return { type: 'bridge/error', ok: false, error: errorMessage(err) };
      }
    }

    case 'bridge/testLlm': {
      try {
        const args: Record<string, unknown> = {};
        if (request.index !== undefined) args.index = request.index;
        if (request.baseUrl !== undefined) args.baseUrl = request.baseUrl;
        if (request.model !== undefined) args.model = request.model;
        if (request.timeoutMs !== undefined) args.timeoutMs = request.timeoutMs;
        if (request.apiKey !== undefined) args.apiKey = request.apiKey;

        const text = await callToolText(await getClient(), 'test_llm', args);
        const result = parsePayload(text);

        if (
          typeof result !== 'object' ||
          result === null ||
          typeof (result as { ok?: unknown }).ok !== 'boolean'
        ) {
          return { type: 'bridge/testLlm', ok: false, error: 'Failed to test the LLM connection.' };
        }

        return { type: 'bridge/testLlm', ok: true, result: result as LlmTestResult };
      } catch (err) {
        return { type: 'bridge/testLlm', ok: false, error: errorMessage(err) };
      }
    }
  }
}

/**
 * Read the campaign list after a rename, best-effort.
 *
 * @param mcp - Connected client.
 * @returns The refreshed list, or `undefined` when the read failed.
 */
async function refreshCampaigns(mcp: McpBridgeClient): Promise<CampaignSummary[] | undefined> {
  try {
    const text = await callToolText(mcp, 'list_campaigns', {});
    // `list_campaigns` is the server-typed row shape; the bridge keeps the
    // same loose handling as `bridge/campaigns` and narrows here for the
    // typed success response.
    return asArray(parsePayload(text), 'campaigns') as CampaignSummary[];
  } catch {
    return undefined;
  }
}

/**
 * Read the campaign list for the removal pre-check, refusing malformed
 * payloads.
 *
 * `list_campaigns` normally returns `{ campaigns: [...] }` (or a bare array),
 * but a broken bridge could answer with non-JSON, a wrapper without the array,
 * rows without names, duplicate names, or empty names. Treating any of those
 * as a usable list would let the removal guard undercount and delete the only
 * campaign, so this reader returns `undefined` unless the payload is a bare
 * array or a `{ campaigns: [...] }` object whose rows all carry a non-empty,
 * distinct string `name`.
 *
 * @param mcp - Connected client.
 * @returns The rows, or `undefined` when the list cannot be trusted.
 */
async function readCampaignListStrict(
  mcp: McpBridgeClient,
): Promise<CampaignSummary[] | undefined> {
  try {
    const text = await callToolText(mcp, 'list_campaigns', {});
    const payload = parsePayload(text);
    const rows: unknown = Array.isArray(payload)
      ? payload
      : typeof payload === 'object' && payload !== null
        ? (payload as { campaigns?: unknown }).campaigns
        : undefined;

    if (!Array.isArray(rows)) {
      return undefined;
    }

    return isUniqueNamedCampaignList(rows) ? (rows as CampaignSummary[]) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Check that every row has a non-empty, distinct campaign name.
 *
 * The last-campaign guard reads `rows.length` as the number of campaigns, so
 * duplicates or empty names would make it undercount and allow deleting the
 * sole campaign. Rejecting such a list fails closed instead.
 */
function isUniqueNamedCampaignList(rows: unknown[]): rows is CampaignSummary[] {
  const names = new Set<string>();

  return rows.every((row) => {
    if (!isCampaignRow(row)) return false;

    const name = (row as { name: string }).name;
    if (name.trim().length === 0) return false;
    if (names.has(name)) return false;

    names.add(name);
    return true;
  });
}

/** True when a campaign row carries the string name the guard compares. */
function isCampaignRow(row: unknown): row is { name: string } {
  return (
    typeof row === 'object' && row !== null && typeof (row as { name?: unknown }).name === 'string'
  );
}

/**
 * Coerce a decoded tool payload into an array of rows.
 *
 * `list_applications` returns `{ entries: [...] }` and `list_campaigns` returns
 * `{ campaigns: [...] }` — both wrap the array in a named field. A bare array is
 * accepted too, so a bridge that changes shape degrades instead of throwing.
 *
 * @param payload - Decoded JSON payload.
 * @returns The row array (empty when the payload has none).
 */
function asArray(payload: unknown, field = 'entries'): unknown[] {
  if (Array.isArray(payload)) {
    return payload;
  }

  const value = (payload as Record<string, unknown> | undefined)?.[field];

  return Array.isArray(value) ? value : [];
}

/** Pull the application slug out of a `track_application` payload. */
function extractSlug(text: string): string {
  const payload = parsePayload(text) as { slug?: unknown } | undefined;

  return typeof payload?.slug === 'string' ? payload.slug : '';
}

/** Render an unknown thrown value as a message. */
function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((message: unknown) => {
    if (!isBridgeRequest(message)) {
      return Promise.resolve<BridgeResponse>({
        type: 'bridge/error',
        ok: false,
        error: 'invalid bridge message',
      });
    }

    return isCampaignMutation(message) ? enqueueCampaignMutation(message) : handleMessage(message);
  });
});
