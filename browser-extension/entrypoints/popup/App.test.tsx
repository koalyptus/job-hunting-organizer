import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BridgeState } from '@/src/hooks/useBridge';
import { useBridge } from '@/src/hooks/useBridge';
import App from './App';

vi.mock('@/src/hooks/useBridge', () => ({ useBridge: vi.fn() }));

/** Build a deterministic hook result for the popup. */
function bridgeState(overrides: Partial<BridgeState> = {}): BridgeState {
  return {
    status: {
      ok: true,
      url: 'http://127.0.0.1:7331/mcp',
      campaign: 'default',
    },
    campaigns: [
      { name: 'default', applicationCount: 2 },
      { name: 'freelance', applicationCount: 1 },
    ],
    entries: [],
    loading: false,
    refresh: async () => {},
    pickCampaign: async () => {},
    saveBridgeUrl: async () => {},
    ...overrides,
  };
}

describe('popup bridge state', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists the campaign names returned by the bridge, not dummy names', () => {
    vi.mocked(useBridge).mockReturnValue(bridgeState());

    const html = renderToStaticMarkup(<App />);

    expect(html).toContain('default');
    expect(html).toContain('freelance');
    expect(html).not.toContain('contract');
  });

  it('shows the configured bridge URL', () => {
    vi.mocked(useBridge).mockReturnValue(
      bridgeState({
        status: {
          ok: true,
          url: 'http://127.0.0.1:9000/mcp',
          campaign: 'default',
        },
      }),
    );

    const html = renderToStaticMarkup(<App />);

    expect(html).toContain('Bridge URL: http://127.0.0.1:9000/mcp');
  });

  it('shows an error instead of an empty campaign list when the bridge is unreachable', () => {
    vi.mocked(useBridge).mockReturnValue(
      bridgeState({
        status: {
          ok: false,
          url: 'http://127.0.0.1:7331/mcp',
          campaign: 'default',
          error: 'bridge not running',
        },
        campaigns: [],
      }),
    );

    const html = renderToStaticMarkup(<App />);

    expect(html).toContain('Bridge unreachable');
    expect(html).toContain('bridge not running');
    expect(html).not.toContain('<ul');
  });

  it('reports an empty campaign list explicitly when the bridge is reachable', () => {
    vi.mocked(useBridge).mockReturnValue(bridgeState({ campaigns: [] }));

    const html = renderToStaticMarkup(<App />);

    expect(html).toContain('No campaigns returned by the bridge.');
  });

  it('shows a loading state and disables Refresh while bridge data is loading', () => {
    vi.mocked(useBridge).mockReturnValue(bridgeState({ loading: true }));

    const html = renderToStaticMarkup(<App />);

    expect(html).toContain('Loading…');
    expect(html).toContain('disabled=""');
  });

  it('never renders stale campaign names when the bridge is unreachable', () => {
    vi.mocked(useBridge).mockReturnValue(
      bridgeState({
        status: {
          ok: false,
          url: 'http://127.0.0.1:7331/mcp',
          campaign: 'default',
          error: 'bridge not running',
        },
      }),
    );

    const html = renderToStaticMarkup(<App />);

    expect(html).not.toContain('freelance');
    expect(html).not.toContain('<ul');
  });
});
