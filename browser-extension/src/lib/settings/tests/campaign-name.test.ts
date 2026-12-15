import { describe, expect, it } from 'vitest';
import { validateCampaignName } from '../campaign-name';

describe('validateCampaignName', () => {
  it.each(['default', 'freelance', 'a', 'name-with-dashes', 'UPPER_case', 'space'])(
    'accepts a valid name %s',
    (name) => {
      expect(validateCampaignName(name)).toBeUndefined();
    },
  );

  it('rejects an empty name', () => {
    expect(validateCampaignName('')).toBe('must not be empty or whitespace-only');
  });

  it('rejects a whitespace-only name', () => {
    expect(validateCampaignName('   ')).toBe('must not be empty or whitespace-only');
  });

  it('rejects leading whitespace', () => {
    expect(validateCampaignName(' default')).toBe('must not have leading or trailing whitespace');
  });

  it('rejects trailing whitespace', () => {
    expect(validateCampaignName('default ')).toBe('must not have leading or trailing whitespace');
  });

  it('rejects whitespace inside the name', () => {
    expect(validateCampaignName('default campaign')).toBe('must not contain whitespace');
  });

  it('rejects a leading dash', () => {
    expect(validateCampaignName('-default')).toBe('must not start with a dash');
  });

  it.each(['.', '..'])('rejects the reserved name %s', (name) => {
    expect(validateCampaignName(name)).toBe('must not be "." or ".."');
  });

  it('rejects a dot anywhere in the name', () => {
    expect(validateCampaignName('default.v2')).toBe('must not contain dots');
  });

  it('rejects a name over the length limit', () => {
    const tooLong = 'a'.repeat(65);

    expect(validateCampaignName(tooLong)).toBe('must not exceed 64 characters');
  });

  it('accepts a name at the length limit', () => {
    expect(validateCampaignName('a'.repeat(64))).toBeUndefined();
  });

  it('rejects a forward slash', () => {
    expect(validateCampaignName('default/other')).toBe('must not contain "/"');
  });

  it('rejects a backslash', () => {
    expect(validateCampaignName('default\\other')).toBe('must not contain "\\"');
  });
});
