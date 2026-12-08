// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { useBridge } from '../useBridge';

let responses: Record<string, unknown>;
let send: Mock<(req: { type: string }) => Promise<unknown>>;

function install() {
  responses = {};
  send = vi.fn(async (req: { type: string }) => {
    const r = responses[req.type];
    return typeof r === 'function' ? r(req) : r;
  });
  vi.stubGlobal('browser', {
    runtime: { sendMessage: (req: unknown) => send(req as { type: string }) },
    storage: { local: { get: async () => ({}), set: vi.fn(async () => {}) } },
  });
}

const okStatus = { type: 'bridge/status', ok: true, url: 'http://x/mcp', campaign: 'default' };
const okApps = { type: 'bridge/applications', ok: true, entries: [] };
const campaignsOk = (campaigns: unknown[]) => ({ type: 'bridge/campaigns', ok: true, campaigns });

async function mount() {
  const { result, unmount } = renderHook(() => useBridge());
  await waitFor(() => expect(result.current.loading).toBe(false));
  return { result, unmount };
}

beforeEach(install);
afterEach(() => vi.unstubAllGlobals());

describe('useBridge.refresh', () => {
  it('loads campaigns and applications on success', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': campaignsOk([
        { name: 'default', applicationCount: 1 },
        { name: 'freelance', applicationCount: 2 },
      ]),
      'bridge/applications': { type: 'bridge/applications', ok: true, entries: [{ slug: 'a' }] },
    };
    const { result } = await mount();
    expect(result.current.status.ok).toBe(true);
    expect(result.current.campaigns.map((c) => c.name)).toEqual(['default', 'freelance']);
    expect(result.current.campaignsError).toBeUndefined();
    expect(result.current.entries).toEqual([{ slug: 'a' }]);
  });

  it('filters out rows without a string name', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': campaignsOk([{ name: 'default' }, { name: 42 }, { applicationCount: 1 }]),
      'bridge/applications': okApps,
    };
    const { result } = await mount();
    expect(result.current.campaigns.map((c) => c.name)).toEqual(['default']);
  });

  it('records the campaigns error when list_campaigns fails', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': { type: 'bridge/campaigns', ok: false, error: 'list boom' },
      'bridge/applications': okApps,
    };
    const { result } = await mount();
    expect(result.current.campaignsError).toBe('list boom');
    expect(result.current.campaigns).toEqual([]);
  });

  it('falls back to the error text when the campaigns reply is a status', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': { type: 'bridge/status', ok: false, error: 'status boom' },
      'bridge/applications': okApps,
    };
    const { result } = await mount();
    expect(result.current.campaignsError).toBe('status boom');
  });

  it('falls back to a generic message when a status reply has no error', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': { type: 'bridge/status', ok: false },
      'bridge/applications': okApps,
    };
    const { result } = await mount();
    expect(result.current.campaignsError).toBe('Failed to read campaigns');
  });

  it('records a bridge/error reply', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': { type: 'bridge/error', error: 'boom' },
      'bridge/applications': okApps,
    };
    const { result } = await mount();
    expect(result.current.campaignsError).toBe('boom');
  });

  it('flags an unexpected applications reply', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': { type: 'bridge/applications', ok: true, entries: [] },
      'bridge/applications': okApps,
    };
    const { result } = await mount();
    expect(result.current.campaignsError).toBe(
      'Unexpected response (applications instead of campaigns)',
    );
  });

  it('uses the error for a failing unexpected applications reply', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': { type: 'bridge/applications', ok: false, error: 'apps boom' },
      'bridge/applications': okApps,
    };
    const { result } = await mount();
    expect(result.current.campaignsError).toBe('apps boom');
  });

  it('flags an unexpected track reply', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': { type: 'bridge/track', ok: true, slug: 'x' },
      'bridge/applications': okApps,
    };
    const { result } = await mount();
    expect(result.current.campaignsError).toBe('Unexpected response (track instead of campaigns)');
  });

  it('uses the error for a failing unexpected track reply', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': { type: 'bridge/track', ok: false, error: 'track boom' },
      'bridge/applications': okApps,
    };
    const { result } = await mount();
    expect(result.current.campaignsError).toBe('track boom');
  });

  it('falls back for an unknown reply type', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': { type: 'bridge/whatever' },
      'bridge/applications': okApps,
    };
    const { result } = await mount();
    expect(result.current.campaignsError).toBe('Failed to read campaigns');
  });

  it('falls back when there is no campaigns reply at all', async () => {
    responses = { 'bridge/status': okStatus, 'bridge/applications': okApps };
    const { result } = await mount();
    expect(result.current.campaignsError).toBe('Failed to read campaigns');
  });

  it('falls back to the default campaign when the status campaign is unknown', async () => {
    responses = {
      'bridge/status': { ...okStatus, campaign: 'freelance' },
      'bridge/campaigns': campaignsOk([{ name: 'default' }]),
      'bridge/applications': okApps,
    };
    const { result } = await mount();
    expect(result.current.status.campaign).toBe('default');
  });

  it('reports a missing status reply', async () => {
    responses = {
      'bridge/campaigns': campaignsOk([{ name: 'default' }]),
      'bridge/applications': okApps,
    };
    const { result } = await mount();
    expect(result.current.status.ok).toBe(false);
    expect(result.current.status.url).toBe('');
    expect(result.current.status.campaign).toBe('default');
    expect(result.current.status.error).toBe('no response');
  });

  it('clears a previous campaigns error after a successful refresh', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': { type: 'bridge/campaigns', ok: false, error: 'boom' },
      'bridge/applications': okApps,
    };
    const { result } = await mount();
    expect(result.current.campaignsError).toBe('boom');

    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': campaignsOk([{ name: 'default' }]),
      'bridge/applications': okApps,
    };
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.campaignsError).toBeUndefined();
    expect(result.current.campaigns).toHaveLength(1);
  });
});

describe('useBridge actions', () => {
  it('pickCampaign switches campaign and reloads applications', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': campaignsOk([{ name: 'default' }, { name: 'freelance' }]),
      'bridge/applications': (req: { campaign?: string }) =>
        req.campaign === 'freelance'
          ? { type: 'bridge/applications', ok: true, entries: [{ slug: 'f' }] }
          : { type: 'bridge/applications', ok: true, entries: [] },
    };
    const { result } = await mount();
    expect(result.current.status.campaign).toBe('default');

    await act(async () => {
      await result.current.pickCampaign('freelance');
    });
    expect(result.current.status.campaign).toBe('freelance');
    expect(result.current.entries).toEqual([{ slug: 'f' }]);
  });

  it('pickCampaign leaves applications empty on failure', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': campaignsOk([{ name: 'default' }]),
      'bridge/applications': (req: { campaign?: string }) =>
        req.campaign === 'freelance'
          ? { type: 'bridge/applications', ok: false, error: 'x' }
          : { type: 'bridge/applications', ok: true, entries: [] },
    };
    const { result } = await mount();
    await act(async () => {
      await result.current.pickCampaign('freelance');
    });
    expect(result.current.entries).toEqual([]);
  });

  it('saveBridgeUrl persists the URL and refreshes', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': campaignsOk([]),
      'bridge/applications': okApps,
      'bridge/setBridgeUrl': { type: 'bridge/setting', ok: true },
    };
    const { result } = await mount();
    const before = send.mock.calls.length;

    await act(async () => {
      await result.current.saveBridgeUrl('http://y/mcp');
    });

    expect(send).toHaveBeenCalledWith({ type: 'bridge/setBridgeUrl', url: 'http://y/mcp' });
    expect(send.mock.calls.length).toBeGreaterThan(before);
  });

  it('surfaces the bridge error when it refuses the new URL', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': campaignsOk([]),
      'bridge/applications': okApps,
      'bridge/setBridgeUrl': { type: 'bridge/error', ok: false, error: 'storage full' },
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.saveBridgeUrl('http://y/mcp')).rejects.toThrow('storage full');
    });
  });

  it('falls back to a generic error when the bridge sends no reply', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': campaignsOk([]),
      'bridge/applications': okApps,
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.saveBridgeUrl('http://y/mcp')).rejects.toThrow(
        'Could not save the bridge URL.',
      );
    });
  });
});

describe('useBridge.refresh (application failure)', () => {
  it('leaves entries empty when the final applications reply fails', async () => {
    responses = {
      'bridge/status': okStatus,
      'bridge/campaigns': campaignsOk([{ name: 'default' }]),
      'bridge/applications': { type: 'bridge/applications', ok: false, error: 'apps fail' },
    };
    const { result } = await mount();
    expect(result.current.entries).toEqual([]);
  });
});
