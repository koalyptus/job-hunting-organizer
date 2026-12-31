import type { McpServer } from '@modelcontextprotocol/server';
import type { FileStore } from '../../storage/types.js';
import { KbUpdateInput } from '../schemas.js';
import { handleToolError } from '../error-handler.js';
import { syncKnowledgeBase } from '../../workflow/campaign/kb-ingest.js';
import { resolveCampaignRoot } from '../../lib/paths.js';
import { loadCampaignConfig } from '../../lib/config/config.js';
import { mcpLogger } from '../logger.js';

/**
 * Register the `kb_update` tool on the MCP server.
 * Re-sync the knowledge base from sources recorded at init.
 *
 * The result reports every recorded source that was skipped (missing, or with
 * no supported document), which managed root files were removed, and whether
 * the knowledge base had to be left untouched because no source contributed a
 * document. It also includes deprecated `count`/`paths` aliases of `present`
 * for clients of the pre-#211 `{ count, paths }` shape; new clients should use
 * `present`. Copy failures still return an error after restoring the previous
 * knowledge base.
 *
 * @param server - The MCP server instance.
 */
export function registerKbUpdate(server: McpServer, _store: FileStore): void {
  server.registerTool(
    'kb_update',
    {
      description:
        'Re-sync the knowledge base from sources recorded at init; reports skipped sources (missing or with no supported doc), removals, and whether the KB was left untouched; `count`/`paths` are deprecated aliases of `present`',
      inputSchema: KbUpdateInput,
    },
    async (args) => {
      try {
        mcpLogger.debug({ campaign: args.campaign }, 'tool.kb_update.start');
        const campaignRoot = resolveCampaignRoot(args.campaign);
        const config = loadCampaignConfig(args.campaign);
        const sources = config.knowledgeBase?.sources ?? [];
        const pinned = config.knowledgeBase?.pinned ?? [];
        const result = await syncKnowledgeBase(campaignRoot, sources, pinned);
        mcpLogger.debug(
          {
            present: result.paths.length,
            copied: result.copied.length,
            removed: result.removed.length,
            skipped: result.skippedSources.length,
          },
          'tool.kb_update.done',
        );
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  ok: true,
                  present: result.paths,
                  copied: result.copied,
                  removed: result.removed,
                  ingestedSources: result.ingestedSources,
                  skippedSources: result.skippedSources,
                  // Deprecated aliases of `present` for clients of the pre-#211
                  // `{ count, paths }` shape; new clients should use `present`.
                  count: result.paths.length,
                  paths: result.paths,
                },
                null,
                2,
              ),
            },
          ],
        };
      } catch (err) {
        return handleToolError(err);
      }
    },
  );
}
