import { describe, expect, it } from 'vitest';
import { isBridgeRequest } from '../messages';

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
  });
});
