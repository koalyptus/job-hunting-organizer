import { describe, expect, it } from 'vitest';
import { extractGithubConfigValues, toGithubConfigPatch } from '../github';

describe('extractGithubConfigValues', () => {
  it('maps a redacted token to hasToken without exposing it', () => {
    expect(
      extractGithubConfigValues({
        github: {
          user: 'octocat',
          token: '*** (set GITHUB_TOKEN)',
          repos: ['octocat/repo', 'octocat/other'],
        },
      }),
    ).toEqual({
      user: 'octocat',
      repos: ['octocat/repo', 'octocat/other'],
      hasToken: true,
    });
  });

  it('treats an empty token as unset', () => {
    expect(
      extractGithubConfigValues({ github: { user: 'octocat', token: '', repos: [] } }),
    ).toEqual({ user: 'octocat', repos: [], hasToken: false });
  });

  it('drops non-string repos', () => {
    expect(
      extractGithubConfigValues({
        github: { user: 'octocat', token: 'real-token', repos: ['octocat/repo', 7, null, 'ok'] },
      }),
    ).toEqual({ user: 'octocat', repos: ['octocat/repo', 'ok'], hasToken: true });
  });

  it('degrades missing or malformed sections to safe defaults', () => {
    expect(extractGithubConfigValues(null)).toEqual({ user: '', repos: [], hasToken: false });
    expect(extractGithubConfigValues('nope')).toEqual({ user: '', repos: [], hasToken: false });
    expect(extractGithubConfigValues({ github: 'nope' })).toEqual({
      user: '',
      repos: [],
      hasToken: false,
    });
    expect(extractGithubConfigValues({ github: { user: 7, token: 3, repos: 'nope' } })).toEqual({
      user: '',
      repos: [],
      hasToken: false,
    });
  });

  it('never returns the token or any other secret field', () => {
    const values = extractGithubConfigValues({
      github: { user: 'octocat', token: 'gh-secret', repos: ['octocat/repo'] },
    });

    expect(values).not.toHaveProperty('token');
    expect(JSON.stringify(values)).not.toContain('gh-secret');
  });
});

describe('toGithubConfigPatch', () => {
  it('omits the token when the draft is empty and keeps user and repos', () => {
    expect(
      toGithubConfigPatch({
        user: '  octocat  ',
        token: '',
        repos: [' octocat/repo ', ''],
      }),
    ).toEqual({
      github: { user: 'octocat', repos: ['octocat/repo'] },
    });
  });

  it('includes a newly typed token, trimmed', () => {
    expect(
      toGithubConfigPatch({
        user: 'octocat',
        token: '  gh-new  ',
        repos: ['octocat/repo'],
      }),
    ).toEqual({
      github: { user: 'octocat', repos: ['octocat/repo'], token: 'gh-new' },
    });
  });

  it('treats a whitespace-only token as empty and keeps the stored token', () => {
    expect(toGithubConfigPatch({ user: 'octocat', token: '   ', repos: ['octocat/repo'] })).toEqual(
      { github: { user: 'octocat', repos: ['octocat/repo'] } },
    );
  });

  it('always sends user and repos, even when empty', () => {
    expect(toGithubConfigPatch({ user: '', token: '', repos: [] })).toEqual({
      github: { user: '', repos: [] },
    });
  });
});
