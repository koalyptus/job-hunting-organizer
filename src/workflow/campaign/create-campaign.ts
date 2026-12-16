import { pathExists } from '../../lib/fs.js';
import { acquireLock } from '../../lib/locks.js';
import { clearConfigCache } from '../../lib/config/config.js';
import {
  resolveCampaignRoot,
  resolveCampaignsRoot,
  resolveDataRoot,
  ensureRoot,
} from '../../lib/paths.js';
import { childLogger } from '../../lib/logger/logger.js';
import { validateName } from '../../core/validate.js';
import { runLockedInitSteps } from '../init/write.js';

const log = childLogger({ cmd: 'create-campaign' });

/** Error thrown when a campaign cannot be created. */
export class CreateCampaignError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CreateCampaignError';
  }
}

/**
 * Create a new, empty campaign.
 *
 * Writes the campaign-side half of `jho init --yes` — campaign directory,
 * knowledge-base subfolders, voice-guide template, `config.json` and a
 * skeleton `profile.md` — but never writes the global config, and refuses
 * when the campaign already exists instead of reinitializing it (which is
 * what `init` would do).
 *
 * @param name - Campaign name to create.
 * @throws {CreateCampaignError} when the name is invalid or the campaign exists.
 */
export async function createCampaign(name: string): Promise<void> {
  const validationError = validateName(name);
  if (validationError) {
    throw new CreateCampaignError(`invalid campaign name "${name}": ${validationError}`);
  }

  const dataRoot = resolveDataRoot();
  const campaignRoot = resolveCampaignRoot(name);
  const campaignsRoot = resolveCampaignsRoot(dataRoot);

  // Lock the campaigns parent, not the campaign: the campaign does not exist
  // yet, and creating it would be the partial creation this function exists to
  // avoid. The existence check therefore happens inside the lock, so two
  // concurrent creates of the same name cannot both succeed.
  await ensureRoot(campaignsRoot);
  await acquireLock(campaignsRoot, async () => {
    if (await pathExists(campaignRoot)) {
      throw new CreateCampaignError(`campaign "${name}" already exists`);
    }

    await runLockedInitSteps({
      campaignRoot,
      name,
      dataRoot,
      cvPath: undefined,
      linkedinUrl: undefined,
      github: {},
      llm: {},
      nonInteractive: true,
      skipGlobalConfig: true,
      log,
    });
  });

  clearConfigCache();
  log.info({ campaign: name }, 'campaign.created');
}
