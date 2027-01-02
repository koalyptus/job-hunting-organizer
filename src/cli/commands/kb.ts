import { Command } from 'commander';
import { resolveCampaignRoot } from '../../lib/paths.js';
import { resolve } from 'node:path';
import { loadCampaignConfig, updateCampaignConfig } from '../../lib/config/config.js';
import {
  ingestKnowledgeBaseBatch,
  syncKnowledgeBase,
  KbError,
} from '../../workflow/campaign/kb-ingest.js';
import { getRootLogger, logError } from '../../lib/logger/logger.js';
import { userError, userOutput, userSuccess } from '../output.js';
import type { GlobalOpts } from '../options.js';
import { resolveCampaign } from '../campaign.js';

/**
 * `jho kb add <path...>` — copy knowledge-base docs into the campaign folder.
 */
const addCommand = new Command('add')
  .description('Copy knowledge-base docs (PDF, DOCX, MD, TXT) into the campaign')
  .argument(
    '<paths...>',
    'one or more FILE or FOLDER paths to ingest (a folder is walked recursively)',
  )
  .action(async function (paths: string[]) {
    const globals = this.parent?.parent?.opts() as GlobalOpts | undefined;
    const campaign = await resolveCampaign(globals);
    const log = getRootLogger().child({ cmd: 'kb.add', campaign });

    try {
      const campaignRoot = resolveCampaignRoot(campaign);
      const result = await ingestKnowledgeBaseBatch(
        campaignRoot,
        paths.map((p) => resolve(campaignRoot, p)),
      );

      // Update knowledgeBase.sources with sources that produced at least one
      // ingested doc (copied or skipped); a source whose files all fail is not
      // recorded, so `jho kb update` cannot re-pull a source that copies nothing.
      if (result.ingestedSources.length > 0) {
        const config = loadCampaignConfig(campaign);
        const existingSources = config.knowledgeBase?.sources ?? [];
        const mergedSources = Array.from(new Set([...existingSources, ...result.ingestedSources]));
        updateCampaignConfig(campaign, {
          knowledgeBase: { ...config.knowledgeBase, sources: mergedSources },
        });
      }

      for (const failure of result.failures) {
        userError(`  ${failure.name}: ${failure.message}`);
      }
      if (result.ignored.length > 0) {
        userOutput(
          `Ignored ${result.ignored.length} unsupported or reserved file(s) while scanning folders.`,
        );
      }
      if (result.skipped.length > 0) {
        userOutput(`Skipped ${result.skipped.length} file(s) that are already up to date.`);
      }
      if (result.copied.length > 0) {
        userSuccess(`Copied ${result.copied.length} knowledge-base doc(s) into the campaign.`);
      }

      if (result.failures.length > 0) {
        userError(
          `Finished with ${result.failures.length} error(s) and ${result.copied.length} copied doc(s).`,
        );
        process.exit(1);
      }
      if (result.copied.length === 0) {
        userOutput('Knowledge base is already up to date.');
      } else {
        userOutput(
          'Next: docs are fed into cover-letter, answer, prepare, retro, and profile build.',
        );
      }
      log.info(
        {
          copied: result.copied.length,
          skipped: result.skipped.length,
          ignored: result.ignored.length,
          failures: result.failures.length,
        },
        'kb.add.completed',
      );
    } catch (err) {
      if (err instanceof KbError) {
        logError(log, err, 'kb.add.failed', { campaign });
        log.flush();
        userError(err.message);
        process.exit(1);
      }
      throw err;
    }
  });

addCommand.addHelpText(
  'after',
  `
Accepts one or more paths. Each path may be EITHER:
  - a single FILE  -> that file is copied
  - a FOLDER       -> the folder is walked recursively and every supported
                      doc inside it is copied (subfolders included)

Only PDF, DOCX, MD, and TXT files are copied. When scanning a folder, other
files are ignored and counted in the summary. Re-adding a file whose bytes are
already in the knowledge base is a no-op; if the source changed, the KB copy is
replaced. A missing path or an explicitly unsupported file is reported per file
and the command exits non-zero, but the other paths are still processed.
The tool reads these docs and feeds them into LLM-backed commands — it never
rewrites them.

Examples:
  $ jho kb add ~/notes/interview-tips.md          # one file
  $ jho kb add ~/docs/cv-extra.pdf                 # one file
  $ jho kb add ~/knowledge-folder                  # a whole folder (recursive)
  $ jho kb add ~/notes/a.md ~/notes/b.pdf ~/docs   # mix of files and folders
 `,
);

/**
 * `jho kb update` — re-sync from sources recorded at init.
 */
const updateCommand = new Command('update')
  .description('Re-sync the knowledge base from sources recorded at init')
  .action(async function () {
    const globals = this.parent?.parent?.opts() as GlobalOpts | undefined;
    const campaign = await resolveCampaign(globals);
    const log = getRootLogger().child({ cmd: 'kb.update', campaign });

    try {
      const campaignRoot = resolveCampaignRoot(campaign);
      const campaignConfig = loadCampaignConfig(campaign);
      const sources = campaignConfig.knowledgeBase.sources;
      const pinned = campaignConfig.knowledgeBase.pinned ?? [];
      const result = await syncKnowledgeBase(campaignRoot, sources, pinned);

      for (const skip of result.skippedSources) {
        userOutput(`  Skipped ${skip.source}: ${skip.message}`);
      }

      if (result.paths.length === 0) {
        userOutput(
          'Knowledge base is empty. Drop docs into knowledge-base/ or run `jho kb add <path>`.',
        );
      } else if (sources.length === 0) {
        userSuccess(`Knowledge base refreshed (${result.paths.length} doc(s)).`);
      } else if (result.ingestedSources.length === 0) {
        userOutput(
          `No source could be re-pulled; knowledge base unchanged (${result.paths.length} doc(s), ${result.skippedSources.length} skipped).`,
        );
      } else if (result.copied.length === 0 && result.removed.length === 0) {
        userSuccess(`Knowledge base already up to date (${result.paths.length} doc(s)).`);
      } else if (result.copied.length === 0) {
        userSuccess(
          `Knowledge base updated (${result.paths.length} doc(s), ${result.removed.length} removed).`,
        );
      } else {
        userSuccess(
          `Knowledge base re-synced from recorded sources (${result.paths.length} doc(s), ${result.copied.length} copied or replaced${result.removed.length > 0 ? `, ${result.removed.length} removed` : ''}).`,
        );
      }
      log.info(
        {
          count: result.paths.length,
          copied: result.copied.length,
          removed: result.removed.length,
          skipped: result.skippedSources.length,
          fromSources: sources.length > 0,
        },
        'kb.update.completed',
      );
    } catch (err) {
      if (err instanceof KbError) {
        logError(log, err, 'kb.update.failed', { campaign });
        log.flush();
        userError(err.message);
        process.exit(1);
      }
      throw err;
    }
  });

updateCommand.addHelpText(
  'after',
  `
Re-syncs the knowledge base from the source paths recorded at init (or added
with \`jho kb add\`), and reports every recorded source that was skipped.

What a re-sync does:
  - replaces a supported doc at the knowledge-base root when the source bytes
    differ (identical docs are left in place and not counted as copied), and
    removes it when no source produces it;
  - keeps the tool-owned \`github/\` subfolder, \`*.json\` caches, the personal
    \`my-voice.md\` guide, and non-CV files at the root; files inside a
    knowledge-base subdirectory are user-owned and are never modified or
    removed (a colliding source file is skipped, the KB file wins), while new
    files under subdirectories are added;
  - skips a source that is missing or holds no supported doc (PDF, DOCX, MD,
    TXT) and prints why, without failing the other sources;
  - leaves the knowledge base untouched when no source contributes a document
    (the real tree is never written, and an absent KB stays absent);
  - rolls back the whole sync and exits non-zero if a file cannot be copied.

Examples:
  $ jho kb update
`,
);

/**
 * `jho kb` — knowledge-base management.
 */
export const kbCommand = new Command('kb')
  .description('Manage the campaign knowledge base fed into LLM commands')
  .addCommand(addCommand)
  .addCommand(updateCommand);

kbCommand.addHelpText(
  'after',
  `
The knowledge base is a per-campaign folder of your own notes and docs. The tool
reads them and feeds them into cover-letter, answer, prepare, retro, and profile
build — so the LLM sees your context. The tool never edits your docs.
`,
);
