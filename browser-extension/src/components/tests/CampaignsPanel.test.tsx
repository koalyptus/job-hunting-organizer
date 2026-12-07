// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CampaignsPanel } from '../CampaignsPanel';

const okStatus = { ok: true, url: 'http://x/mcp', campaign: 'default' };
const downStatus = { ok: false, url: 'http://x/mcp', campaign: 'default', error: 'down' };
const campaigns = [{ name: 'default', applicationCount: 1 }];

function renderPanel(overrides: Partial<Parameters<typeof CampaignsPanel>[0]> = {}) {
  const onRefresh = vi.fn(async () => {});
  const utils = render(
    <CampaignsPanel
      status={okStatus}
      campaigns={campaigns}
      loading={false}
      onRefresh={onRefresh}
      {...overrides}
    />,
  );
  return { ...utils, onRefresh };
}

beforeEach(() => {
  vi.spyOn(window, 'open').mockImplementation(() => null);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('CampaignsPanel', () => {
  it('calls onRefresh when Refresh is clicked', () => {
    const { onRefresh } = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: /refresh/i }));
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it('opens setup help and shows waiting UI when the bridge is down', () => {
    renderPanel({ status: downStatus });
    fireEvent.click(screen.getByRole('button', { name: /setup help/i }));
    expect(screen.getByText(/still waiting for the server/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /waiting/i })).toBeTruthy();
  });

  it('polls onRefresh every 2s while waiting and the bridge is down', () => {
    vi.useFakeTimers();
    const onRefresh = vi.fn(async () => {});
    render(
      <CampaignsPanel status={downStatus} campaigns={[]} loading={false} onRefresh={onRefresh} />,
    );

    fireEvent.click(screen.getByRole('button', { name: /setup help/i }));
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(onRefresh).toHaveBeenCalledTimes(2);
  });

  it('stops polling once the bridge becomes healthy', () => {
    vi.useFakeTimers();
    const onRefresh = vi.fn(async () => {});
    const { rerender } = render(
      <CampaignsPanel status={downStatus} campaigns={[]} loading={false} onRefresh={onRefresh} />,
    );

    fireEvent.click(screen.getByRole('button', { name: /setup help/i }));
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);

    rerender(
      <CampaignsPanel
        status={okStatus}
        campaigns={campaigns}
        loading={false}
        onRefresh={onRefresh}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('returns to the Setup help button after the wait window', () => {
    vi.useFakeTimers();
    render(
      <CampaignsPanel status={downStatus} campaigns={[]} loading={false} onRefresh={vi.fn()} />,
    );

    fireEvent.click(screen.getByRole('button', { name: /setup help/i }));
    expect(screen.getByText(/still waiting for the server/i)).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(10 * 60 * 1000 + 1000);
    });
    expect(screen.getByRole('button', { name: /setup help/i })).toBeTruthy();
    expect(screen.queryByText(/still waiting for the server/i)).toBeNull();
  });

  it('shows Connecting… when the bridge status is unknown without an error', () => {
    renderPanel({ status: { ok: false, url: 'http://x/mcp', campaign: 'default' } });
    expect(screen.getByText(/connecting/i)).toBeTruthy();
  });
});
