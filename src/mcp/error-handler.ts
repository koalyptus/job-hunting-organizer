import type { CallToolResult } from '@modelcontextprotocol/server';
import { mcpLogger } from './logger.js';
import { ApplicationNotFoundError } from '../workflow/applications/applications.js';
import { InterviewNotFoundError } from '../workflow/interviews/interviews.js';
import {
  CoverLetterError,
  CoverLetterReadError,
} from '../workflow/applications/cover-letter-errors.js';
import { AnswerError, QaReadError } from '../workflow/applications/application-qa-errors.js';
import { TrackError } from '../workflow/track/errors.js';
import { RepairError } from '../workflow/repair/repair.js';
import { DoctorError } from '../workflow/doctor/doctor.js';
import { RetroError, RetroNotFoundError } from '../workflow/retro/retro-errors.js';
import { PrepError, PrepReadError } from '../workflow/prepare/prepare-errors.js';
import { ProfileReadError } from '../workflow/campaign/profile-read.js';
import { ProfileWriteError } from '../workflow/campaign/profile-writer.js';
import { StatsError } from '../workflow/stats/errors.js';
import { ListError } from '../core/list/errors.js';
import { InitError } from '../workflow/init/errors.js';
import { ShowError } from '../workflow/applications/show.js';
import { RemoveCampaignError, RemoveCancelled } from '../workflow/campaign/remove-campaign.js';
import { CreateCampaignError } from '../workflow/campaign/create-campaign.js';
import {
  RenameError,
  InvalidNameError as RenameInvalidNameError,
} from '../workflow/campaign/rename-campaign.js';
import {
  RenameApplicationError,
  InvalidSlugError,
  SelfRenameError,
} from '../workflow/applications/rename.js';
import { KbError } from '../workflow/campaign/kb-ingest.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ErrorConstructor = new (...args: any[]) => Error;

const ERROR_PREFIXES: Map<ErrorConstructor, string> = new Map([
  [ApplicationNotFoundError, 'Application not found'],
  [InterviewNotFoundError, 'Interview not found'],
  [CoverLetterError, 'Cover letter error'],
  [CoverLetterReadError, 'Cover letter read error'],
  [AnswerError, 'Answer generation error'],
  [QaReadError, 'Q&A read error'],
  [TrackError, 'Track error'],
  [RepairError, 'Repair error'],
  [DoctorError, 'Doctor error'],
  [RetroError, 'Retro error'],
  [RetroNotFoundError, 'Retro not found'],
  [PrepError, 'Prep error'],
  [PrepReadError, 'Prep read error'],
  [ProfileReadError, 'Profile error'],
  [ProfileWriteError, 'Profile write error'],
  [StatsError, 'Stats error'],
  [ListError, 'List error'],
  [InitError, 'Init error'],
  [ShowError, 'Show error'],
  [RenameApplicationError, 'Rename application error'],
  [InvalidSlugError, 'Invalid slug'],
  [SelfRenameError, 'Self-rename error'],
  [RemoveCampaignError, 'Remove campaign error'],
  [RemoveCancelled, 'Remove cancelled'],
  [CreateCampaignError, 'Create campaign error'],
  [RenameError, 'Rename campaign error'],
  [RenameInvalidNameError, 'Invalid campaign name'],
  [KbError, 'Knowledge base error'],
] as [ErrorConstructor, string][]);

/**
 * Map a known core error class to a user-friendly MCP tool error response.
 * Unknown errors are passed through with their original message.
 *
 * @param err - The caught error.
 * @returns An MCP `CallToolResult` with `isError: true`.
 */
export function handleToolError(err: unknown): CallToolResult {
  const msg = err instanceof Error ? err.message : String(err);

  mcpLogger.error({ err }, 'tool.error');

  for (const [ctor, prefix] of ERROR_PREFIXES) {
    if (err instanceof ctor) {
      return {
        content: [{ type: 'text', text: `${prefix}: ${msg}` }],
        isError: true,
      };
    }
  }

  return {
    content: [{ type: 'text', text: `Error: ${msg}` }],
    isError: true,
  };
}
