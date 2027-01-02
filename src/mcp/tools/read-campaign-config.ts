import type { McpServer } from '@modelcontextprotocol/server';
import type { McpTransport } from '../tools.js';
import type { FileStore } from '../../storage/types.js';
import { assertCampaignUsable } from '../campaign-guard.js';
import { redactAbsolutePaths } from '../redact-paths.js';
import { ReadCampaignConfigInput } from '../schemas.js';
import { handleToolError } from '../error-handler.js';
import { loadCampaignConfig } from '../../lib/config/config.js';
import { mcpLogger } from '../logger.js';

/**
 * Register the `read_campaign_config` tool on the MCP server.
 * Read campaign configuration (redacted).
 *
 * Over HTTP, absolute local paths are replaced with `[REDACTED]` in addition
 * to secrets; stdio keeps the configured paths.
 *
 * @param server - The MCP server instance.
 * @param transport - Transport building the server; defaults to `stdio`.
 */
export function registerReadCampaignConfig(
  server: McpServer,
  _store: FileStore,
  transport: McpTransport = 'stdio',
): void {
  server.registerTool(
    'read_campaign_config',
    {
      description:
        'Read campaign configuration (redacted; over HTTP absolute paths are replaced with [REDACTED])',
      inputSchema: ReadCampaignConfigInput,
    },
    async (args) => {
      try {
        mcpLogger.debug({ campaign: args.campaign }, 'tool.read_campaign_config.start');
        assertCampaignUsable(args.campaign);
        const config = loadCampaignConfig(args.campaign);
        // Redact secrets
        const redacted = JSON.parse(JSON.stringify(config));
        if (redacted.apiKey) {
          redacted.apiKey = '[REDACTED]';
        }
        if (redacted.token) {
          redacted.token = '[REDACTED]';
        }
        if (redacted.clientSecret) {
          redacted.clientSecret = '[REDACTED]';
        }
        const payload = transport === 'http' ? redactAbsolutePaths(redacted) : redacted;
        mcpLogger.debug({ campaign: args.campaign }, 'tool.read_campaign_config.done');
        return {
          content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
        };
      } catch (err) {
        return handleToolError(err);
      }
    },
  );
}
