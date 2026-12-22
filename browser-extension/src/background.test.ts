// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BRIDGE_URL_ERROR } from '@/src/bridge/settings';

const mocks = vi.hoisted(() => ({
  constructed: 0,
  initialize: vi.fn(async () => {}),
  listTools: vi.fn(async () => [] as unknown[]),
  callTool: vi.fn(async () => ({ isError: false, text: [] as string[] })),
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

const store = new Map<string, string>();
let failSet = false;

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
    storage: {
      local: {
        get: async (keys: string | string[]) => {
          const list = Array.isArray(keys) ? keys : [keys];
          const out: Record<string, string> = {};
          for (const key of list) {
            if (store.has(key)) out[key] = store.get(key) as string;
          }
          return out;
        },
        set: async (items: Record<string, string>) => {
          if (failSet) throw new Error('storage full');
          for (const [key, value] of Object.entries(items)) store.set(key, value);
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
    store.clear();
    store.set('bridgeUrl', 'http://bridge/mcp');
    store.set('campaign', 'default');
    failSet = false;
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
    const fn = await loadBackground();
    mocks.callTool.mockResolvedValue({ isError: true, text: ['nope'] });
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

  it('persists setting changes', async () => {
    const fn = await loadBackground();
    expect(await fn({ type: 'bridge/setBridgeUrl', url: 'http://127.0.0.1:7332/mcp' })).toEqual({
      type: 'bridge/setting',
      ok: true,
    });
    expect(store.get('bridgeUrl')).toBe('http://127.0.0.1:7332/mcp');

    expect(await fn({ type: 'bridge/setCampaign', campaign: 'freelance' })).toEqual({
      type: 'bridge/setting',
      ok: true,
    });
    expect(store.get('campaign')).toBe('freelance');
  });

  it('returns bridge/error when saving the bridge URL rejects', async () => {
    failSet = true;
    const fn = await loadBackground();
    expect(await fn({ type: 'bridge/setBridgeUrl', url: 'http://127.0.0.1:7332/mcp' })).toEqual({
      type: 'bridge/error',
      ok: false,
      error: 'storage full',
    });
    expect(store.get('bridgeUrl')).toBe('http://bridge/mcp');
  });

  it('refuses a non-loopback bridge URL before storing it', async () => {
    const fn = await loadBackground();
    expect(await fn({ type: 'bridge/setBridgeUrl', url: 'http://example.com/mcp' })).toEqual({
      type: 'bridge/error',
      ok: false,
      error: BRIDGE_URL_ERROR,
    });
    expect(store.get('bridgeUrl')).toBe('http://bridge/mcp');
  });

  it('refuses a blank bridge URL before storing it', async () => {
    const fn = await loadBackground();
    expect(await fn({ type: 'bridge/setBridgeUrl', url: '   ' })).toEqual({
      type: 'bridge/error',
      ok: false,
      error: BRIDGE_URL_ERROR,
    });
    expect(store.get('bridgeUrl')).toBe('http://bridge/mcp');
  });

  it('returns bridge/error when setting the campaign rejects', async () => {
    failSet = true;
    const fn = await loadBackground();
    expect(await fn({ type: 'bridge/setCampaign', campaign: 'freelance' })).toEqual({
      type: 'bridge/error',
      ok: false,
      error: 'storage full',
    });
    expect(store.get('campaign')).toBe('default');
  });

  it('creates a campaign, returns its name and refreshes the list', async () => {
    const fn = await loadBackground();
    mocks.callTool
      .mockResolvedValueOnce(okResult(JSON.stringify({ campaign: 'freelance', created: true })))
      .mockResolvedValueOnce(
        okResult(JSON.stringify({ campaigns: [{ name: 'default' }, { name: 'freelance' }] })),
      );

    expect(await fn({ type: 'bridge/createCampaign', campaign: 'freelance' })).toEqual({
      type: 'bridge/createCampaign',
      ok: true,
      campaign: 'freelance',
      campaigns: [{ name: 'default' }, { name: 'freelance' }],
    });
    expect(mocks.callTool).toHaveBeenCalledWith('create_campaign', { campaign: 'freelance' });
    // Creating a campaign must not silently switch what the extension is showing.
    expect(store.get('campaign')).toBe('default');
  });

  it('falls back to the requested name when the backend omits it', async () => {
    const fn = await loadBackground();
    mocks.callTool
      .mockResolvedValueOnce(okResult(JSON.stringify({ created: true })))
      .mockResolvedValueOnce(okResult(JSON.stringify({ campaigns: [{ name: 'freelance' }] })));

    expect(await fn({ type: 'bridge/createCampaign', campaign: 'freelance' })).toEqual({
      type: 'bridge/createCampaign',
      ok: true,
      campaign: 'freelance',
      campaigns: [{ name: 'freelance' }],
    });
  });

  it('surfaces a create MCP error without switching the active campaign', async () => {
    const fn = await loadBackground();
    mocks.callTool.mockResolvedValue({
      isError: true,
      text: ['Create campaign error: campaign "freelance" already exists'],
    });

    expect(await fn({ type: 'bridge/createCampaign', campaign: 'freelance' })).toEqual({
      type: 'bridge/createCampaign',
      ok: false,
      error: 'Create campaign error: campaign "freelance" already exists',
    });
    expect(store.get('campaign')).toBe('default');
  });

  it('still reports success when the post-create list refresh fails', async () => {
    const fn = await loadBackground();
    mocks.callTool
      .mockResolvedValueOnce(okResult(JSON.stringify({ campaign: 'freelance', created: true })))
      .mockResolvedValueOnce({ isError: true, text: ['list_campaigns failed'] });

    expect(await fn({ type: 'bridge/createCampaign', campaign: 'freelance' })).toEqual({
      type: 'bridge/createCampaign',
      ok: true,
      campaign: 'freelance',
    });
    expect(store.get('campaign')).toBe('default');
  });

  it('renames the active campaign, stores the new name and refreshes the list', async () => {
    const fn = await loadBackground();
    mocks.callTool
      .mockResolvedValueOnce(
        okResult(JSON.stringify({ from: 'default', to: 'new', renamed: true })),
      )
      .mockResolvedValueOnce(
        okResult(JSON.stringify({ campaigns: [{ name: 'new' }, { name: 'other' }] })),
      );

    expect(await fn({ type: 'bridge/renameCampaign', from: 'default', to: 'new' })).toEqual({
      type: 'bridge/renameCampaign',
      ok: true,
      from: 'default',
      to: 'new',
      campaigns: [{ name: 'new' }, { name: 'other' }],
    });
    expect(mocks.callTool).toHaveBeenCalledWith('rename_campaign', { from: 'default', to: 'new' });
    expect(store.get('campaign')).toBe('new');
  });

  it('refuses a rename whose source is not the active campaign', async () => {
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/renameCampaign', from: 'other', to: 'new' })).toEqual({
      type: 'bridge/renameCampaign',
      ok: false,
      error: 'the extension\'s active campaign is "default", not "other"',
    });
    expect(mocks.callTool).not.toHaveBeenCalled();
    expect(store.get('campaign')).toBe('default');
  });

  it('surfaces a rename MCP error without touching the stored campaign', async () => {
    const fn = await loadBackground();
    store.set('campaign', 'ghost');
    mocks.callTool.mockResolvedValue({
      isError: true,
      text: ['Rename campaign error: campaign "ghost" not found'],
    });

    expect(await fn({ type: 'bridge/renameCampaign', from: 'ghost', to: 'new' })).toEqual({
      type: 'bridge/renameCampaign',
      ok: false,
      error: 'Rename campaign error: campaign "ghost" not found',
    });
    expect(mocks.callTool).toHaveBeenCalledWith('rename_campaign', { from: 'ghost', to: 'new' });
    expect(store.get('campaign')).toBe('ghost');
  });

  it('reports that the rename completed when the storage update fails', async () => {
    const fn = await loadBackground();
    mocks.callTool.mockResolvedValueOnce(
      okResult(JSON.stringify({ from: 'default', to: 'new', renamed: true })),
    );
    failSet = true;

    expect(await fn({ type: 'bridge/renameCampaign', from: 'default', to: 'new' })).toEqual({
      type: 'bridge/renameCampaign',
      ok: false,
      error:
        'renamed to "new" but the extension\'s active campaign could not be updated: storage full',
    });
    expect(mocks.callTool).toHaveBeenCalledWith('rename_campaign', { from: 'default', to: 'new' });
  });

  it('still reports success when the post-rename list refresh fails', async () => {
    const fn = await loadBackground();
    mocks.callTool
      .mockResolvedValueOnce(
        okResult(JSON.stringify({ from: 'default', to: 'new', renamed: true })),
      )
      .mockResolvedValueOnce({ isError: true, text: ['list_campaigns failed'] });

    expect(await fn({ type: 'bridge/renameCampaign', from: 'default', to: 'new' })).toEqual({
      type: 'bridge/renameCampaign',
      ok: true,
      from: 'default',
      to: 'new',
    });
    expect(store.get('campaign')).toBe('new');
  });

  it('removes a non-active campaign with the last-campaign guard and refreshes the list', async () => {
    const fn = await loadBackground();
    mocks.callTool
      .mockResolvedValueOnce(okResult(JSON.stringify({ campaign: 'freelance', removed: true })))
      .mockResolvedValueOnce(okResult(JSON.stringify({ campaigns: [{ name: 'default' }] })));

    expect(await fn({ type: 'bridge/removeCampaign', campaign: 'freelance' })).toEqual({
      type: 'bridge/removeCampaign',
      ok: true,
      campaign: 'freelance',
      campaigns: [{ name: 'default' }],
    });
    expect(mocks.callTool).toHaveBeenCalledWith('remove_campaign', {
      campaign: 'freelance',
      confirm: true,
      preventLastCampaign: true,
    });
    expect(store.get('campaign')).toBe('default');
  });

  it('refuses to remove the active campaign without calling the backend', async () => {
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/removeCampaign', campaign: 'default' })).toEqual({
      type: 'bridge/removeCampaign',
      ok: false,
      error: 'refusing to remove the active campaign "default"; switch to another campaign first',
    });
    expect(mocks.callTool).not.toHaveBeenCalled();
    expect(store.get('campaign')).toBe('default');
  });

  it('forwards a backend last-campaign refusal without touching the stored campaign', async () => {
    const fn = await loadBackground();
    store.set('campaign', 'other');
    mocks.callTool.mockResolvedValue({
      isError: true,
      text: [
        'Remove campaign error: refusing to remove the last campaign "default"; there is no other campaign to switch to',
      ],
    });

    expect(await fn({ type: 'bridge/removeCampaign', campaign: 'default' })).toEqual({
      type: 'bridge/removeCampaign',
      ok: false,
      error:
        'Remove campaign error: refusing to remove the last campaign "default"; there is no other campaign to switch to',
    });
    expect(store.get('campaign')).toBe('other');
  });

  it('forwards a backend not-found error without touching the stored campaign', async () => {
    const fn = await loadBackground();
    mocks.callTool.mockResolvedValue({
      isError: true,
      text: ['Remove campaign error: campaign "ghost" not found'],
    });

    expect(await fn({ type: 'bridge/removeCampaign', campaign: 'ghost' })).toEqual({
      type: 'bridge/removeCampaign',
      ok: false,
      error: 'Remove campaign error: campaign "ghost" not found',
    });
    expect(store.get('campaign')).toBe('default');
  });

  it('still reports success when the post-removal list refresh fails', async () => {
    const fn = await loadBackground();
    mocks.callTool
      .mockResolvedValueOnce(okResult(JSON.stringify({ campaign: 'freelance', removed: true })))
      .mockResolvedValueOnce({ isError: true, text: ['list_campaigns failed'] });

    expect(await fn({ type: 'bridge/removeCampaign', campaign: 'freelance' })).toEqual({
      type: 'bridge/removeCampaign',
      ok: true,
      campaign: 'freelance',
    });
    expect(store.get('campaign')).toBe('default');
  });

  it('serializes a switch that arrives while a rename is in flight', async () => {
    const fn = await loadBackground();

    let releaseRename: () => void = () => {};
    const renameGate = new Promise<void>((resolve) => {
      releaseRename = resolve;
    });
    mocks.callTool
      .mockReturnValueOnce(
        renameGate.then(() =>
          okResult(JSON.stringify({ from: 'default', to: 'new', renamed: true })),
        ),
      )
      .mockResolvedValueOnce(okResult(JSON.stringify({ campaigns: [{ name: 'new' }] })));

    const rename = fn({ type: 'bridge/renameCampaign', from: 'default', to: 'new' });
    const switchCampaign = fn({ type: 'bridge/setCampaign', campaign: 'other' });

    releaseRename();

    expect(await switchCampaign).toEqual({ type: 'bridge/setting', ok: true });
    expect(await rename).toEqual({
      type: 'bridge/renameCampaign',
      ok: true,
      from: 'default',
      to: 'new',
      campaigns: [{ name: 'new' }],
    });
    expect(store.get('campaign')).toBe('other');
  });

  it('queues a config save behind an in-flight rename', async () => {
    const fn = await loadBackground();

    let releaseSave: () => void = () => {};
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    mocks.callTool
      .mockReturnValueOnce(saveGate.then(() => okResult('{}'))) // update_campaign_config
      .mockResolvedValueOnce(
        okResult(JSON.stringify({ from: 'default', to: 'new', renamed: true })),
      ) // rename_campaign
      .mockResolvedValueOnce(okResult(JSON.stringify({ campaigns: [{ name: 'new' }] }))); // list_campaigns

    const save = fn({
      type: 'bridge/setCampaignConfig',
      patch: { knowledgeBase: { dir: '/kb/notes', maxChars: 1000, sources: [] } },
    });
    const rename = fn({ type: 'bridge/renameCampaign', from: 'default', to: 'new' });

    // The save holds its MCP call, so a queued rename must not start yet.
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(mocks.callTool).toHaveBeenCalledTimes(1);
    expect(mocks.callTool).toHaveBeenNthCalledWith(
      1,
      'update_campaign_config',
      expect.objectContaining({ campaign: 'default' }),
    );

    releaseSave();

    expect(await save).toEqual({ type: 'bridge/setting', ok: true });
    expect(await rename).toEqual({
      type: 'bridge/renameCampaign',
      ok: true,
      from: 'default',
      to: 'new',
      campaigns: [{ name: 'new' }],
    });
    expect(store.get('campaign')).toBe('new');
  });

  it('serializes a removal that arrives while a switch is in flight', async () => {
    const fn = await loadBackground();

    let releaseRemoval: () => void = () => {};
    const removalGate = new Promise<void>((resolve) => {
      releaseRemoval = resolve;
    });
    mocks.callTool
      .mockReturnValueOnce(
        removalGate.then(() => okResult(JSON.stringify({ campaign: 'freelance', removed: true }))),
      )
      .mockResolvedValueOnce(okResult(JSON.stringify({ campaigns: [{ name: 'default' }] })));

    const removal = fn({ type: 'bridge/removeCampaign', campaign: 'freelance' });
    const switchCampaign = fn({ type: 'bridge/setCampaign', campaign: 'other' });

    let switchSettled = false;
    void switchCampaign.then(() => {
      switchSettled = true;
    });

    // The switch is queued behind the removal, so it must not complete while
    // the removal is still waiting on the bridge.
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(switchSettled).toBe(false);

    releaseRemoval();

    expect(await removal).toEqual({
      type: 'bridge/removeCampaign',
      ok: true,
      campaign: 'freelance',
      campaigns: [{ name: 'default' }],
    });
    expect(await switchCampaign).toEqual({ type: 'bridge/setting', ok: true });
    expect(store.get('campaign')).toBe('other');
  });

  it('reads the campaign sources', async () => {
    mocks.callTool.mockResolvedValue(
      okResult(
        JSON.stringify({
          cv: { path: '/cv/resume.pdf' },
          linkedin: { url: 'https://www.linkedin.com/in/octocat' },
          applied: { dir: '/applications' },
        }),
      ),
    );
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/campaignConfig' })).toEqual({
      type: 'bridge/campaignConfig',
      ok: true,
      cvPath: '/cv/resume.pdf',
      linkedinUrl: 'https://www.linkedin.com/in/octocat',
      knowledgeBase: { dir: '', maxChars: '', sources: [] },
    });
    expect(mocks.callTool).toHaveBeenCalledWith('read_campaign_config', { campaign: 'default' });
  });

  it('returns bridge/error when the campaign config read fails', async () => {
    mocks.callTool.mockResolvedValue({ isError: true, text: ['boom'] });
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/campaignConfig' })).toEqual({
      type: 'bridge/campaignConfig',
      ok: false,
      error: 'boom',
    });
  });

  it('returns bridge/error for a non-object campaign config payload', async () => {
    mocks.callTool.mockResolvedValue(okResult('not json'));
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/campaignConfig' })).toEqual({
      type: 'bridge/campaignConfig',
      ok: false,
      error: 'Failed to read campaign config.',
    });
  });

  it('degrades missing campaign sections to empty strings', async () => {
    mocks.callTool.mockResolvedValue(okResult(JSON.stringify({})));
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/campaignConfig' })).toEqual({
      type: 'bridge/campaignConfig',
      ok: true,
      cvPath: '',
      linkedinUrl: '',
      knowledgeBase: { dir: '', maxChars: '', sources: [] },
    });
  });

  it('reads the knowledge base section of the campaign config', async () => {
    mocks.callTool.mockResolvedValue(
      okResult(
        JSON.stringify({
          cv: { path: '/cv.pdf' },
          linkedin: { url: '' },
          knowledgeBase: {
            dir: '/kb/notes',
            maxChars: 50000,
            sources: ['/kb/a.md', '/kb/b'],
          },
        }),
      ),
    );
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/campaignConfig' })).toEqual({
      type: 'bridge/campaignConfig',
      ok: true,
      cvPath: '/cv.pdf',
      linkedinUrl: '',
      knowledgeBase: {
        dir: '/kb/notes',
        maxChars: '50000',
        sources: ['/kb/a.md', '/kb/b'],
      },
    });
  });

  it('saves a campaign config patch through update_campaign_config', async () => {
    const fn = await loadBackground();
    const patch = { cv: { path: '/cv/new.pdf' }, linkedin: { url: 'https://lnkd.in/y' } };

    expect(await fn({ type: 'bridge/setCampaignConfig', patch })).toEqual({
      type: 'bridge/setting',
      ok: true,
    });
    expect(mocks.callTool).toHaveBeenCalledWith('update_campaign_config', {
      campaign: 'default',
      patch,
    });
  });

  it('saves a knowledge base patch through update_campaign_config', async () => {
    const fn = await loadBackground();
    const patch = { knowledgeBase: { dir: '/kb/new', sources: ['/kb/new/a.md'] } };

    expect(await fn({ type: 'bridge/setCampaignConfig', patch })).toEqual({
      type: 'bridge/setting',
      ok: true,
    });
    expect(mocks.callTool).toHaveBeenCalledWith('update_campaign_config', {
      campaign: 'default',
      patch,
    });
  });

  it('returns bridge/error when the campaign config save rejects', async () => {
    mocks.callTool.mockRejectedValue(new Error('config locked'));
    const fn = await loadBackground();

    expect(
      await fn({
        type: 'bridge/setCampaignConfig',
        patch: { cv: { path: '/x.pdf' }, linkedin: { url: '' } },
      }),
    ).toEqual({ type: 'bridge/error', ok: false, error: 'config locked' });
  });

  it('reads the LLM list through read_config without API keys', async () => {
    mocks.callTool.mockResolvedValue(
      okResult(
        JSON.stringify({
          llm: [
            {
              baseUrl: 'http://one:11434/v1',
              apiKey: 'first-secret',
              model: 'one-model',
              timeoutMs: 60_000,
              tags: ['user=jho'],
            },
            {
              baseUrl: 'http://two:11434/v1',
              apiKey: 'second-secret',
              model: 'two-model',
              timeoutMs: 60_000,
            },
          ],
        }),
      ),
    );
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/globalLlmConfig' })).toEqual({
      type: 'bridge/globalLlmConfig',
      ok: true,
      llm: [
        {
          baseUrl: 'http://one:11434/v1',
          model: 'one-model',
          timeoutMs: 60_000,
          tags: ['user=jho'],
          hasApiKey: true,
        },
        {
          baseUrl: 'http://two:11434/v1',
          model: 'two-model',
          timeoutMs: 60_000,
          tags: [],
          hasApiKey: true,
        },
      ],
    });
    expect(mocks.callTool).toHaveBeenCalledWith('read_config', {});
  });

  it('returns bridge/error when the LLM read payload has no list', async () => {
    mocks.callTool.mockResolvedValue(okResult(JSON.stringify({ github: { user: 'octocat' } })));
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/globalLlmConfig' })).toEqual({
      type: 'bridge/globalLlmConfig',
      ok: false,
      error: 'Failed to read LLM settings.',
    });
  });

  it('returns bridge/error when the LLM read tool fails', async () => {
    mocks.callTool.mockResolvedValue({ isError: true, text: ['boom'] });
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/globalLlmConfig' })).toEqual({
      type: 'bridge/globalLlmConfig',
      ok: false,
      error: 'boom',
    });
  });

  it('saves an LLM list patch through update_config', async () => {
    const fn = await loadBackground();
    const llm = [{ previousIndex: 0, model: 'new-model' }];

    expect(await fn({ type: 'bridge/setGlobalLlm', llm })).toEqual({
      type: 'bridge/setting',
      ok: true,
    });
    expect(mocks.callTool).toHaveBeenCalledWith('update_config', { patch: { llm } });
  });

  it('returns bridge/error when the LLM save rejects', async () => {
    mocks.callTool.mockRejectedValue(new Error('config locked'));
    const fn = await loadBackground();

    expect(
      await fn({ type: 'bridge/setGlobalLlm', llm: [{ previousIndex: 0, model: 'new' }] }),
    ).toEqual({ type: 'bridge/error', ok: false, error: 'config locked' });
  });

  it('rejects a setGlobalLlm message whose llm is not an array', async () => {
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/setGlobalLlm', llm: 'nope' })).toEqual({
      type: 'bridge/error',
      ok: false,
      error: 'invalid bridge message',
    });
  });

  it('reads github settings through read_config without the token', async () => {
    mocks.callTool.mockResolvedValue(
      okResult(
        JSON.stringify({
          github: {
            user: 'octocat',
            token: '*** (set GITHUB_TOKEN)',
            repos: ['octocat/repo'],
          },
        }),
      ),
    );
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/globalGithubConfig' })).toEqual({
      type: 'bridge/globalGithubConfig',
      ok: true,
      user: 'octocat',
      repos: ['octocat/repo'],
      hasToken: true,
    });
    expect(mocks.callTool).toHaveBeenCalledWith('read_config', {});
  });

  it('reports an empty github token as unset', async () => {
    mocks.callTool.mockResolvedValue(
      okResult(JSON.stringify({ github: { user: 'octocat', token: '', repos: [] } })),
    );
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/globalGithubConfig' })).toEqual({
      type: 'bridge/globalGithubConfig',
      ok: true,
      user: 'octocat',
      repos: [],
      hasToken: false,
    });
  });

  it('returns bridge/error when the github read payload is not an object', async () => {
    mocks.callTool.mockResolvedValue(okResult('nope'));
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/globalGithubConfig' })).toEqual({
      type: 'bridge/globalGithubConfig',
      ok: false,
      error: 'Failed to read GitHub settings.',
    });
  });

  it('returns bridge/error when the github read tool fails', async () => {
    mocks.callTool.mockResolvedValue({ isError: true, text: ['boom'] });
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/globalGithubConfig' })).toEqual({
      type: 'bridge/globalGithubConfig',
      ok: false,
      error: 'boom',
    });
  });

  it('saves a github patch through update_config', async () => {
    const fn = await loadBackground();
    const patch = { github: { user: 'new-user', repos: ['new/repo'] } };

    expect(await fn({ type: 'bridge/setGlobalGithub', patch })).toEqual({
      type: 'bridge/setting',
      ok: true,
    });
    expect(mocks.callTool).toHaveBeenCalledWith('update_config', { patch });
  });

  it('returns bridge/error when the github save rejects', async () => {
    mocks.callTool.mockRejectedValue(new Error('config locked'));
    const fn = await loadBackground();

    expect(
      await fn({
        type: 'bridge/setGlobalGithub',
        patch: { github: { user: 'octocat', repos: [] } },
      }),
    ).toEqual({ type: 'bridge/error', ok: false, error: 'config locked' });
  });

  it('rejects a setGlobalGithub message whose patch is invalid', async () => {
    const fn = await loadBackground();

    expect(
      await fn({
        type: 'bridge/setGlobalGithub',
        patch: { github: { user: 'octocat', repos: 'nope' } },
      }),
    ).toEqual({ type: 'bridge/error', ok: false, error: 'invalid bridge message' });
  });

  describe('general settings bridge', () => {
    const generalConfig = {
      logging: {
        level: 'warn',
        file: '/tmp/jho.log',
        disableFileLogging: true,
        redactPaths: ['*.token'],
      },
      fetch: { timeoutMs: 60_000 },
    };

    const generalPatch = {
      logging: {
        level: 'info',
        file: '',
        disableFileLogging: false,
        redactPaths: ['*.token'],
      },
      fetch: { timeoutMs: 30_000 },
    };

    it('reads general settings through read_config', async () => {
      mocks.callTool.mockResolvedValue(okResult(JSON.stringify(generalConfig)));
      const fn = await loadBackground();

      expect(await fn({ type: 'bridge/globalGeneralConfig' })).toEqual({
        type: 'bridge/globalGeneralConfig',
        ok: true,
        level: 'warn',
        file: '/tmp/jho.log',
        disableFileLogging: true,
        redactPaths: ['*.token'],
        timeoutMs: 60_000,
      });
      expect(mocks.callTool).toHaveBeenCalledWith('read_config', {});
    });

    it('returns an error when the general read payload is not usable', async () => {
      mocks.callTool.mockResolvedValue(
        okResult(JSON.stringify({ logging: 'nope', fetch: { timeoutMs: 30_000 } })),
      );
      const fn = await loadBackground();

      expect(await fn({ type: 'bridge/globalGeneralConfig' })).toEqual({
        type: 'bridge/globalGeneralConfig',
        ok: false,
        error: 'Failed to read general settings.',
      });
    });

    it('returns bridge/error when the general read tool fails', async () => {
      mocks.callTool.mockResolvedValue({ isError: true, text: ['boom'] });
      const fn = await loadBackground();

      expect(await fn({ type: 'bridge/globalGeneralConfig' })).toEqual({
        type: 'bridge/globalGeneralConfig',
        ok: false,
        error: 'boom',
      });
    });

    it('saves a general patch through update_config', async () => {
      const fn = await loadBackground();

      expect(await fn({ type: 'bridge/setGlobalGeneral', patch: generalPatch })).toEqual({
        type: 'bridge/setting',
        ok: true,
      });
      expect(mocks.callTool).toHaveBeenCalledWith('update_config', { patch: generalPatch });
    });

    it('returns bridge/error when the general save rejects', async () => {
      mocks.callTool.mockRejectedValue(new Error('config locked'));
      const fn = await loadBackground();

      expect(await fn({ type: 'bridge/setGlobalGeneral', patch: generalPatch })).toEqual({
        type: 'bridge/error',
        ok: false,
        error: 'config locked',
      });
    });

    it('rejects a setGlobalGeneral message whose patch is invalid', async () => {
      const fn = await loadBackground();

      expect(
        await fn({
          type: 'bridge/setGlobalGeneral',
          patch: {
            logging: {
              level: 'info',
              file: '',
              disableFileLogging: false,
              redactPaths: [],
            },
            fetch: { timeoutMs: '30000' },
          },
        }),
      ).toEqual({ type: 'bridge/error', ok: false, error: 'invalid bridge message' });
    });

    it('rejects a setGlobalGeneral message whose sections are not objects', async () => {
      const fn = await loadBackground();
      const validLogging = {
        level: 'info',
        file: '',
        disableFileLogging: false,
        redactPaths: [],
      };

      expect(await fn({ type: 'bridge/setGlobalGeneral', patch: null })).toEqual({
        type: 'bridge/error',
        ok: false,
        error: 'invalid bridge message',
      });
      expect(
        await fn({
          type: 'bridge/setGlobalGeneral',
          patch: { logging: 'nope', fetch: { timeoutMs: 30_000 } },
        }),
      ).toEqual({ type: 'bridge/error', ok: false, error: 'invalid bridge message' });
      expect(
        await fn({
          type: 'bridge/setGlobalGeneral',
          patch: { logging: validLogging, fetch: [] },
        }),
      ).toEqual({ type: 'bridge/error', ok: false, error: 'invalid bridge message' });
    });

    it('rejects a setGlobalGeneral patch with extra top-level keys', async () => {
      const fn = await loadBackground();

      expect(
        await fn({
          type: 'bridge/setGlobalGeneral',
          patch: { ...generalPatch, dataRoot: '/tmp/evil' },
        }),
      ).toEqual({ type: 'bridge/error', ok: false, error: 'invalid bridge message' });

      expect(
        await fn({
          type: 'bridge/setGlobalGeneral',
          patch: {
            ...generalPatch,
            llm: [],
            github: { user: 'x', repos: [], hasToken: false },
          },
        }),
      ).toEqual({ type: 'bridge/error', ok: false, error: 'invalid bridge message' });

      expect(mocks.callTool).not.toHaveBeenCalledWith(
        'update_config',
        expect.objectContaining({ patch: expect.objectContaining({ dataRoot: '/tmp/evil' }) }),
      );
    });

    it('rejects a setGlobalGeneral patch with extra keys inside logging or fetch', async () => {
      const fn = await loadBackground();

      expect(
        await fn({
          type: 'bridge/setGlobalGeneral',
          patch: {
            ...generalPatch,
            logging: { ...generalPatch.logging, evil: 1 },
          },
        }),
      ).toEqual({ type: 'bridge/error', ok: false, error: 'invalid bridge message' });

      expect(
        await fn({
          type: 'bridge/setGlobalGeneral',
          patch: {
            ...generalPatch,
            fetch: { ...generalPatch.fetch, evil: 1 },
          },
        }),
      ).toEqual({ type: 'bridge/error', ok: false, error: 'invalid bridge message' });

      expect(mocks.callTool).not.toHaveBeenCalledWith(
        'update_config',
        expect.objectContaining({
          patch: expect.objectContaining({
            logging: expect.objectContaining({ evil: 1 }),
          }),
        }),
      );
    });
  });

  it('tests an LLM entry with the stored key', async () => {
    mocks.callTool.mockResolvedValue(okResult(JSON.stringify({ ok: true, model: 'gpt' })));
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/testLlm', index: 0 })).toEqual({
      type: 'bridge/testLlm',
      ok: true,
      result: { ok: true, model: 'gpt' },
    });
    expect(mocks.callTool).toHaveBeenCalledWith('test_llm', { index: 0 });
  });

  it('tests overrides without an index', async () => {
    mocks.callTool.mockResolvedValue(okResult(JSON.stringify({ ok: true, model: 'gpt' })));
    const fn = await loadBackground();

    expect(
      await fn({ type: 'bridge/testLlm', baseUrl: 'http://new:11434/v1', model: 'new-model' }),
    ).toEqual({ type: 'bridge/testLlm', ok: true, result: { ok: true, model: 'gpt' } });
    expect(mocks.callTool).toHaveBeenCalledWith('test_llm', {
      baseUrl: 'http://new:11434/v1',
      model: 'new-model',
    });
  });

  it('tests an LLM entry with overrides and passes the result through', async () => {
    mocks.callTool.mockResolvedValue(
      okResult(JSON.stringify({ ok: false, error: 'bad key', durationMs: 5 })),
    );
    const fn = await loadBackground();

    expect(
      await fn({
        type: 'bridge/testLlm',
        index: 0,
        baseUrl: 'http://new:11434/v1',
        model: 'new-model',
        timeoutMs: 45_000,
        apiKey: 'sk-new',
      }),
    ).toEqual({
      type: 'bridge/testLlm',
      ok: true,
      result: { ok: false, error: 'bad key', durationMs: 5 },
    });
    expect(mocks.callTool).toHaveBeenCalledWith('test_llm', {
      index: 0,
      baseUrl: 'http://new:11434/v1',
      model: 'new-model',
      timeoutMs: 45_000,
      apiKey: 'sk-new',
    });
  });

  it('returns a generic error when the test tool replies with a number', async () => {
    mocks.callTool.mockResolvedValue(okResult('42'));
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/testLlm', index: 0 })).toEqual({
      type: 'bridge/testLlm',
      ok: false,
      error: 'Failed to test the LLM connection.',
    });
  });

  it('returns a generic error when the test tool replies with null', async () => {
    mocks.callTool.mockResolvedValue(okResult('null'));
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/testLlm', index: 0 })).toEqual({
      type: 'bridge/testLlm',
      ok: false,
      error: 'Failed to test the LLM connection.',
    });
  });

  it('returns a generic error when the test tool replies without ok', async () => {
    mocks.callTool.mockResolvedValue(okResult('{}'));
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/testLlm', index: 0 })).toEqual({
      type: 'bridge/testLlm',
      ok: false,
      error: 'Failed to test the LLM connection.',
    });
  });

  it('returns bridge/error when the test tool rejects', async () => {
    mocks.callTool.mockRejectedValue(new Error('config locked'));
    const fn = await loadBackground();

    expect(await fn({ type: 'bridge/testLlm', index: 0 })).toEqual({
      type: 'bridge/testLlm',
      ok: false,
      error: 'config locked',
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
    store.set('bridgeUrl', 'http://one/mcp');
    await fn({ type: 'bridge/status' });
    store.set('bridgeUrl', 'http://two/mcp');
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
