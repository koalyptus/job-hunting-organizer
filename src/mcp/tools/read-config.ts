import type { McpServer } from '@modelcontextprotocol/server';
import type { McpTransport } from '../tools.js';
import type { FileStore } from '../../storage/types.js';
import { ReadConfigInput } from '../schemas.js';
import { handleToolError } from '../error-handler.js';
import { loadGlobalConfig } from '../../lib/config/config.js';
import { redactSecrets } from '../../lib/config/config.view.js';
import { redactAbsolutePaths } from '../redact-paths.js';
import { mcpLogger } from '../logger.js';

/**
 * Register the `read_config` tool on the MCP server.
 * Read global configuration (secrets redacted).
 *
 * Over HTTP, absolute local paths are replaced with `[REDACTED]` in addition
 * to secrets; stdio keeps the configured paths.
 *
 * @param server - The MCP server instance.
 * @param transport - Transport building the server; defaults to `stdio`.
 */
export function registerReadConfig(
  server: McpServer,
  _store: FileStore,
  transport: McpTransport = 'stdio',
): void {
  server.registerTool(
    'read_config',
    {
      description:
        'Read global configuration (secrets redacted; over HTTP absolute paths are replaced with [REDACTED])',
      inputSchema: ReadConfigInput,
    },
    async () => {
      try {
        mcpLogger.debug('tool.read_config.start');
        const config = redactSecrets(loadGlobalConfig());
        const payload = transport === 'http' ? redactAbsolutePaths(config) : config;
        mcpLogger.debug('tool.read_config.done');
        return {
          content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
        };
      } catch (err) {
        return handleToolError(err);
      }
    },
  );
}
