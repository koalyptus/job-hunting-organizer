// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  constructed: 0,
  getBridgeUrl: vi.fn(async () => 'http://bridge/mcp'),
  getCampaign: vi.fn(async () => 'default'),
  setBridgeUrl: vi.fn(async () => {}),
  setCampaign: vi.fn(async () => {}),
  initialize: vi.fn(async () => {}),
  listTools: vi.fn(async () => [] as unknown[]),
  callTool: vi.fn(async () => ({ isError: false, text: [] as string[] })),
}));

vi.mock('@/src/bridge/settings', () => ({
  getBridgeUrl: mocks.getBridgeUrl,
  getCampaign: mocks.getCampaign,
  setBridgeUrl: mocks.setBridgeUrl,
  setCampaign: mocks.setCampaign,
}));

vi.mock('@/src/mcp/client', () => ({
  McpBridgeClient: class {
    constructor(_opts: unknown) {
      mocks.constructed++;
    }
    initialize = mocks.initialize;
    listTools = mocks.listTools;
    callTool = mocks.callTool;
  },
}));

type Listener = (message: unknown) => Promise<unknown>;
let listener: Listener;

async function loadBackground(): Promise<Listener> {
  vi.resetModules();
  const g = globalThis as unknown as Record<string, unknown>;
  listener = undefined as never;
  g.defineBackground = (setup: () => void) => setup();
  g.browser = {
    runtime: {
      onMessage: {
        addListener: (fn: Listener) => {
          listener = fn;
        },
      },
    },
  };
  await import('../entrypoints/background');
  return listener!;
}

function okResult(text: string) {
  return { isError: false, text: [text] };
}

describe('background worker', () => {
  beforeEach(() => {
    mocks.constructed = 0;
    mocks.getBridgeUrl.mockReset().mockImplementation(async () => 'http://bridge/mcp');
    mocks.getCampaign.mockReset().mockResolvedValue('default');
    mocks.setBridgeUrl.mockReset().mockResolvedValue(undefined);
    mocks.setCampaign.mockReset().mockResolvedValue(undefined);
    mocks.initialize.mockReset().mockResolvedValue(undefined);
    mocks.listTools.mockReset().mockResolvedValue([]);
    mocks.callTool.mockReset().mockResolvedValue(okResult('{}'));
  });

  it('replies invalid for a non-object or unknown message', async () => {
    const fn = await loadBackground();
    expect(await fn(null)).toEqual({
      type: 'bridge/error',
      ok: false,
      error: 'invalid bridge message',
    });
    expect(await fn({ type: 'bogus' })).toEqual({
      type: 'bridge/error',
      ok: false,
      error: 'invalid bridge message',
    });
  });

  it('reports a healthy bridge status', async () => {
    const fn = await loadBackground();
    const res = await fn({ type: 'bridge/status' });
    expect(res).toEqual({
      type: 'bridge/status',
      ok: true,
      url: 'http://bridge/mcp',
      campaign: 'default',
    });
  });

  it('reports an unhealthy status with the tool error', async () => {
    mocks.listTools.mockRejectedValue(new Error('boom'));
    const fn = await loadBackground();
    expect(await fn({ type: 'bridge/status' })).toEqual({
      type: 'bridge/status',
      ok: false,
      url: 'http://bridge/mcp',
      campaign: 'default',
      error: 'boom',
    });
  });

  it('lists campaigns from the wrapped payload', async () => {
    mocks.callTool.mockResolvedValue(
      okResult(JSON.stringify({ campaigns: [{ name: 'default' }] })),
    );
    const fn = await loadBackground();
    expect(await fn({ type: 'bridge/campaigns' })).toEqual({
      type: 'bridge/campaigns',
      ok: true,
      campaigns: [{ name: 'default' }],
    });
  });

  it('accepts a bare array for campaigns', async () => {
    mocks.callTool.mockResolvedValue(okResult('[{"name":"a"}]'));
    const fn = await loadBackground();
    expect(await fn({ type: 'bridge/campaigns' })).toEqual({
      type: 'bridge/campaigns',
      ok: true,
      campaigns: [{ name: 'a' }],
    });
  });

  it('returns an empty list for a non-JSON campaigns payload', async () => {
    mocks.callTool.mockResolvedValue(okResult('not json'));
    const fn = await loadBackground();
    expect(await fn({ type: 'bridge/campaigns' })).toEqual({
      type: 'bridge/campaigns',
      ok: true,
      campaigns: [],
    });
  });

  it('surfaces a campaigns tool error and the empty-text fallback', async () => {
    mocks.callTool.mockResolvedValue({ isError: true, text: ['nope'] });
    const fn = await loadBackground();
    expect(await fn({ type: 'bridge/campaigns' })).toEqual({
      type: 'bridge/campaigns',
      ok: false,
      error: 'nope',
    });

    mocks.callTool.mockResolvedValue({ isError: true, text: [] });
    expect(await fn({ type: 'bridge/campaigns' })).toEqual({
      type: 'bridge/campaigns',
      ok: false,
      error: 'list_campaigns failed',
    });
  });

  it('lists applications from the wrapped payload and a bare array', async () => {
    const fn = await loadBackground();
    mocks.callTool.mockResolvedValue(okResult(JSON.stringify({ entries: [{ slug: 'a' }] })));
    expect(await fn({ type: 'bridge/applications', campaign: 'default' })).toEqual({
      type: 'bridge/applications',
      ok: true,
      entries: [{ slug: 'a' }],
    });

    mocks.callTool.mockResolvedValue(okResult('[{"slug":"b"}]'));
    expect(await fn({ type: 'bridge/applications', campaign: 'default' })).toEqual({
      type: 'bridge/applications',
      ok: true,
      entries: [{ slug: 'b' }],
    });
  });

  it('surfaces an applications tool error from a non-Error throw', async () => {
    const fn = await loadBackground();
    mocks.callTool.mockRejectedValue('oops');
    expect(await fn({ type: 'bridge/applications', campaign: 'default' })).toEqual({
      type: 'bridge/applications',
      ok: false,
      error: 'oops',
    });
  });

  it('tracks and extracts the slug, defaulting to empty', async () => {
    const fn = await loadBackground();
    mocks.callTool.mockResolvedValue(okResult(JSON.stringify({ slug: 'xyz-1' })));
    expect(await fn({ type: 'bridge/track', campaign: 'default', url: 'http://job' })).toEqual({
      type: 'bridge/track',
      ok: true,
      slug: 'xyz-1',
    });

    mocks.callTool.mockResolvedValue(okResult('not json'));
    expect(await fn({ type: 'bridge/track', campaign: 'default', url: 'http://job' })).toEqual({
      type: 'bridge/track',
      ok: true,
      slug: '',
    });
  });

  it('surfaces a track tool error', async () => {
    const fn = await loadBackground();
    mocks.callTool.mockResolvedValue({ isError: true, text: ['dup'] });
    expect(await fn({ type: 'bridge/track', campaign: 'default', url: 'http://job' })).toEqual({
      type: 'bridge/track',
      ok: false,
      error: 'dup',
    });
  });

  it('handles setting changes', async () => {
    const fn = await loadBackground();
    expect(await fn({ type: 'bridge/setBridgeUrl', url: 'http://new/mcp' })).toEqual({
      type: 'bridge/setting',
      ok: true,
    });
    expect(mocks.setBridgeUrl).toHaveBeenCalledWith('http://new/mcp');

    expect(await fn({ type: 'bridge/setCampaign', campaign: 'freelance' })).toEqual({
      type: 'bridge/setting',
      ok: true,
    });
    expect(mocks.setCampaign).toHaveBeenCalledWith('freelance');
  });

  it('returns bridge/error when saving the bridge URL rejects', async () => {
    mocks.setBridgeUrl.mockRejectedValueOnce(new Error('storage full'));
    const fn = await loadBackground();
    expect(await fn({ type: 'bridge/setBridgeUrl', url: 'http://new/mcp' })).toEqual({
      type: 'bridge/error',
      ok: false,
      error: 'storage full',
    });
  });

  it('returns bridge/error when setting the campaign rejects', async () => {
    mocks.setCampaign.mockRejectedValueOnce(new Error('storage full'));
    const fn = await loadBackground();
    expect(await fn({ type: 'bridge/setCampaign', campaign: 'freelance' })).toEqual({
      type: 'bridge/error',
      ok: false,
      error: 'storage full',
    });
  });

  it('reuses one client per URL', async () => {
    const fn = await loadBackground();
    await fn({ type: 'bridge/status' });
    await fn({ type: 'bridge/status' });
    expect(mocks.constructed).toBe(1);
    expect(mocks.listTools).toHaveBeenCalledTimes(2);
  });

  it('reconnects when the bridge URL changes', async () => {
    const fn = await loadBackground();
    mocks.getBridgeUrl.mockImplementation(async () => 'http://one/mcp');
    await fn({ type: 'bridge/status' });
    mocks.getBridgeUrl.mockImplementation(async () => 'http://two/mcp');
    await fn({ type: 'bridge/status' });
    expect(mocks.constructed).toBe(2);
  });

  it('does not cache a client when the handshake fails', async () => {
    const fn = await loadBackground();
    mocks.initialize.mockRejectedValueOnce(new Error('down'));
    expect(await fn({ type: 'bridge/status' })).toMatchObject({ ok: false, error: 'down' });

    expect(await fn({ type: 'bridge/status' })).toMatchObject({ ok: true });
    expect(mocks.constructed).toBe(2);
  });
});
