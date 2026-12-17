import { describe, it, expect } from 'vitest';
import { CampaignConfigSchema, CURRENT_CAMPAIGN_CONFIG_VERSION } from '../config.schema.js';
import { CAMPAIGN_MIGRATIONS, runMigrations } from '../migrations.js';

describe('campaign config migrations', () => {
  it('drops profile/applied when migrating v1 to v2', () => {
    const migrated = runMigrations(
      {
        version: 1,
        profile: { path: '/old/profile.md' },
        applied: { dir: '/old/applied' },
        cv: { path: '/cv.pdf' },
        linkedin: { url: 'https://linkedin.com/in/test' },
        knowledgeBase: { dir: '/kb', sources: ['/kb/cv.pdf'] },
      },
      CAMPAIGN_MIGRATIONS,
      CURRENT_CAMPAIGN_CONFIG_VERSION,
    );

    expect(migrated.version).toBe(2);
    expect('profile' in migrated).toBe(false);
    expect('applied' in migrated).toBe(false);
    expect(CampaignConfigSchema.parse(migrated)).toEqual({
      version: 2,
      cv: { path: '/cv.pdf' },
      linkedin: { url: 'https://linkedin.com/in/test' },
      knowledgeBase: { dir: '/kb', sources: ['/kb/cv.pdf'] },
    });
  });
});
