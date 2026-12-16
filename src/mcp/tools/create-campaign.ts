import type { McpServer } from '@modelcontextprotocol/server';
import type { FileStore } from '../../storage/types.js';
import { CreateCampaignInput } from '../schemas.js';
import { handleToolError } from '../error-handler.js';
import { createCampaign } from '../../workflow/campaign/create-campaign.js';
import { mcpLogger } from '../logger.js';

/**
 * Register the `create_campaign` tool on the MCP server.
 * Create an empty campaign (campaign config + skeleton profile) without
 * touching global settings. Refuses when the campaign already exists.
 *
 * @param server - The MCP server instance.
 */
export function registerCreateCampaign(server: McpServer, _store: FileStore): void {
  server.registerTool(
    'create_campaign',
    {
      description:
        'Create a new, empty campaign (campaign config and skeleton profile). Refuses when the campaign already exists. Does not modify global settings.',
      inputSchema: CreateCampaignInput,
    },
    async (args) => {
      try {
        mcpLogger.debug({ campaign: args.campaign }, 'tool.create_campaign.start');
        await createCampaign(args.campaign);
        mcpLogger.debug({ campaign: args.campaign }, 'tool.create_campaign.done');
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ campaign: args.campaign, created: true }, null, 2),
            },
          ],
        };
      } catch (err) {
        return handleToolError(err);
      }
    },
  );
}
