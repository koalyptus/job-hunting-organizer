// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBridgeSettings, type BridgeSettingsState } from '@/src/hooks/useBridgeSettings';
import { SettingsPage } from '../SettingsPage';

vi.mock('@/src/hooks/useBridgeSettings', () => ({ useBridgeSettings: vi.fn() }));

const bridgeSettings: BridgeSettingsState = {
  url: 'http://127.0.0.1:7331/mcp',
  reachable: true,
  campaigns: ['default', 'freelance'],
  campaign: 'default',
  campaignsError: undefined,
  loading: false,
  saveUrl: async () => {},
  switchCampaign: async () => {},
  refresh: async () => {},
};

function renderPage(overrides: Partial<typeof bridgeSettings> = {}) {
  vi.mocked(useBridgeSettings).mockReturnValue({ ...bridgeSettings, ...overrides });
  return render(<SettingsPage />);
}

function campaignSelect(): HTMLSelectElement {
  return screen.getByRole('combobox', { name: /campaign/i }) as HTMLSelectElement;
}

function saveButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: /save/i }) as HTMLButtonElement;
}

describe('SettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('wires the settings hook into the Bridge tab and the campaign picker', () => {
    renderPage();

    expect(screen.getByRole('tab', { name: 'Bridge' })).toBeTruthy();
    expect(screen.getByText('Settings')).toBeTruthy();
    expect(screen.getByText('The local bridge is running.')).toBeTruthy();
    expect(saveButton().disabled).toBe(false);
    expect((screen.getByLabelText(/bridge address/i) as HTMLInputElement).value).toBe(
      'http://127.0.0.1:7331/mcp',
    );
    expect(campaignSelect().value).toBe('default');
    expect(Array.from(campaignSelect().options).map((option) => option.value)).toEqual([
      'default',
      'freelance',
    ]);
  });

  it('asks the hook to switch when the user picks another campaign', async () => {
    const switchCampaign = vi.fn(async () => {});
    renderPage({ switchCampaign });

    fireEvent.change(campaignSelect(), { target: { value: 'freelance' } });

    expect(switchCampaign).toHaveBeenCalledWith('freelance');
  });

  it('shows the bridge error and disables the picker when the bridge is down', () => {
    renderPage({ reachable: false, campaigns: ['default'] });

    expect(
      screen.getByText("The local bridge isn't running, so campaigns can't be loaded."),
    ).toBeTruthy();
    expect(screen.getByText('The local bridge is offline, so saves are disabled.')).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    expect(campaignSelect().disabled).toBe(true);
  });

  it('retries the bridge from the offline banner', async () => {
    const refresh = vi.fn(async () => {});
    renderPage({ reachable: false, refresh });

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(refresh).toHaveBeenCalledOnce();
  });

  it('shows the campaign list error when the bridge is up but the list failed', () => {
    renderPage({ campaigns: [], campaignsError: 'Could not read campaigns.' });

    expect(screen.getByText('Could not read campaigns.')).toBeTruthy();
    expect(screen.queryByText('No campaigns returned by the bridge.')).toBeNull();
  });

  it('shows the empty state when the bridge is up and returned no campaigns', () => {
    renderPage({ campaigns: [] });

    expect(screen.getByText('No campaigns returned by the bridge.')).toBeTruthy();
    expect(campaignSelect().disabled).toBe(true);
  });

  it('keeps the picker disabled while the bridge is still loading', () => {
    renderPage({ reachable: null, campaigns: [], loading: true });

    expect(campaignSelect().disabled).toBe(true);
    expect(
      screen.queryByText("The local bridge isn't running, so campaigns can't be loaded."),
    ).toBeNull();
    expect(screen.queryByText('No campaigns returned by the bridge.')).toBeNull();
  });

  it('disables the picker while a reload is in flight even though the bridge is up', () => {
    renderPage({ reachable: true, loading: true });

    expect(campaignSelect().disabled).toBe(true);
  });

  it('shows the error when the bridge refuses the switch', async () => {
    const switchCampaign = vi.fn(async () => {
      throw new Error('Unknown campaign');
    });
    renderPage({ switchCampaign });

    fireEvent.change(campaignSelect(), { target: { value: 'freelance' } });

    expect(await screen.findByText('Unknown campaign')).toBeTruthy();
  });

  it('falls back to a generic message when the switch fails without an Error', async () => {
    const switchCampaign = vi.fn(async () => {
      throw 'Unknown campaign';
    });
    renderPage({ switchCampaign });

    fireEvent.change(campaignSelect(), { target: { value: 'freelance' } });

    expect(await screen.findByText('Could not switch campaign.')).toBeTruthy();
  });
});
