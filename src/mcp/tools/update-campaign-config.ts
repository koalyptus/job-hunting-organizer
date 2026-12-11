import type { McpServer } from '@modelcontextprotocol/server';
import type { FileStore } from '../../storage/types.js';
import { UpdateCampaignConfigInput } from '../schemas.js';
import { handleToolError } from '../error-handler.js';
import { validateName } from '../../core/validate.js';
import {
  campaignExists,
  loadCampaignConfig,
  mergeCampaignConfigPatch,
  updateCampaignConfig,
} from '../../lib/config/config.js';
import { mcpLogger } from '../logger.js';

/**
 * Register the `update_campaign_config` tool on the MCP server.
 * Update campaign configuration settings (partial patch).
 *
 * @param server - The MCP server instance.
 */
export function registerUpdateCampaignConfig(server: McpServer, _store: FileStore): void {
  server.registerTool(
    'update_campaign_config',
    {
      description: 'Update campaign configuration settings',
      inputSchema: UpdateCampaignConfigInput,
    },
    async (args) => {
      try {
        mcpLogger.debug(
          { campaign: args.campaign, patchKeys: Object.keys(args.patch) },
          'tool.update_campaign_config.start',
        );
        // Validate before resolving: validateName rejects dots, path
        // separators and traversal, so the name can only name a campaign
        // folder directly under the campaigns root.
        const nameError = validateName(args.campaign);
        if (nameError !== null) {
          throw new Error(`Invalid campaign name "${args.campaign}": ${nameError}.`);
        }
        if (!campaignExists(args.campaign)) {
          throw new Error(`Campaign not found: ${args.campaign}.`);
        }
        // Read-merge-write is synchronous (no await between load and write),
        // so concurrent invocations cannot interleave it; the write below
        // invalidates the campaign cache entry, so the next call reloads.
        const current = loadCampaignConfig(args.campaign);
        const merged = mergeCampaignConfigPatch(current, args.patch);
        // updateCampaignConfig writes the merged config and invalidates this
        // campaign's cache entry, so a following read sees the new values.
        updateCampaignConfig(args.campaign, merged);
        mcpLogger.debug(
          { campaign: args.campaign, patchedFields: Object.keys(args.patch).length },
          'tool.update_campaign_config.done',
        );
        return {
          content: [{ type: 'text', text: JSON.stringify({ status: 'ok' }, null, 2) }],
        };
      } catch (err) {
        return handleToolError(err);
      }
    },
  );
}
