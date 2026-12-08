import { describe, expect, it } from 'vitest';
import { statusVariant } from '../status';
import { APPLICATION_STATUSES } from '@/src/mcp/types';

describe('statusVariant', () => {
  it('maps advancing statuses to the default variant', () => {
    expect(statusVariant('offer')).toBe('default');
    expect(statusVariant('accepted')).toBe('default');
    expect(statusVariant('interview')).toBe('default');
  });

  it('maps in-progress and silent statuses to secondary', () => {
    expect(statusVariant('applied')).toBe('secondary');
    expect(statusVariant('ghosted')).toBe('secondary');
  });

  it('maps closed statuses to outline', () => {
    expect(statusVariant('rejected')).toBe('outline');
    expect(statusVariant('abandoned')).toBe('outline');
    expect(statusVariant('withdrawn')).toBe('outline');
  });

  it('returns a known variant for every application status', () => {
    for (const status of APPLICATION_STATUSES) {
      expect(['default', 'secondary', 'outline']).toContain(statusVariant(status));
    }
  });
});
