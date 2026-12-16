import { rm } from 'node:fs/promises';
import { pathExists } from '../../lib/fs.js';
import { clearConfigCache } from '../../lib/config/config.js';
import { resolveCampaignRoot, resolveDataRoot } from '../../lib/paths.js';
import { childLogger } from '../../lib/logger/logger.js';
import { validateName } from '../../core/validate.js';
import { runLockedInitSteps } from '../init/write.js';
import { withCampaignsRootLock } from './locks.js';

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
 * Takes the shared campaigns-parent lock, so it cannot interleave with an
 * `init`, rename or remove on the same name. If the write fails after the
 * campaign directory exists, the partial campaign is removed before the
 * error propagates.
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

  // Lock the campaigns parent, not the campaign: the campaign does not exist
  // yet, and creating it would be the partial creation this function exists to
  // avoid. The existence check therefore happens inside the lock, so two
  // concurrent creates of the same name cannot both succeed.
  await withCampaignsRootLock(async () => {
    if (await pathExists(campaignRoot)) {
      throw new CreateCampaignError(`campaign "${name}" already exists`);
    }

    try {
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
    } catch (err) {
      // We verified the campaign was absent and hold the shared lock, so
      // anything left under this path is our own partial creation.
      await rm(campaignRoot, { recursive: true, force: true });
      clearConfigCache();
      throw err;
    }
  });

  clearConfigCache();
  log.info({ campaign: name }, 'campaign.created');
}
