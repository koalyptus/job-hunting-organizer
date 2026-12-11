import { describe, expect, it } from 'vitest';
import { SOURCES_FIELDS, extractCampaignConfigValues, toCampaignConfigPatch } from '../sources';
import { validateSettingsValues } from '../validation';

describe('SOURCES_FIELDS', () => {
  it('accepts a CV path and a LinkedIn URL without touching the filesystem', () => {
    const result = validateSettingsValues(
      {
        'cv.path': '/does/not/exist/cv.pdf',
        'linkedin.url': 'https://www.linkedin.com/in/octocat',
      },
      SOURCES_FIELDS,
    );

    expect(result.ok).toBe(true);
    expect(result.ok ? result.values : {}).toEqual({
      'cv.path': '/does/not/exist/cv.pdf',
      'linkedin.url': 'https://www.linkedin.com/in/octocat',
    });
  });

  it('accepts empty values and clears them', () => {
    const result = validateSettingsValues({ 'cv.path': '', 'linkedin.url': '' }, SOURCES_FIELDS);

    expect(result.ok).toBe(true);
    expect(result.ok ? result.values : {}).toEqual({ 'cv.path': '', 'linkedin.url': '' });
  });

  it('rejects a malformed LinkedIn URL with a field-level error', () => {
    const result = validateSettingsValues(
      { 'cv.path': '/cv.pdf', 'linkedin.url': 'not a url' },
      SOURCES_FIELDS,
    );

    expect(result).toEqual({
      ok: false,
      errors: { 'linkedin.url': 'LinkedIn URL must be a valid URL.' },
    });
  });
});

describe('toCampaignConfigPatch', () => {
  it('maps config paths to the section patch the MCP tool merges', () => {
    expect(
      toCampaignConfigPatch({
        'cv.path': '/cv/new.pdf',
        'linkedin.url': 'https://lnkd.in/y',
      }),
    ).toEqual({
      cv: { path: '/cv/new.pdf' },
      linkedin: { url: 'https://lnkd.in/y' },
    });
  });

  it('defaults missing values to empty strings', () => {
    expect(toCampaignConfigPatch({})).toEqual({ cv: { path: '' }, linkedin: { url: '' } });
  });
});

describe('extractCampaignConfigValues', () => {
  it('reads the CV path and LinkedIn URL from a config payload', () => {
    expect(
      extractCampaignConfigValues({
        cv: { path: '/cv/resume.pdf' },
        linkedin: { url: 'https://lnkd.in/y' },
        applied: { dir: '/applications' },
      }),
    ).toEqual({ cvPath: '/cv/resume.pdf', linkedinUrl: 'https://lnkd.in/y' });
  });

  it('degrades missing or malformed sections to empty strings', () => {
    expect(extractCampaignConfigValues({})).toEqual({ cvPath: '', linkedinUrl: '' });
    expect(extractCampaignConfigValues({ cv: {}, linkedin: { url: 7 } })).toEqual({
      cvPath: '',
      linkedinUrl: '',
    });
    expect(extractCampaignConfigValues({ cv: null, linkedin: 'nope' })).toEqual({
      cvPath: '',
      linkedinUrl: '',
    });
  });

  it('returns empty values for a non-object payload', () => {
    expect(extractCampaignConfigValues(null)).toEqual({ cvPath: '', linkedinUrl: '' });
    expect(extractCampaignConfigValues('nope')).toEqual({ cvPath: '', linkedinUrl: '' });
  });
});
