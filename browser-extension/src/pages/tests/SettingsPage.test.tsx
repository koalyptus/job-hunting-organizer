// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useBridgeSettings } from '@/src/hooks/useBridgeSettings';
import { SettingsPage } from '../SettingsPage';

vi.mock('@/src/hooks/useBridgeSettings', () => ({ useBridgeSettings: vi.fn() }));

describe('SettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('wires the settings hook into the Bridge tab', () => {
    vi.mocked(useBridgeSettings).mockReturnValue({
      url: 'http://127.0.0.1:7331/mcp',
      reachable: true,
      saveUrl: async () => {},
      refresh: async () => {},
    });

    render(<SettingsPage />);

    expect(screen.getByRole('tab', { name: 'Bridge' })).toBeTruthy();
    expect(screen.getByText('Settings')).toBeTruthy();
    expect(screen.getByText('The local bridge is running.')).toBeTruthy();
    expect((screen.getByLabelText(/bridge address/i) as HTMLInputElement).value).toBe(
      'http://127.0.0.1:7331/mcp',
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Bridge' }));
    expect((screen.getByLabelText(/bridge address/i) as HTMLInputElement).value).toBe(
      'http://127.0.0.1:7331/mcp',
    );
  });
});
