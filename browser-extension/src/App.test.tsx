// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BridgeState } from '@/src/hooks/useBridge';
import { useBridge } from '@/src/hooks/useBridge';
import App from '../entrypoints/popup/App';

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
    ...overrides,
  };
}

const downState = bridgeState({
  status: {
    ok: false,
    url: 'http://127.0.0.1:7331/mcp',
    campaign: 'default',
    error: 'bridge not running',
  },
  campaigns: [],
});

describe('popup bridge state', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the campaign names returned by the bridge, not dummy names', () => {
    vi.mocked(useBridge).mockReturnValue(bridgeState());

    const html = renderToStaticMarkup(<App />);

    expect(html).toContain('default');
    expect(html).toContain('freelance');
    expect(html).not.toContain('contract');
  });

  it('shows a friendly message instead of the raw error when the bridge is unreachable', () => {
    vi.mocked(useBridge).mockReturnValue(downState);

    const html = renderToStaticMarkup(<App />);

    expect(html).toContain('The local bridge isn&#x27;t running.');
    expect(html).toContain('Bridge settings');
    expect(html).not.toContain('MCP server is not running.');
    expect(html).not.toContain('Bridge unreachable');
    expect(html).not.toContain('bridge not running');
    expect(html).not.toContain('<ul');
  });

  it('opens the settings page from the offline state', () => {
    const openOptionsPage = vi.fn();
    vi.stubGlobal('browser', { runtime: { openOptionsPage } });
    vi.mocked(useBridge).mockReturnValue(downState);

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /bridge settings/i }));

    expect(openOptionsPage).toHaveBeenCalledOnce();
  });

  it('reports an empty campaign list explicitly when the bridge is reachable', () => {
    vi.mocked(useBridge).mockReturnValue(bridgeState({ campaigns: [] }));

    const html = renderToStaticMarkup(<App />);

    expect(html).toContain('No campaigns returned by the bridge.');
  });

  it('shows a campaignsError from the bridge instead of an empty list when list_campaigns fails', () => {
    vi.mocked(useBridge).mockReturnValue(
      bridgeState({
        campaigns: [],
        campaignsError: 'list_campaigns failed',
      }),
    );

    const html = renderToStaticMarkup(<App />);

    expect(html).toContain('list_campaigns failed');
    expect(html).not.toContain('No campaigns returned by the bridge.');
  });

  it('shows a loading state and disables Refresh while bridge data is loading', () => {
    vi.mocked(useBridge).mockReturnValue(bridgeState({ loading: true }));

    const html = renderToStaticMarkup(<App />);

    expect(html).toContain('Loading…');
    expect(html).toContain('disabled=""');
  });

  it('never renders stale campaign names when the bridge is unreachable', () => {
    vi.mocked(useBridge).mockReturnValue(downState);

    const html = renderToStaticMarkup(<App />);

    expect(html).not.toContain('freelance');
    expect(html).not.toContain('<ul');
  });
});
