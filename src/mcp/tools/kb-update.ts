import type { McpServer } from '@modelcontextprotocol/server';
import type { McpTransport } from '../tools.js';
import type { FileStore } from '../../storage/types.js';
import { assertCampaignUsable } from '../campaign-guard.js';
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
 * On the HTTP transport, `ingestedSources` and `skippedSources` are empty and
 * `ingestedSourceCount`/`skippedSourceCount` carry the counts: absolute source
 * paths are local and must not cross the transport boundary. Stdio keeps the
 * full arrays.
 *
 * @param server - The MCP server instance.
 * @param transport - Transport building the server; defaults to `stdio`.
 */
export function registerKbUpdate(
  server: McpServer,
  _store: FileStore,
  transport: McpTransport = 'stdio',
): void {
  server.registerTool(
    'kb_update',
    {
      description:
        'Re-sync the knowledge base from sources recorded at init; reports skipped sources (missing or with no supported doc), removals, and whether the KB was left untouched; over HTTP source paths are redacted and counts are returned instead; `count`/`paths` are deprecated aliases of `present`',
      inputSchema: KbUpdateInput,
    },
    async (args) => {
      try {
        mcpLogger.debug({ campaign: args.campaign }, 'tool.kb_update.start');
        assertCampaignUsable(args.campaign);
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
        const payload: Record<string, unknown> = {
          ok: true,
          present: result.paths,
          copied: result.copied,
          removed: result.removed,
          ingestedSourceCount: result.ingestedSources.length,
          skippedSourceCount: result.skippedSources.length,
          // Deprecated aliases of `present` for clients of the pre-#211
          // `{ count, paths }` shape; new clients should use `present`.
          count: result.paths.length,
          paths: result.paths,
        };
        if (transport === 'http') {
          // Absolute source paths stay server-side; the HTTP client gets counts.
          payload.ingestedSources = [];
          payload.skippedSources = [];
        } else {
          payload.ingestedSources = result.ingestedSources;
          payload.skippedSources = result.skippedSources;
        }
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(payload, null, 2),
            },
          ],
        };
      } catch (err) {
        if (transport === 'http') {
          // Absolute paths in the error message must not cross the boundary or be
          // written to a log that read_logs exposes; log a code and return generic.
          mcpLogger.error(
            { campaign: args.campaign, error: 'KB_UPDATE_FAILED' },
            'tool.kb_update.http_error',
          );
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    ok: false,
                    error: {
                      code: 'KB_UPDATE_FAILED',
                      message: 'kb_update failed; see the MCP logs for details',
                    },
                  },
                  null,
                  2,
                ),
              },
            ],
            isError: true,
          };
        }
        return handleToolError(err);
      }
    },
  );
}
