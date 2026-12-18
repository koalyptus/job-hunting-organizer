import { describe, it, expect } from 'vitest';
import { mergeCampaignConfigPatch } from '../config.js';
import type { CampaignConfig } from '../../../core/types.js';

const baseConfig: CampaignConfig = {
  version: 2,
  cv: { path: '/data/cv.pdf' },
  linkedin: { url: 'https://www.linkedin.com/in/test' },
  knowledgeBase: { dir: '/data/kb', sources: ['/data/kb/cv.pdf'] },
};

describe('mergeCampaignConfigPatch', () => {
  it('merges a single nested field without dropping siblings', () => {
    const merged = mergeCampaignConfigPatch(baseConfig, {
      knowledgeBase: { maxChars: 4000 },
    });

    expect(merged.knowledgeBase).toEqual({
      dir: '/data/kb',
      maxChars: 4000,
      sources: ['/data/kb/cv.pdf'],
    });
    expect(merged.cv).toEqual(baseConfig.cv);
  });

  it('merges a section that replaces one of several fields', () => {
    const merged = mergeCampaignConfigPatch(baseConfig, {
      knowledgeBase: { dir: '/data/kb2', sources: ['/other.pdf'] },
    });

    expect(merged.knowledgeBase).toEqual({
      dir: '/data/kb2',
      sources: ['/other.pdf'],
    });
  });

  it('accepts an empty patch and returns an equivalent config', () => {
    expect(mergeCampaignConfigPatch(baseConfig, {})).toEqual(baseConfig);
  });

  it('rejects an unknown top-level key', () => {
    expect(() => mergeCampaignConfigPatch(baseConfig, { bogus: 1 })).toThrow(
      'Unknown campaign config key(s): bogus. Allowed keys: version, cv, linkedin, knowledgeBase.',
    );
  });

  it('rejects the removed profile and applied sections', () => {
    expect(() => mergeCampaignConfigPatch(baseConfig, { profile: { path: '/x' } })).toThrow(
      /Unknown campaign config key\(s\): profile/,
    );
    expect(() => mergeCampaignConfigPatch(baseConfig, { applied: { dir: '/x' } })).toThrow(
      /Unknown campaign config key\(s\): applied/,
    );
  });

  it('rejects a section that is not an object', () => {
    expect(() => mergeCampaignConfigPatch(baseConfig, { cv: '/data/cv.pdf' })).toThrow(
      '"cv" must be an object in a campaign config patch.',
    );
  });

  it('rejects invalid values and reports the path', () => {
    expect(() => mergeCampaignConfigPatch(baseConfig, { knowledgeBase: { maxChars: 0 } })).toThrow(
      /Invalid campaign config patch: knowledgeBase\.maxChars:/,
    );
    expect(() => mergeCampaignConfigPatch(baseConfig, { cv: { path: 42 } })).toThrow(
      /Invalid campaign config patch: cv\.path/,
    );
  });

  it('rejects a non-matching schema version', () => {
    expect(() => mergeCampaignConfigPatch(baseConfig, { version: 99 })).toThrow(
      /Invalid campaign config patch: version/,
    );
  });
});
