import type { McpServer } from '@modelcontextprotocol/server';
import type { FileStore } from '../storage/types.js';
import { registerListApplications } from './tools/list-applications.js';
import { registerShowApplication } from './tools/show-application.js';
import { registerListInterviews } from './tools/list-interviews.js';
import { registerReadProfile } from './tools/read-profile.js';
import { registerGetStats } from './tools/get-stats.js';
import { registerGetRoot } from './tools/get-root.js';
import { registerGetCampaign } from './tools/get-campaign.js';
import { registerListCampaigns } from './tools/list-campaigns.js';
import { registerOwnership } from './tools/ownership-tool.js';
import { registerDoctor } from './tools/doctor-tool.js';
import { registerRepair } from './tools/repair-tool.js';
import { registerTrackApplication } from './tools/track-application.js';
import { registerAddInterview } from './tools/add-interview.js';
import { registerMarkInterview } from './tools/mark-interview.js';
import { registerUpdateProfile } from './tools/update-profile.js';
import { registerUpdateConfig } from './tools/update-config.js';
import { registerTestLlm } from './tools/test-llm.js';
import { registerUpdateCampaignConfig } from './tools/update-campaign-config.js';
import { registerInit } from './tools/init-tool.js';
import { registerCreateCampaign } from './tools/create-campaign.js';
import { registerPostMortem } from './tools/post-mortem.js';
import { registerAppendRetro } from './tools/append-retro-tool.js';
import { registerCoverLetter, registerReadCoverLetter } from './tools/cover-letter.js';
import { registerAnswerQuestion } from './tools/answer-question.js';
import { registerExtractJd } from './tools/extract-jd.js';
import { registerPrepare } from './tools/prepare-tool.js';
import { registerAggregateRetros } from './tools/aggregate-retros.js';
import { registerReadConfig } from './tools/read-config.js';
import { registerReadLogs } from './tools/read-logs.js';
import { registerReadRetro } from './tools/read-retro.js';
import { registerReadPrep } from './tools/read-prep.js';
import { registerReadQa } from './tools/read-qa.js';
import { registerRemoveCampaign } from './tools/remove-campaign.js';
import { registerRenameCampaign } from './tools/rename-campaign.js';
import { registerReadCampaignConfig } from './tools/read-campaign-config.js';
import { registerRemoveApplication } from './tools/remove-application.js';
import { registerRenameApplication } from './tools/rename-application.js';
import { registerKbAdd } from './tools/kb-add.js';
import { registerKbAddFiles } from './tools/kb-add-files.js';
import { registerKbSources } from './tools/kb-sources.js';
import { registerKbUpdate } from './tools/kb-update.js';

/** Transport the tool registration is being built for. */
export type McpTransport = 'stdio' | 'http';

/**
 * Register all Phase 8b read-only tools, Phase 8c write tools, and Phase 8d LLM-backed tools on the MCP server.
 * Called once from {@link startServer} after server creation.
 *
 * Each tool validates input with its pre-defined Zod schema,
 * calls a `core/` function directly, and returns JSON content.
 * Interactive tools (`track_application`, `init`) pass `yes: true` to skip prompts.
 *
 * Registration is transport-aware: the filesystem-based `kb_add` (path
 * sources) is stdio/CLI only, because it would let a bridge client name
 * arbitrary local paths. The base64 `kb_add_files` tool is available on every
 * transport, and `kb_sources` (which returns local source paths) is stdio-only.
 *
 * @param server - The MCP server instance.
 * @param store - The file store (accepted for tool wiring; unused by the KB tools).
 * @param transport - Transport building the server; defaults to `stdio`.
 */
export function registerTools(
  server: McpServer,
  store: FileStore,
  transport: McpTransport = 'stdio',
): void {
  registerListApplications(server, store);
  registerShowApplication(server, store);
  registerListInterviews(server, store);
  registerReadProfile(server, store);
  registerGetStats(server, store);
  registerGetCampaign(server, store);
  registerListCampaigns(server, store);
  registerOwnership(server, store);
  registerDoctor(server, store);
  registerRepair(server, store);
  registerTrackApplication(server, store);
  registerAddInterview(server, store);
  registerMarkInterview(server, store);
  registerUpdateProfile(server, store);
  registerUpdateConfig(server, store);
  registerTestLlm(server, store);
  registerUpdateCampaignConfig(server, store);
  registerInit(server, store);
  registerCreateCampaign(server, store);
  registerPostMortem(server, store);
  registerAppendRetro(server, store);
  registerCoverLetter(server, store);
  registerReadCoverLetter(server, store);
  registerAnswerQuestion(server, store);
  registerExtractJd(server, store);
  registerPrepare(server, store);
  registerAggregateRetros(server, store);
  registerReadConfig(server, store, transport);
  registerReadRetro(server, store);
  registerReadPrep(server, store);
  registerReadQa(server, store);
  registerRemoveApplication(server, store);
  registerRenameApplication(server, store);
  registerRemoveCampaign(server, store);
  registerRenameCampaign(server, store);
  registerReadCampaignConfig(server, store, transport);
  if (transport !== 'http') {
    registerKbAdd(server, store);
    registerKbSources(server, store);
    registerReadLogs(server, store);
    registerGetRoot(server, store);
  }
  registerKbAddFiles(server, store);
  registerKbUpdate(server, store, transport);
}
