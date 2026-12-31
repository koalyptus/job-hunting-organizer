import { isAbsolute, resolve } from 'node:path';
import type { CallToolResult, McpServer } from '@modelcontextprotocol/server';
import type { FileStore } from '../../storage/types.js';
import { KbSourcesInput } from '../schemas.js';
import { handleToolError } from '../error-handler.js';
import { loadCampaignConfig } from '../../lib/config/config.js';
import { resolveCampaignRoot } from '../../lib/paths.js';
import { pathExists } from '../../lib/fs.js';
import { mcpLogger } from '../logger.js';

/**
 * Render a successful tool result as pretty-printed JSON text.
 * @param payload - The JSON-serializable result.
 * @returns An MCP content result with a single text block.
 */
function jsonResult(payload: unknown): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
  };
}

/**
 * Register the `kb_sources` tool on the MCP server.
 * Report the sources recorded for a campaign's knowledge base and which of
 * them still exist.
 *
 * This tool is registered on stdio only: it returns the recorded source paths,
 * which are local operator paths and must not be exposed over the HTTP bridge.
 *
 * @param server - The MCP server instance.
 */
export function registerKbSources(server: McpServer, _store: FileStore): void {
  server.registerTool(
    'kb_sources',
    {
      description:
        'List the knowledge-base sources recorded for the campaign and which still exist; local/stdio only, because it returns local source paths',
      inputSchema: KbSourcesInput,
    },
    async (args) => {
      try {
        mcpLogger.debug({ campaign: args.campaign }, 'tool.kb_sources.start');
        const campaignRoot = resolveCampaignRoot(args.campaign);
        const config = loadCampaignConfig(args.campaign);
        const sources = config.knowledgeBase?.sources ?? [];
        const present: string[] = [];
        const missing: string[] = [];

        for (const source of sources) {
          const absolute = isAbsolute(source) ? source : resolve(campaignRoot, source);
          if (await pathExists(absolute)) {
            present.push(source);
          } else {
            missing.push(source);
          }
        }

        mcpLogger.debug(
          { sources: sources.length, present: present.length, missing: missing.length },
          'tool.kb_sources.done',
        );

        return jsonResult({ ok: true, sources, present, missing });
      } catch (err) {
        return handleToolError(err);
      }
    },
  );
}
