// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { BRIDGE_URL_ERROR } from '@/src/bridge/settings';
import { useBridgeSettings } from '../useBridgeSettings';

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
  });
}

const status = (url: string, ok = true) => ({
  type: 'bridge/status',
  ok,
  url,
  campaign: 'default',
});

async function mount() {
  const { result, unmount } = renderHook(() => useBridgeSettings());
  await waitFor(() => expect(result.current.reachable).not.toBeNull());
  return { result, unmount };
}

beforeEach(install);
afterEach(() => vi.unstubAllGlobals());

describe('useBridgeSettings', () => {
  it('loads the configured address and whether the bridge answers', async () => {
    responses = { 'bridge/status': status('http://127.0.0.1:7331/mcp', true) };
    const { result } = await mount();

    expect(result.current.url).toBe('http://127.0.0.1:7331/mcp');
    expect(result.current.reachable).toBe(true);
  });

  it('re-reads the address and reachability on refresh', async () => {
    let calls = 0;
    responses = {
      'bridge/status': () => {
        calls += 1;
        return status(calls === 1 ? 'http://a/mcp' : 'http://b/mcp', false);
      },
    };
    const { result } = await mount();
    expect(result.current.url).toBe('http://a/mcp');

    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.url).toBe('http://b/mcp');
    expect(result.current.reachable).toBe(false);
  });

  it('treats a non-status reply as unreachable', async () => {
    responses = { 'bridge/status': { type: 'bridge/error', ok: false, error: 'nope' } };
    const { result } = await mount();

    expect(result.current.reachable).toBe(false);
    expect(result.current.url).toBe('');
  });

  it('treats a transport failure as unreachable', async () => {
    responses = { 'bridge/status': () => Promise.reject(new Error('bridge gone')) };
    const { result } = await mount();

    expect(result.current.reachable).toBe(false);
  });

  it('saves a valid address and refreshes the state', async () => {
    let calls = 0;
    responses = {
      'bridge/status': () => {
        calls += 1;
        return status(calls === 1 ? 'http://a/mcp' : 'http://b/mcp');
      },
      'bridge/setBridgeUrl': { type: 'bridge/setting', ok: true },
    };
    const { result } = await mount();

    await act(async () => {
      await result.current.saveUrl('http://localhost:8080/mcp');
    });

    expect(send).toHaveBeenCalledWith({
      type: 'bridge/setBridgeUrl',
      url: 'http://localhost:8080/mcp',
    });
    expect(result.current.url).toBe('http://b/mcp');
    expect(result.current.reachable).toBe(true);
  });

  it('trims the address before saving', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/setBridgeUrl': { type: 'bridge/setting', ok: true },
    };
    const { result } = await mount();

    await act(async () => {
      await result.current.saveUrl('  http://localhost:8080/mcp  ');
    });

    expect(send).toHaveBeenCalledWith({
      type: 'bridge/setBridgeUrl',
      url: 'http://localhost:8080/mcp',
    });
  });

  it('rejects a non-loopback address without asking the bridge', async () => {
    responses = { 'bridge/status': status('http://a/mcp') };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.saveUrl('http://example.com/mcp')).rejects.toThrow(
        BRIDGE_URL_ERROR,
      );
    });

    expect(send).toHaveBeenCalledTimes(1);
  });

  it('rejects a blank address', async () => {
    responses = { 'bridge/status': status('http://a/mcp') };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.saveUrl('   ')).rejects.toThrow(BRIDGE_URL_ERROR);
    });
  });

  it('surfaces the bridge error when it refuses the new URL', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/setBridgeUrl': { type: 'bridge/error', ok: false, error: 'storage full' },
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.saveUrl('http://127.0.0.1:9999/mcp')).rejects.toThrow(
        'storage full',
      );
    });
  });

  it('falls back to a generic error for an unexpected reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/setBridgeUrl': status('http://b/mcp'),
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.saveUrl('http://127.0.0.1:9999/mcp')).rejects.toThrow(
        'Could not save the bridge address.',
      );
    });
  });

  it('falls back to a generic error when the bridge sends no reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/setBridgeUrl': null,
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.saveUrl('http://127.0.0.1:9999/mcp')).rejects.toThrow(
        'Could not save the bridge address.',
      );
    });
  });

  it('keeps the save pending until the bridge replies', async () => {
    let release!: (value: unknown) => void;
    let statusCalls = 0;
    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        return status(statusCalls === 1 ? 'http://a/mcp' : 'http://b/mcp');
      },
      'bridge/setBridgeUrl': () => new Promise((resolve) => (release = resolve)),
    };
    const { result } = await mount();

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.saveUrl('http://127.0.0.1:9999/mcp');
    });

    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    await act(async () => {
      release({ type: 'bridge/setting', ok: true });
      await pending;
    });

    expect(result.current.url).toBe('http://b/mcp');
  });
});
