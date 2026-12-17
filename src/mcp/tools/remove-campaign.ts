import type { McpServer } from '@modelcontextprotocol/server';
import type { FileStore } from '../../storage/types.js';
import { RemoveCampaignInput } from '../schemas.js';
import { handleToolError } from '../error-handler.js';
import { removeCampaign } from '../../workflow/campaign/remove-campaign.js';
import { mcpLogger } from '../logger.js';

/**
 * Register the `remove_campaign` tool on the MCP server.
 * Permanently removes a campaign folder and clears the config cache.
 *
 * @param server - The MCP server instance.
 */
export function registerRemoveCampaign(server: McpServer, _store: FileStore): void {
  server.registerTool(
    'remove_campaign',
    {
      description:
        'Permanently remove a campaign folder — destructive, cannot be undone; requires confirm: true',
      inputSchema: RemoveCampaignInput,
    },
    async (args) => {
      try {
        // Deletion is permanent, so the prompt is skipped only on an explicit
        // confirmation. The old default (`args.confirm ?? true`) let any MCP
        // caller delete without the user ever being asked.
        if (args.confirm !== true) {
          return {
            content: [
              {
                type: 'text',
                text: 'remove_campaign requires explicit confirmation: pass confirm: true after the user agrees to permanent deletion.',
              },
            ],
            isError: true,
          };
        }

        mcpLogger.debug({ campaign: args.campaign }, 'tool.remove_campaign.start');
        await removeCampaign(args.campaign, {
          skipConfirm: true,
          preventLastCampaign: args.preventLastCampaign === true,
        });
        mcpLogger.debug({ campaign: args.campaign }, 'tool.remove_campaign.done');
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ campaign: args.campaign, removed: true }, null, 2),
            },
          ],
        };
      } catch (err) {
        return handleToolError(err);
      }
    },
  );
}
