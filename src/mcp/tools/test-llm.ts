import type { McpServer } from '@modelcontextprotocol/server';
import type { FileStore } from '../../storage/types.js';
import { TestLlmInput } from '../schemas.js';
import { handleToolError } from '../error-handler.js';
import { loadGlobalConfig } from '../../lib/config/config.js';
import { mcpLogger } from '../logger.js';
import { testLlmConfig } from '../../core/tests/llm-test.js';
import { DEFAULT_LLM_TIMEOUT_MS } from '../../core/llm.js';

const DEFAULT_LLM_BASE_URL = 'http://localhost:11434/v1';
const DEFAULT_LLM_MODEL = 'llama3.1';

/**
 * Register the `test_llm` tool on the MCP server.
 * Test one LLM entry without exposing its API key.
 *
 * @param server - The MCP server instance.
 */
export function registerTestLlm(server: McpServer, _store: FileStore): void {
  server.registerTool(
    'test_llm',
    {
      description:
        'Test an LLM provider connection with a minimal request. Uses the stored API key unless one is supplied; never returns the key.',
      inputSchema: TestLlmInput,
    },
    async (args) => {
      try {
        mcpLogger.debug({ index: args.index }, 'tool.test_llm.start');

        const config = loadGlobalConfig();
        const stored = args.index !== undefined ? config.llm[args.index] : undefined;
        const hasOverrides =
          args.baseUrl !== undefined ||
          args.model !== undefined ||
          args.timeoutMs !== undefined ||
          args.apiKey !== undefined;

        if (args.index === undefined && !hasOverrides) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  { ok: false, error: 'Provide an LLM index or connection settings to test.' },
                  null,
                  2,
                ),
              },
            ],
          };
        }

        if (args.index !== undefined && !stored) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  { ok: false, error: `LLM entry ${args.index} was not found.` },
                  null,
                  2,
                ),
              },
            ],
          };
        }

        const result = await testLlmConfig({
          baseUrl: args.baseUrl ?? stored?.baseUrl ?? DEFAULT_LLM_BASE_URL,
          apiKey: args.apiKey !== undefined ? args.apiKey : (stored?.apiKey ?? ''),
          model: args.model ?? stored?.model ?? DEFAULT_LLM_MODEL,
          timeoutMs: args.timeoutMs ?? stored?.timeoutMs ?? DEFAULT_LLM_TIMEOUT_MS,
          tags: stored?.tags,
        });

        mcpLogger.debug(
          { index: args.index, ok: result.ok, model: result.model, durationMs: result.durationMs },
          'tool.test_llm.done',
        );

        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (err) {
        return handleToolError(err);
      }
    },
  );
}
