import type { McpServer } from '@modelcontextprotocol/server';
import type { FileStore } from '../../storage/types.js';
import { KbAddInput } from '../schemas.js';
import { handleToolError } from '../error-handler.js';
import { ingestKnowledgeBaseBatch } from '../../workflow/campaign/kb-ingest.js';
import { resolveCampaignRoot } from '../../lib/paths.js';
import { loadCampaignConfig, updateCampaignConfig } from '../../lib/config/config.js';
import { mcpLogger } from '../logger.js';

/**
 * Register the `kb_add` tool on the MCP server.
 * Copy knowledge-base docs (PDF, DOCX, MD, TXT) into the campaign.
 *
 * Per-file failures (missing path, unsupported file, copy error) are returned
 * in the result without failing the batch; the batch only errors for an empty
 * path list.
 *
 * @param server - The MCP server instance.
 */
export function registerKbAdd(server: McpServer, _store: FileStore): void {
  server.registerTool(
    'kb_add',
    {
      description:
        'Copy knowledge-base docs (PDF, DOCX, MD, TXT) into the campaign; per-file failures are returned without failing the batch',
      inputSchema: KbAddInput,
    },
    async (args) => {
      try {
        mcpLogger.debug({ campaign: args.campaign, paths: args.paths }, 'tool.kb_add.start');

        if (args.paths.length === 0) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    ok: false,
                    error: {
                      code: 'INVALID_REQUEST',
                      message: 'At least one file or folder path is required.',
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

        const campaignRoot = resolveCampaignRoot(args.campaign);
        const result = await ingestKnowledgeBaseBatch(campaignRoot, args.paths);

        // Record sources that contained at least one supported document.
        const config = loadCampaignConfig(args.campaign);
        const existingSources = config.knowledgeBase?.sources ?? [];
        const mergedSources = Array.from(new Set([...existingSources, ...result.ingestedSources]));
        if (mergedSources.length !== existingSources.length) {
          updateCampaignConfig(args.campaign, {
            knowledgeBase: { ...config.knowledgeBase, sources: mergedSources },
          });
        }

        mcpLogger.debug(
          {
            copied: result.copied.length,
            skipped: result.skipped.length,
            ignored: result.ignored.length,
            failures: result.failures.length,
          },
          'tool.kb_add.done',
        );
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  ok: true,
                  copied: result.copied,
                  skipped: result.skipped,
                  ignored: result.ignored,
                  ingestedSources: result.ingestedSources,
                  failures: result.failures,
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
