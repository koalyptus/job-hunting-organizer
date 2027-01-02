import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { CallToolResult, McpServer } from '@modelcontextprotocol/server';
import type { FileStore } from '../../storage/types.js';
import { assertCampaignUsable } from '../campaign-guard.js';
import { KbAddFilesInput } from '../schemas.js';
import { handleToolError } from '../error-handler.js';
import { decodeKbTransfers, KB_TRANSFER_LIMITS } from '../../workflow/campaign/kb-transfer.js';
import { ingestKnowledgeBaseFiles } from '../../workflow/campaign/kb-ingest.js';
import { resolveCampaignRoot, resolveKnowledgeBaseDir } from '../../lib/paths.js';
import { loadCampaignConfig, updateCampaignConfig } from '../../lib/config/config.js';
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
 * Render a batch-level violation as an MCP error with the contract's
 * `{ ok: false, error: { code, message } }` shape.
 * @param code - Stable machine code (`INVALID_REQUEST` or `TOO_MANY_FILES`).
 * @param message - Human-readable explanation.
 * @returns An MCP error result.
 */
function batchError(code: 'INVALID_REQUEST' | 'TOO_MANY_FILES', message: string): CallToolResult {
  return {
    content: [
      { type: 'text', text: JSON.stringify({ ok: false, error: { code, message } }, null, 2) },
    ],
    isError: true,
  };
}

/**
 * List every regular file under a directory as KB-relative POSIX paths.
 * Symlinks are skipped; the ingest guards reject symlink destinations.
 * @param dir - Absolute directory to walk.
 * @param prefix - Relative prefix for recursion.
 * @returns Relative paths using forward slashes.
 */
async function listKbRelativeFiles(dir: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      files.push(...(await listKbRelativeFiles(join(dir, entry.name), rel)));
    } else if (entry.isFile()) {
      files.push(rel);
    }
  }
  return files;
}

/**
 * Register the `kb_add_files` tool on the MCP server.
 * Add knowledge-base files from base64 contents (the browser-extension /
 * bridge transfer shape), never from filesystem paths.
 *
 * The batch is capped at {@link KB_TRANSFER_LIMITS.maxFiles} files; an empty
 * batch or an oversized batch is an MCP error (`INVALID_REQUEST` /
 * `TOO_MANY_FILES`). Every other problem is per-file: unsupported types,
 * unsafe names, reserved files, bad base64, oversized files, and write failures
 * are reported in `failures` without failing the batch. Re-adding identical
 * content is reported in `skipped`; changed content at the same relative path
 * is replaced and reported in `copied`. No sources are recorded because the
 * transfer carries no source paths.
 *
 * @param server - The MCP server instance.
 */
export function registerKbAddFiles(server: McpServer, _store: FileStore): void {
  server.registerTool(
    'kb_add_files',
    {
      description:
        'Add knowledge-base files from base64 contents (never filesystem paths); per-file failures are returned without failing the batch, and an empty or oversized batch is an MCP error',
      inputSchema: KbAddFilesInput,
    },
    async (args) => {
      try {
        mcpLogger.debug(
          { campaign: args.campaign, files: args.files.length },
          'tool.kb_add_files.start',
        );
        assertCampaignUsable(args.campaign);

        if (args.files.length === 0) {
          return batchError('INVALID_REQUEST', 'At least one file is required.');
        }
        if (args.files.length > KB_TRANSFER_LIMITS.maxFiles) {
          return batchError(
            'TOO_MANY_FILES',
            `A batch may contain at most ${KB_TRANSFER_LIMITS.maxFiles} files.`,
          );
        }

        const { accepted, failures } = decodeKbTransfers(args.files);

        const seenNames = new Map<string, string>();
        const duplicates: string[] = [];
        for (const file of accepted) {
          const key = file.name.toLowerCase();
          if (seenNames.has(key)) {
            duplicates.push(file.name);
          } else {
            seenNames.set(key, file.name);
          }
        }
        if (duplicates.length > 0) {
          return batchError(
            'INVALID_REQUEST',
            `Duplicate file names in batch (case-insensitive): ${[...new Set(duplicates)].join(
              ', ',
            )}.`,
          );
        }

        const campaignRoot = resolveCampaignRoot(args.campaign);
        const kbDir = resolveKnowledgeBaseDir(campaignRoot);

        // KB-relative paths are case-insensitive for uploads: a case variant at
        // any depth replaces the existing entry and keeps its existing name,
        // so a later kb_update cannot leave the old file as an orphan.
        let existingFiles: string[] = [];
        try {
          existingFiles = await listKbRelativeFiles(kbDir);
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
            throw err;
          }
        }
        const byLower = new Map<string, string[]>();
        for (const file of existingFiles) {
          const key = file.toLowerCase();
          byLower.set(key, [...(byLower.get(key) ?? []), file]);
        }
        for (const file of accepted) {
          const matches = byLower.get(file.name.toLowerCase()) ?? [];
          if (matches.length > 1) {
            return batchError(
              'INVALID_REQUEST',
              `Multiple knowledge-base entries match "${file.name}" case-insensitively (${matches.join(
                ', ',
              )}); resolve them before uploading.`,
            );
          }
        }
        const resolved = accepted.map((file) => {
          const target = (byLower.get(file.name.toLowerCase()) ?? [])[0];
          return target === undefined ? file : { ...file, name: target };
        });

        const result = await ingestKnowledgeBaseFiles(campaignRoot, resolved);

        mcpLogger.debug(
          {
            copied: result.copied.length,
            skipped: result.skipped.length,
            failures: failures.length + result.failures.length,
          },
          'tool.kb_add_files.done',
        );

        // Pin files this batch placed (copied or already present) so a later
        // kb_update does not treat them as orphans of the recorded sources and
        // delete them. Pinning is config-only; no source path is fabricated.
        const config = loadCampaignConfig(args.campaign);
        const existingPinned = config.knowledgeBase?.pinned ?? [];
        const pinned = Array.from(
          new Set([...existingPinned, ...result.copied, ...result.skipped]),
        );
        if (pinned.length !== existingPinned.length) {
          updateCampaignConfig(args.campaign, {
            knowledgeBase: { ...config.knowledgeBase, pinned },
          });
        }

        return jsonResult({
          ok: true,
          copied: result.copied,
          skipped: result.skipped,
          ignored: result.ignored,
          ingestedSources: [],
          failures: [...failures, ...result.failures],
        });
      } catch (err) {
        return handleToolError(err);
      }
    },
  );
}
