// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CampaignsPanel } from '../CampaignsPanel';

const okStatus = { ok: true, url: 'http://x/mcp', campaign: 'default' };
const downStatus = { ok: false, url: 'http://x/mcp', campaign: 'default', error: 'down' };
const campaigns = [{ name: 'default', applicationCount: 1 }];

function renderPanel(overrides: Partial<Parameters<typeof CampaignsPanel>[0]> = {}) {
  const onRefresh = vi.fn(async () => {});
  const onOpenSettings = vi.fn();
  const utils = render(
    <CampaignsPanel
      status={okStatus}
      campaigns={campaigns}
      loading={false}
      onRefresh={onRefresh}
      onOpenSettings={onOpenSettings}
      {...overrides}
    />,
  );
  return { ...utils, onRefresh, onOpenSettings };
}

beforeEach(() => {
  vi.useRealTimers();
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

  it('opens the settings page and shows waiting copy when the bridge is down', () => {
    const { onOpenSettings } = renderPanel({ status: downStatus });
    fireEvent.click(screen.getByRole('button', { name: /bridge settings/i }));

    expect(onOpenSettings).toHaveBeenCalledOnce();
    expect(screen.getByText(/still waiting for the bridge/i)).toBeTruthy();
  });

  it('offers Bridge settings when the bridge is running', () => {
    const { onOpenSettings } = renderPanel();
    expect(screen.getByRole('button', { name: /bridge settings/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /bridge settings/i }));
    expect(onOpenSettings).toHaveBeenCalledOnce();
  });

  it('explains in plain language that the extension does not start the bridge', () => {
    renderPanel({ status: downStatus });

    expect(screen.getByText("The local bridge isn't running.")).toBeTruthy();
    expect(screen.getByText(/The extension doesn't start it/)).toBeTruthy();
    expect(screen.queryByText(/MCP server/i)).toBeNull();
  });

  it('polls onRefresh every 2s while waiting and the bridge is down', () => {
    vi.useFakeTimers();
    const onRefresh = vi.fn(async () => {});
    render(
      <CampaignsPanel
        status={downStatus}
        campaigns={[]}
        loading={false}
        onRefresh={onRefresh}
        onOpenSettings={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /bridge settings/i }));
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
      <CampaignsPanel
        status={downStatus}
        campaigns={[]}
        loading={false}
        onRefresh={onRefresh}
        onOpenSettings={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /bridge settings/i }));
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
        onOpenSettings={vi.fn()}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('stops waiting for the bridge after the wait window', () => {
    vi.useFakeTimers();
    render(
      <CampaignsPanel
        status={downStatus}
        campaigns={[]}
        loading={false}
        onRefresh={vi.fn()}
        onOpenSettings={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /bridge settings/i }));
    expect(screen.getByText(/still waiting for the bridge/i)).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(10 * 60 * 1000 + 1000);
    });
    expect(screen.getByRole('button', { name: /bridge settings/i })).toBeTruthy();
    expect(screen.queryByText(/still waiting for the bridge/i)).toBeNull();
  });

  it('shows Connecting… when the bridge status is unknown without an error', () => {
    renderPanel({ status: { ok: false, url: 'http://x/mcp', campaign: 'default' } });
    expect(screen.getByText(/connecting/i)).toBeTruthy();
  });
});
