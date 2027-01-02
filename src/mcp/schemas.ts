import { z } from 'zod';
import { validateName } from '../core/validate.js';
import { APPLICATION_STATUSES, EMPLOYMENT_TYPES } from '../workflow/applications/types.js';
import { INTERVIEW_TYPES, INTERVIEW_STATUSES } from '../workflow/interviews/types.js';

/**
 * Zod schema for the `campaign` parameter (used by most tools).
 *
 * Validated with `validateName` so an HTTP client cannot name an absolute path
 * or traverse out of the campaigns root; every campaign-taking tool shares this
 * schema. Init keeps its own plain-string field because the init workflow owns
 * its naming validation.
 */
export const CampaignParam = z
  .string()
  .refine((name) => validateName(name) === null, {
    message:
      'Invalid campaign name: must be a single path segment without dots, slashes, whitespace, or a leading dash.',
  })
  .describe('Campaign name (e.g. "default")');

/** Zod schema for the `slug` parameter. */
export const SlugParam = z.string().describe('Application slug');

/** Zod schema for optional status filter. */
export const StatusFilter = z
  .enum(APPLICATION_STATUSES)
  .optional()
  .describe('Filter by application status');

/** Zod schema for optional tags filter. */
export const TagsFilter = z.array(z.string()).optional().describe('AND-combined tag filter');

/** Zod schema for optional target role filter. */
export const TargetRoleFilter = z.string().optional().describe('Filter by target role slug');

/** Zod schema for optional employment type filter. */
export const EmploymentTypeFilter = z
  .enum(EMPLOYMENT_TYPES)
  .optional()
  .describe('Filter by employment type');

/** Zod schema for `list_applications` tool input. */
export const ListApplicationsInput = z.object({
  campaign: CampaignParam,
  status: StatusFilter,
  tags: TagsFilter,
  targetRole: TargetRoleFilter,
  employmentType: EmploymentTypeFilter,
  filter: z.string().optional().describe('General-purpose text filter (case-insensitive)'),
});

/** Zod schema for `show_application` tool input. */
export const ShowApplicationInput = z.object({
  campaign: CampaignParam,
  slug: SlugParam,
});

/** Zod schema for `list_interviews` tool input. */
export const ListInterviewsInput = z.object({
  campaign: CampaignParam,
  slug: SlugParam,
});

/** Zod schema for `read_profile` tool input. */
export const ReadProfileInput = z.object({
  campaign: CampaignParam,
});

/** Zod schema for `get_stats` tool input. */
export const GetStatsInput = z.object({
  campaign: CampaignParam,
  targetRole: TargetRoleFilter,
  since: z.string().optional().describe('Filter by date range (e.g. "7d", "30d", "2026-01-01")'),
  employmentType: EmploymentTypeFilter,
});

/** Zod schema for `get_root` tool input. */
export const GetRootInput = z.object({
  campaign: CampaignParam,
});

/** Zod schema for `get_campaign` tool input. */
export const GetCampaignInput = z.object({
  campaign: CampaignParam,
});

/** Zod schema for `list_campaigns` tool input. */
export const ListCampaignsInput = z.object({});

/** Zod schema for `ownership` tool input. */
export const OwnershipInput = z.object({});

/** Zod schema for `doctor` tool input. */
export const DoctorInput = z.object({
  campaign: CampaignParam,
  slug: SlugParam.optional().describe('Optional application slug to diagnose a single app'),
});

/** Zod schema for `repair` tool input. */
export const RepairInput = z.object({
  campaign: CampaignParam,
  slug: SlugParam.optional().describe('Optional application slug to repair a single app'),
});

/** Zod schema for `track_application` tool input. */
export const TrackApplicationInput = z.object({
  campaign: CampaignParam,
  url: z.string().url().optional().describe('Job posting URL (create mode)'),
  slug: SlugParam.optional().describe('Application slug (update mode)'),
  status: z.enum(APPLICATION_STATUSES).optional().describe('New status'),
  salary: z.string().optional().describe('Salary or pay range'),
  tags: z.array(z.string()).optional().describe('Tags to add'),
  targetRole: z.string().optional().describe('Target role slug'),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional().describe('Employment type'),
  note: z.string().optional().describe('Note to append to jd.md'),
  steer: z.string().optional().describe('Custom LLM instructions for JD extraction'),
  refresh: z.boolean().optional().describe('Re-fetch JD from stored URL'),
});

/** Zod schema for `add_interview` tool input. */
export const AddInterviewInput = z.object({
  campaign: CampaignParam,
  slug: SlugParam,
  when: z.string().describe('Interview datetime (e.g. "2026-06-15 10:00")'),
  title: z.string().optional().describe('Interview title'),
  type: z.enum(INTERVIEW_TYPES).optional().describe('Interview type'),
  duration: z.number().int().positive().optional().describe('Duration in minutes'),
  interviewers: z.array(z.string()).optional().describe('Interviewer names'),
  location: z.string().optional().describe('Interview location'),
});

/** Zod schema for `mark_interview` tool input. */
export const MarkInterviewInput = z.object({
  campaign: CampaignParam,
  slug: SlugParam,
  index: z.number().int().nonnegative().describe('Interview index (0-based)'),
  status: z.enum(INTERVIEW_STATUSES).describe('New interview status'),
  notes: z.string().optional().describe('Additional notes'),
});

/** Zod schema for `update_profile` tool input. */
export const UpdateProfileInput = z.object({
  campaign: CampaignParam,
  content: z.string().describe('New profile markdown content'),
});

/** Zod schema for `test_llm` tool input. */
export const TestLlmInput = z.object({
  index: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('LLM entry index (0-based); omits the stored entry when testing overrides'),
  baseUrl: z.string().url().optional().describe('Override the endpoint base URL'),
  model: z.string().min(1).optional().describe('Override the model'),
  timeoutMs: z
    .number()
    .int()
    .min(30_000)
    .max(3_600_000)
    .optional()
    .describe('Override the request timeout in milliseconds'),
  apiKey: z.string().optional().describe('Override the API key; omit to use the stored key'),
});

/** Zod schema for `update_config` tool input. */
export const UpdateConfigInput = z.object({
  patch: z.record(z.string(), z.unknown()).describe('Partial config patch to merge'),
});

/** Zod schema for `update_campaign_config` tool input. */
export const UpdateCampaignConfigInput = z.object({
  campaign: CampaignParam,
  patch: z
    .record(z.string(), z.unknown())
    .describe('Partial campaign config patch to merge (nested objects merge key-by-key)'),
});

/** Zod schema for optional LLM settings on the `init` tool. */
export const InitLlmParam = z
  .object({
    baseUrl: z
      .string()
      .url()
      .optional()
      .describe('OpenAI-compatible endpoint base URL (e.g. "http://localhost:11434/v1")'),
    apiKey: z
      .string()
      .optional()
      .describe('API key for the endpoint; omit or leave empty for local providers'),
    model: z.string().optional().describe('Model identifier (e.g. "llama3.1")'),
  })
  .optional()
  .describe(
    'Global LLM endpoint settings, shared across all campaigns; each field overrides the value already in config.json. Omitted fields keep their configured value.',
  );

/** Zod schema for `init` tool input. */
export const InitInput = z.object({
  campaign: z.string().optional().describe('Campaign name (default: "default")'),
  cvPath: z.string().optional().describe('Path to CV file (PDF, DOCX, MD)'),
  githubUser: z.string().optional().describe('GitHub username'),
  linkedinUrl: z.string().optional().describe('LinkedIn profile URL'),
  llm: InitLlmParam,
});

/** Zod schema for `create_campaign` tool input. */
export const CreateCampaignInput = z.object({
  // The create_campaign workflow validates the name with validateName and
  // returns its own message; keep that path so the bridge error is unchanged.
  campaign: z.string().describe('Campaign name to create (must not already exist)'),
});

/** Zod schema for `post_mortem` tool input. */
export const PostMortemInput = z.object({
  campaign: CampaignParam,
  slug: SlugParam,
  weakTopics: z.array(z.string()).optional().describe('Weak topics to include'),
  notes: z.string().optional().describe('Additional notes'),
  steer: z.string().optional().describe('Custom LLM instructions'),
  status: z.string().optional().describe('Status at the time of writing'),
});

/** Zod schema for `append_retro` tool input. */
export const AppendRetroInput = z.object({
  campaign: CampaignParam,
  slug: SlugParam,
  weakTopics: z.array(z.string()).optional().describe('Weak topics to add'),
  notes: z.string().optional().describe('Additional notes'),
  steer: z.string().optional().describe('Custom LLM instructions'),
  status: z.string().optional().describe('Status at the time of writing'),
  noCarryOver: z.boolean().optional().describe('Do not carry prior weak topics/notes forward'),
});

/** Zod schema for `cover_letter` tool input. */
export const CoverLetterInput = z.object({
  campaign: CampaignParam,
  slug: SlugParam,
  steer: z.string().optional().describe('Custom LLM instructions'),
  noSave: z.boolean().optional().describe('Do not save to file (stdout only)'),
});

/** Zod schema for `read_cover_letter` tool input. */
export const ReadCoverLetterInput = z.object({
  campaign: CampaignParam,
  slug: SlugParam,
});

/** Zod schema for `answer_question` tool input. */
export const AnswerQuestionInput = z.object({
  campaign: CampaignParam,
  slug: SlugParam,
  question: z.string().describe('Question to answer'),
  steer: z.string().optional().describe('Custom LLM instructions'),
  noSave: z.boolean().optional().describe('Do not save to file (stdout only)'),
  imagePath: z.string().optional().describe('Path to image file (screenshot of the question)'),
});

/** Zod schema for `extract_jd` tool input. */
export const ExtractJdInput = z.object({
  campaign: CampaignParam,
  url: z.string().url().optional().describe('Job posting URL'),
  text: z.string().optional().describe('Raw job description text'),
});

/** Zod schema for `prepare` tool input. */
export const PrepareInput = z.object({
  campaign: CampaignParam,
  slug: SlugParam,
  steer: z.string().optional().describe('Custom LLM instructions'),
  days: z.number().int().positive().optional().describe('Days until interview'),
  topics: z.array(z.string()).optional().describe('Topic names to brush up on'),
});

/** Zod schema for `aggregate_retros` tool input. */
export const AggregateRetrosInput = z.object({
  campaign: CampaignParam,
  targetRole: TargetRoleFilter,
  includeAbandoned: z.boolean().optional().describe('Include abandoned applications'),
});

/** Zod schema for `read_config` tool input. */
export const ReadConfigInput = z.object({});

/** Zod schema for `read_logs` tool input. */
export const ReadLogsInput = z.object({
  tail: z.number().int().positive().optional().describe('Show only the last N lines'),
  level: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
    .optional()
    .describe('Filter by minimum level'),
  json: z.boolean().optional().describe('Output raw JSON lines instead of pretty-printing'),
});

/** Zod schema for `read_retro` tool input. */
export const ReadRetroInput = z.object({
  campaign: CampaignParam,
  slug: SlugParam,
});

/** Zod schema for `read_prep` tool input. */
export const ReadPrepInput = z.object({
  campaign: CampaignParam,
  slug: SlugParam,
});

/** Zod schema for `read_qa` tool input. */
export const ReadQaInput = z.object({
  campaign: CampaignParam,
  slug: SlugParam,
});

/** Zod schema for `remove_campaign` tool input. */
export const RemoveCampaignInput = z.object({
  campaign: CampaignParam,
  confirm: z
    .boolean()
    .describe('Explicit confirmation required; the campaign folder is permanently deleted'),
  preventLastCampaign: z
    .boolean()
    .optional()
    .describe('Refuse when the campaign is the last one (used by the extension bridge)'),
});

/** Zod schema for `rename_campaign` tool input. */
export const RenameCampaignInput = z.object({
  from: CampaignParam.describe('Current campaign name'),
  to: z.string().describe('New campaign name'),
});

/** Zod schema for `read_campaign_config` tool input. */
export const ReadCampaignConfigInput = z.object({
  campaign: CampaignParam,
});

/** Zod schema for `remove_application` tool input. */
export const RemoveApplicationInput = z.object({
  campaign: CampaignParam,
  slug: SlugParam,
  confirm: z.boolean().optional().describe('Skip confirmation prompt'),
});

/** Zod schema for `rename_application` tool input. */
export const RenameApplicationInput = z.object({
  campaign: CampaignParam,
  from: SlugParam.describe('Current application slug'),
  to: SlugParam.describe('New application slug'),
});

/** Zod schema for `kb_add` tool input. */
export const KbAddInput = z.object({
  campaign: CampaignParam,
  paths: z.array(z.string()).describe('One or more file or folder paths to ingest'),
});

/** Zod schema for one file in a `kb_add_files` batch. */
export const KbFileInput = z.object({
  name: z
    .string()
    .min(1)
    .describe('Relative path under the campaign knowledge base, using / separators'),
  dataBase64: z.string().describe('Standard padded base64 file contents'),
});

/** Zod schema for `kb_add_files` tool input. */
export const KbAddFilesInput = z.object({
  campaign: CampaignParam,
  files: z.array(KbFileInput).describe('Files to add; at most 20 per batch'),
});

/** Zod schema for `kb_sources` tool input. */
export const KbSourcesInput = z.object({
  campaign: CampaignParam,
});

/** Zod schema for `kb_update` tool input. */
export const KbUpdateInput = z.object({
  campaign: CampaignParam,
});
