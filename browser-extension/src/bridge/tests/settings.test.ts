import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_BRIDGE_URL,
  DEFAULT_CAMPAIGN,
  getBridgeUrl,
  getCampaign,
  isValidBridgeUrl,
  setBridgeUrl,
  setCampaign,
} from '../settings';

const store = new Map<string, unknown>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal('browser', {
    storage: {
      local: {
        get: vi.fn(async (keys: string | string[]) => {
          const list = Array.isArray(keys) ? keys : [keys];
          const out: Record<string, unknown> = {};
          for (const key of list) {
            if (store.has(key)) out[key] = store.get(key);
          }
          return out;
        }),
        set: vi.fn(async (items: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(items)) store.set(key, value);
        }),
      },
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('bridge settings', () => {
  it('getBridgeUrl returns the stored URL', async () => {
    store.set('bridgeUrl', 'http://example.test/mcp');
    await expect(getBridgeUrl()).resolves.toBe('http://example.test/mcp');
  });

  it('getBridgeUrl falls back to the default when unset or blank', async () => {
    await expect(getBridgeUrl()).resolves.toBe(DEFAULT_BRIDGE_URL);
    store.set('bridgeUrl', '');
    await expect(getBridgeUrl()).resolves.toBe(DEFAULT_BRIDGE_URL);
  });

  it('getCampaign returns the stored campaign', async () => {
    store.set('campaign', 'freelance');
    await expect(getCampaign()).resolves.toBe('freelance');
  });

  it('getCampaign falls back to the default when unset or blank', async () => {
    await expect(getCampaign()).resolves.toBe(DEFAULT_CAMPAIGN);
    store.set('campaign', '');
    await expect(getCampaign()).resolves.toBe(DEFAULT_CAMPAIGN);
  });

  it('setBridgeUrl and setCampaign persist their values', async () => {
    await setBridgeUrl('http://x.test/mcp');
    await setCampaign('freelance');
    expect(store.get('bridgeUrl')).toBe('http://x.test/mcp');
    expect(store.get('campaign')).toBe('freelance');
  });
});

describe('isValidBridgeUrl', () => {
  it('accepts loopback http URLs, trimming surrounding whitespace', () => {
    expect(isValidBridgeUrl('http://127.0.0.1:7331/mcp')).toBe(true);
    expect(isValidBridgeUrl('http://localhost:7331/mcp')).toBe(true);
    expect(isValidBridgeUrl('  http://127.0.0.1:8080/mcp  ')).toBe(true);
  });

  it('rejects blank values', () => {
    expect(isValidBridgeUrl('')).toBe(false);
    expect(isValidBridgeUrl('   ')).toBe(false);
  });

  it('rejects values that are not absolute http URLs', () => {
    expect(isValidBridgeUrl('not a url')).toBe(false);
    expect(isValidBridgeUrl('127.0.0.1:7331/mcp')).toBe(false);
    expect(isValidBridgeUrl('https://127.0.0.1:7331/mcp')).toBe(false);
  });

  it('rejects non-loopback hosts', () => {
    expect(isValidBridgeUrl('http://example.com/mcp')).toBe(false);
    expect(isValidBridgeUrl('http://[::1]:7331/mcp')).toBe(false);
  });

  it('rejects URLs that carry credentials', () => {
    expect(isValidBridgeUrl('http://user:pass@127.0.0.1:7331/mcp')).toBe(false);
    expect(isValidBridgeUrl('http://user@127.0.0.1:7331/mcp')).toBe(false);
    expect(isValidBridgeUrl('http://:pass@127.0.0.1:7331/mcp')).toBe(false);
  });
});
