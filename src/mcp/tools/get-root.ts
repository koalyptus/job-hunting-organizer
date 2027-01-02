import type { McpServer } from '@modelcontextprotocol/server';
import type { FileStore } from '../../storage/types.js';
import { GetRootInput } from '../schemas.js';
import { handleToolError } from '../error-handler.js';
import { resolveCampaignRoot } from '../../lib/paths.js';
import { mcpLogger } from '../logger.js';

/**
 * Register the `get_root` tool on the MCP server.
 * Resolve the campaign root directory path.
 *
 * Stdio only: the response contains the absolute campaign root, so the tool is
 * not registered over HTTP (the transport boundary must not expose local paths).
 *
 * @param server - The MCP server instance.
 */
export function registerGetRoot(server: McpServer, _store: FileStore): void {
  server.registerTool(
    'get_root',
    { description: 'Resolve the campaign root directory path', inputSchema: GetRootInput },
    async (args) => {
      try {
        mcpLogger.debug({ campaign: args.campaign }, 'tool.get_root.start');
        const root = resolveCampaignRoot(args.campaign);
        mcpLogger.debug({ root }, 'tool.get_root.done');
        return {
          content: [{ type: 'text', text: JSON.stringify({ root }, null, 2) }],
        };
      } catch (err) {
        return handleToolError(err);
      }
    },
  );
}
