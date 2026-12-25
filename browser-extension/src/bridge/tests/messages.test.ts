import { describe, expect, it } from 'vitest';
import { isBridgeRequest } from '../messages';
import type { KbAddFilesResponse } from '../messages';

describe('isBridgeRequest', () => {
  it('accepts every known request shape', () => {
    expect(isBridgeRequest({ type: 'bridge/status' })).toBe(true);
    expect(isBridgeRequest({ type: 'bridge/campaigns' })).toBe(true);
    expect(isBridgeRequest({ type: 'bridge/applications', campaign: 'default' })).toBe(true);
    expect(
      isBridgeRequest({
        type: 'bridge/track',
        campaign: 'default',
        url: 'https://example.com/job/1',
      }),
    ).toBe(true);
    expect(isBridgeRequest({ type: 'bridge/setBridgeUrl', url: 'http://127.0.0.1:7331/mcp' })).toBe(
      true,
    );
    expect(isBridgeRequest({ type: 'bridge/setCampaign', campaign: 'freelance' })).toBe(true);
    expect(isBridgeRequest({ type: 'bridge/createCampaign', campaign: 'freelance' })).toBe(true);
    expect(isBridgeRequest({ type: 'bridge/renameCampaign', from: 'default', to: 'new' })).toBe(
      true,
    );
    expect(isBridgeRequest({ type: 'bridge/campaignConfig' })).toBe(true);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { cv: { path: '/cv.pdf' }, linkedin: { url: 'https://lnkd.in/y' } },
      }),
    ).toBe(true);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: {
          knowledgeBase: { dir: '/kb/notes', maxChars: 50000, sources: ['/kb/a.md'] },
        },
      }),
    ).toBe(true);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { knowledgeBase: { dir: '/kb/notes', sources: [] } },
      }),
    ).toBe(true);
    expect(isBridgeRequest({ type: 'bridge/globalGithubConfig' })).toBe(true);
    expect(
      isBridgeRequest({
        type: 'bridge/setGlobalGithub',
        patch: { github: { user: 'octocat', repos: ['octocat/repo'] } },
      }),
    ).toBe(true);
    expect(
      isBridgeRequest({
        type: 'bridge/setGlobalGithub',
        patch: { github: { user: 'octocat', repos: [], token: 'gh-new' } },
      }),
    ).toBe(true);
  });

  it('rejects non-objects, unknown types and malformed fields', () => {
    expect(isBridgeRequest(null)).toBe(false);
    expect(isBridgeRequest('bridge/status')).toBe(false);
    expect(isBridgeRequest({})).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/unknown' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/applications' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/applications', campaign: 42 })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/track', campaign: 'default' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/track', campaign: 'default', url: 7 })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/setBridgeUrl' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/setCampaign' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/createCampaign' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/createCampaign', campaign: '' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/createCampaign', campaign: 7 })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/createCampaign', campaign: null })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/removeCampaign', campaign: 'freelance' })).toBe(true);
    expect(isBridgeRequest({ type: 'bridge/removeCampaign' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/removeCampaign', campaign: '' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/removeCampaign', campaign: 7 })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/removeCampaign', campaign: null })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/renameCampaign', from: 'default', to: 'new' })).toBe(
      true,
    );
    expect(isBridgeRequest({ type: 'bridge/renameCampaign' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/renameCampaign', to: 'new' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/renameCampaign', from: 'default' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/renameCampaign', from: '', to: 'new' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/renameCampaign', from: 'default', to: '' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/renameCampaign', from: 1, to: 'new' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/renameCampaign', from: 'default', to: 1 })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/setCampaignConfig' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/setCampaignConfig', patch: null })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/setCampaignConfig', patch: [] })).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { cv: {}, linkedin: { url: '' } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { cv: { path: 1 }, linkedin: { url: '' } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { cv: { path: '' } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { cv: { path: '' }, linkedin: 'nope' },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { applied: { dir: '/applications' } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { profile: {} },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { profile: { path: 7 } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { cv: { path: '/cv.pdf' }, profile: { path: '/profile.md' } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { linkedin: { url: 'https://lnkd.in/y' }, profile: { path: '/profile.md' } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { applied: { dir: 1 }, profile: { path: '/profile.md' } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { knowledgeBase: { dir: '/kb', maxChars: 0, sources: [] } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { knowledgeBase: { dir: '/kb', maxChars: 1.5, sources: [] } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { knowledgeBase: { dir: '/kb', maxChars: '50000', sources: [] } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { knowledgeBase: { maxChars: 5, sources: [] } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { knowledgeBase: { dir: '/kb', sources: '/a' } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { knowledgeBase: { dir: '/kb', sources: ['/a', 3] } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { knowledgeBase: { dir: '/kb', evil: 1, sources: [] } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setCampaignConfig',
        patch: { knowledgeBase: { dir: 7, sources: [] } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({ type: 'bridge/setCampaignConfig', patch: { knowledgeBase: [] } }),
    ).toBe(false);
    expect(
      isBridgeRequest({ type: 'bridge/setCampaignConfig', patch: { knowledgeBase: null } }),
    ).toBe(false);
    expect(
      isBridgeRequest({ type: 'bridge/setCampaignConfig', patch: { knowledgeBase: 'nope' } }),
    ).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/setCampaignConfig', patch: { knowledgeBase: 7 } })).toBe(
      false,
    );
    expect(isBridgeRequest({ type: 'bridge/setGlobalGithub' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/setGlobalGithub', patch: null })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/setGlobalGithub', patch: [] })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/setGlobalGithub', patch: 'nope' })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/setGlobalGithub', patch: {} })).toBe(false);
    expect(isBridgeRequest({ type: 'bridge/setGlobalGithub', patch: { github: null } })).toBe(
      false,
    );
    expect(isBridgeRequest({ type: 'bridge/setGlobalGithub', patch: { github: [] } })).toBe(false);
    expect(
      isBridgeRequest({ type: 'bridge/setGlobalGithub', patch: { github: { repos: [] } } }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setGlobalGithub',
        patch: { github: { user: 1, repos: [] } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setGlobalGithub',
        patch: { github: { user: 'octocat', repos: 'nope' } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setGlobalGithub',
        patch: { github: { user: 'octocat', repos: [1] } },
      }),
    ).toBe(false);
    expect(
      isBridgeRequest({
        type: 'bridge/setGlobalGithub',
        patch: { github: { user: 'octocat', repos: [], token: 1 } },
      }),
    ).toBe(false);
  });
});

describe('KbAddFilesResponse', () => {
  it('models a batch error with a stable code and message', () => {
    const response: KbAddFilesResponse = {
      type: 'bridge/kbAddFiles',
      ok: false,
      error: { code: 'TOO_MANY_FILES', message: 'A batch may contain at most 20 files.' },
    };

    expect(response.ok).toBe(false);
    if (!response.ok) {
      expect(response.error.code).toBe('TOO_MANY_FILES');
      expect(response.error.message).toContain('20');
    }
  });

  it('models a partial success with per-file failures', () => {
    const response: KbAddFilesResponse = {
      type: 'bridge/kbAddFiles',
      ok: true,
      copied: ['notes/tips.md'],
      failures: [{ name: 'bad.exe', code: 'UNSUPPORTED_TYPE', message: 'Unsupported file type.' }],
    };

    expect(response.ok).toBe(true);
    if (response.ok) {
      expect(response.copied).toEqual(['notes/tips.md']);
      expect(response.failures[0]?.code).toBe('UNSUPPORTED_TYPE');
    }
  });
});
