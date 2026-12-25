// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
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

const status = (url: string, ok = true, campaign = 'default') => ({
  type: 'bridge/status',
  ok,
  url,
  campaign,
});

async function mount() {
  const { result, unmount } = renderHook(() => useBridgeSettings());
  await waitFor(() => expect(result.current.loading).toBe(false));
  return { result, unmount };
}

beforeEach(install);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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

  it('lets a rename refresh win over an earlier concurrent refresh', async () => {
    let statusCalls = 0;
    let refreshStatusResolve: ((value: unknown) => void) | undefined;
    let renameResolve: ((value: unknown) => void) | undefined;

    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        if (statusCalls === 1) {
          return Promise.resolve(status('http://a/mcp', true, 'default'));
        }
        if (statusCalls === 2) {
          return new Promise((resolve) => {
            refreshStatusResolve = resolve;
          });
        }
        return Promise.resolve(status('http://a/mcp', true, 'renamed'));
      },
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'renamed' }],
      },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '/cv/resume.pdf',
        linkedinUrl: '',
      },
      'bridge/globalLlmConfig': { type: 'bridge/globalLlmConfig', ok: true, llm: [] },
      'bridge/globalGithubConfig': {
        type: 'bridge/globalGithubConfig',
        ok: true,
        user: '',
        repos: [],
        hasToken: false,
      },
      'bridge/renameCampaign': () =>
        new Promise((resolve) => {
          renameResolve = resolve;
        }),
    };

    const { result } = await mount();

    let refreshPromise!: Promise<void>;
    act(() => {
      refreshPromise = result.current.refresh();
    });

    let renamePromise!: Promise<void>;
    act(() => {
      renamePromise = result.current.renameCampaign('default', 'renamed');
    });

    // Let the rename message resolve; in the old unserialized code the rename
    // read would run here. Then release the earlier refresh last.
    await act(async () => {
      renameResolve?.({ type: 'bridge/renameCampaign', ok: true, from: 'default', to: 'renamed' });
      await Promise.resolve();
    });

    await act(async () => {
      refreshStatusResolve?.(status('http://a/mcp', true, 'default'));
      await refreshPromise;
      await renamePromise;
    });

    expect(result.current.campaign).toBe('renamed');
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
    expect(result.current.campaignConfigLoading).toBe(false);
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

    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'bridge/setBridgeUrl' }));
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

describe('campaign config', () => {
  it('loads the CV path and LinkedIn URL of the active campaign', async () => {
    responses = {
      'bridge/status': status('http://a/mcp', true, 'default'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '/cv/resume.pdf',
        linkedinUrl: 'https://www.linkedin.com/in/octocat',
        knowledgeBase: {
          dir: '/kb/notes',
          maxChars: '200000',
          sources: ['/kb/notes/research.md'],
        },
      },
    };
    const { result } = await mount();

    expect(result.current.campaignConfig).toEqual({
      cvPath: '/cv/resume.pdf',
      linkedinUrl: 'https://www.linkedin.com/in/octocat',
      knowledgeBase: {
        dir: '/kb/notes',
        maxChars: '200000',
        sources: ['/kb/notes/research.md'],
      },
    });
    expect(result.current.campaignConfigLoading).toBe(false);
    expect(result.current.campaignConfigError).toBeUndefined();
  });

  it('loads the campaign config of the active campaign', async () => {
    responses = {
      'bridge/status': status('http://a/mcp', true, 'default'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '/cv/resume.pdf',
        linkedinUrl: 'https://www.linkedin.com/in/octocat',
      },
    };
    const { result } = await mount();

    expect(result.current.campaignConfigLoading).toBe(false);
    expect(result.current.campaignConfigError).toBeUndefined();
  });

  it('reports the bridge error when the campaign config read fails', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: false,
        error: 'config exploded',
      },
    };
    const { result } = await mount();

    expect(result.current.campaignConfig).toEqual({
      cvPath: '',
      linkedinUrl: '',
      knowledgeBase: { dir: '', maxChars: '', sources: [] },
    });
    expect(result.current.campaignConfigError).toBe('config exploded');
    expect(result.current.campaignConfigLoading).toBe(false);
  });

  it('falls back to a generic error for an unexpected campaign config reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': status('http://a/mcp'),
    };
    const { result } = await mount();

    expect(result.current.campaignConfigError).toBe('Failed to read campaign settings.');
  });

  it('treats a rejected campaign config request as a failed read', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': () => Promise.reject(new Error('bridge exploded')),
    };
    const { result } = await mount();

    expect(result.current.campaignConfigError).toBe('Failed to read campaign settings.');
  });

  it('saves a campaign config patch and refreshes the values', async () => {
    let configCalls = 0;
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': () => {
        configCalls += 1;
        return configCalls === 1
          ? { type: 'bridge/campaignConfig', ok: true, cvPath: '/old.pdf', linkedinUrl: '' }
          : {
              type: 'bridge/campaignConfig',
              ok: true,
              cvPath: '/new.pdf',
              linkedinUrl: 'https://lnkd.in/y',
              knowledgeBase: {
                dir: '/kb/new',
                maxChars: '50000',
                sources: ['/kb/new/a.md'],
              },
            };
      },
      'bridge/setCampaignConfig': { type: 'bridge/setting', ok: true },
    };
    const { result } = await mount();

    await act(async () => {
      await result.current.saveCampaignConfig({
        cv: { path: '/new.pdf' },
        linkedin: { url: 'https://lnkd.in/y' },
      });
    });

    expect(send).toHaveBeenCalledWith({
      type: 'bridge/setCampaignConfig',
      patch: { cv: { path: '/new.pdf' }, linkedin: { url: 'https://lnkd.in/y' } },
    });
    expect(result.current.campaignConfig).toEqual({
      cvPath: '/new.pdf',
      linkedinUrl: 'https://lnkd.in/y',
      knowledgeBase: {
        dir: '/kb/new',
        maxChars: '50000',
        sources: ['/kb/new/a.md'],
      },
    });
  });

  it('refreshes the campaign config after a successful save', async () => {
    let configCalls = 0;
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': () => {
        configCalls += 1;
        return configCalls === 1
          ? { type: 'bridge/campaignConfig', ok: true, cvPath: '', linkedinUrl: '' }
          : {
              type: 'bridge/campaignConfig',
              ok: true,
              cvPath: '/new-cv.pdf',
              linkedinUrl: 'https://lnkd.in/new',
              knowledgeBase: {
                dir: '/kb/new',
                maxChars: '50000',
                sources: ['/kb/new/a.md'],
              },
            };
      },
      'bridge/setCampaignConfig': { type: 'bridge/setting', ok: true },
    };
    const { result } = await mount();

    await act(async () => {
      await result.current.saveCampaignConfig({
        cv: { path: '/new-cv.pdf' },
        linkedin: { url: 'https://lnkd.in/new' },
      });
    });

    expect(send).toHaveBeenCalledWith({
      type: 'bridge/setCampaignConfig',
      patch: { cv: { path: '/new-cv.pdf' }, linkedin: { url: 'https://lnkd.in/new' } },
    });
    expect(result.current.campaignConfig).toEqual({
      cvPath: '/new-cv.pdf',
      linkedinUrl: 'https://lnkd.in/new',
      knowledgeBase: {
        dir: '/kb/new',
        maxChars: '50000',
        sources: ['/kb/new/a.md'],
      },
    });
  });

  it('saves a knowledge base patch alone and refreshes the values', async () => {
    let configCalls = 0;
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': () => {
        configCalls += 1;
        return configCalls === 1
          ? { type: 'bridge/campaignConfig', ok: true, cvPath: '/cv.pdf', linkedinUrl: '' }
          : {
              type: 'bridge/campaignConfig',
              ok: true,
              cvPath: '/cv.pdf',
              linkedinUrl: '',
              knowledgeBase: {
                dir: '/kb/new',
                maxChars: '50000',
                sources: ['/kb/new/a.md'],
              },
            };
      },
      'bridge/setCampaignConfig': { type: 'bridge/setting', ok: true },
    };
    const { result } = await mount();

    await act(async () => {
      await result.current.saveCampaignConfig({
        knowledgeBase: { dir: '/kb/new', maxChars: 50000, sources: ['/kb/new/a.md'] },
      });
    });

    expect(send).toHaveBeenCalledWith({
      type: 'bridge/setCampaignConfig',
      patch: { knowledgeBase: { dir: '/kb/new', maxChars: 50000, sources: ['/kb/new/a.md'] } },
    });
    expect(result.current.campaignConfig).toEqual({
      cvPath: '/cv.pdf',
      linkedinUrl: '',
      knowledgeBase: {
        dir: '/kb/new',
        maxChars: '50000',
        sources: ['/kb/new/a.md'],
      },
    });
  });

  it('surfaces the bridge error when it refuses the campaign config save', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/setCampaignConfig': { type: 'bridge/error', ok: false, error: 'config locked' },
    };
    const { result } = await mount();

    await act(async () => {
      await expect(
        result.current.saveCampaignConfig({ cv: { path: '/x.pdf' }, linkedin: { url: '' } }),
      ).rejects.toThrow('config locked');
    });
  });

  it('falls back to a generic error for an unexpected save reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/setCampaignConfig': status('http://a/mcp'),
    };
    const { result } = await mount();

    await act(async () => {
      await expect(
        result.current.saveCampaignConfig({ cv: { path: '/x.pdf' }, linkedin: { url: '' } }),
      ).rejects.toThrow('Could not save the campaign settings.');
    });
  });

  it('falls back to a generic error when the bridge sends no reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/setCampaignConfig': null,
    };
    const { result } = await mount();

    await act(async () => {
      await expect(
        result.current.saveCampaignConfig({ cv: { path: '/x.pdf' }, linkedin: { url: '' } }),
      ).rejects.toThrow('Could not save the campaign settings.');
    });
  });
});

describe('LLM config', () => {
  it('loads the LLM providers without API keys', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/globalLlmConfig': {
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
        ],
      },
    };
    const { result } = await mount();

    expect(result.current.llmEntries).toEqual([
      {
        baseUrl: 'http://one:11434/v1',
        model: 'one-model',
        timeoutMs: 60_000,
        tags: ['user=jho'],
        hasApiKey: true,
      },
    ]);
    expect(result.current.llmConfigLoading).toBe(false);
    expect(result.current.llmConfigError).toBeUndefined();
  });

  it('reports the bridge error when the LLM read fails', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/globalLlmConfig': {
        type: 'bridge/globalLlmConfig',
        ok: false,
        error: 'config exploded',
      },
    };
    const { result } = await mount();

    expect(result.current.llmEntries).toEqual([]);
    expect(result.current.llmConfigError).toBe('config exploded');
    expect(result.current.llmConfigLoading).toBe(false);
  });

  it('falls back to a generic error for an unexpected LLM reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/globalLlmConfig': status('http://a/mcp'),
    };
    const { result } = await mount();

    expect(result.current.llmConfigError).toBe('Failed to read LLM settings.');
  });

  it('treats a rejected LLM request as a failed read', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/globalLlmConfig': () => Promise.reject(new Error('bridge exploded')),
    };
    const { result } = await mount();

    expect(result.current.llmConfigError).toBe('Failed to read LLM settings.');
  });

  it('saves an LLM list patch and refreshes the entries', async () => {
    let llmCalls = 0;
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/globalLlmConfig': () => {
        llmCalls += 1;
        return {
          type: 'bridge/globalLlmConfig',
          ok: true,
          llm: [
            llmCalls === 1
              ? {
                  baseUrl: 'http://one:11434/v1',
                  model: 'old-model',
                  timeoutMs: 60_000,
                  tags: [],
                  hasApiKey: true,
                }
              : {
                  baseUrl: 'http://one:11434/v1',
                  model: 'new-model',
                  timeoutMs: 60_000,
                  tags: [],
                  hasApiKey: true,
                },
          ],
        };
      },
      'bridge/setGlobalLlm': { type: 'bridge/setting', ok: true },
    };
    const { result } = await mount();

    await act(async () => {
      await result.current.saveGlobalLlm({
        llm: [{ previousIndex: 0, model: 'new-model' }],
      });
    });

    expect(send).toHaveBeenCalledWith({
      type: 'bridge/setGlobalLlm',
      llm: [{ previousIndex: 0, model: 'new-model' }],
    });
    expect(result.current.llmEntries[0]?.model).toBe('new-model');
  });

  it('surfaces the bridge error when it refuses the LLM save', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/globalLlmConfig': {
        type: 'bridge/globalLlmConfig',
        ok: true,
        llm: [],
      },
      'bridge/setGlobalLlm': { type: 'bridge/error', ok: false, error: 'config locked' },
    };
    const { result } = await mount();

    await act(async () => {
      await expect(
        result.current.saveGlobalLlm({ llm: [{ baseUrl: 'http://new:11434/v1' }] }),
      ).rejects.toThrow('config locked');
    });
  });

  it('falls back to a generic error for an unexpected LLM save reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/globalLlmConfig': { type: 'bridge/globalLlmConfig', ok: true, llm: [] },
      'bridge/setGlobalLlm': status('http://a/mcp'),
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.saveGlobalLlm({ llm: [] })).rejects.toThrow(
        'Could not save the LLM settings.',
      );
    });
  });

  it('falls back to a generic error when the bridge sends no LLM save reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/globalLlmConfig': { type: 'bridge/globalLlmConfig', ok: true, llm: [] },
      'bridge/setGlobalLlm': null,
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.saveGlobalLlm({ llm: [] })).rejects.toThrow(
        'Could not save the LLM settings.',
      );
    });
  });

  it('tests a provider and returns the result', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/globalLlmConfig': { type: 'bridge/globalLlmConfig', ok: true, llm: [] },
      'bridge/testLlm': {
        type: 'bridge/testLlm',
        ok: true,
        result: { ok: true, model: 'gpt', durationMs: 12 },
      },
    };
    const { result } = await mount();

    let value: Awaited<ReturnType<typeof result.current.testLlm>> | undefined;
    await act(async () => {
      value = await result.current.testLlm({ index: 0, apiKey: 'sk-new' });
    });

    expect(send).toHaveBeenCalledWith({
      type: 'bridge/testLlm',
      index: 0,
      apiKey: 'sk-new',
    });
    expect(value).toEqual({ ok: true, model: 'gpt', durationMs: 12 });
  });

  it('passes through a failed test result', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/globalLlmConfig': { type: 'bridge/globalLlmConfig', ok: true, llm: [] },
      'bridge/testLlm': {
        type: 'bridge/testLlm',
        ok: true,
        result: { ok: false, error: 'bad key' },
      },
    };
    const { result } = await mount();

    let value: Awaited<ReturnType<typeof result.current.testLlm>> | undefined;
    await act(async () => {
      value = await result.current.testLlm({ index: 0 });
    });

    expect(value).toEqual({ ok: false, error: 'bad key' });
  });

  it('surfaces the bridge error when it refuses the test', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/globalLlmConfig': { type: 'bridge/globalLlmConfig', ok: true, llm: [] },
      'bridge/testLlm': { type: 'bridge/error', ok: false, error: 'config locked' },
    };
    const { result } = await mount();

    let value: Awaited<ReturnType<typeof result.current.testLlm>> | undefined;
    await act(async () => {
      value = await result.current.testLlm({ index: 0 });
    });

    expect(value).toEqual({ ok: false, error: 'config locked' });
  });

  it('returns the bridge error when a test reply reports failure', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/globalLlmConfig': { type: 'bridge/globalLlmConfig', ok: true, llm: [] },
      'bridge/testLlm': { type: 'bridge/testLlm', ok: false, error: 'nope' },
    };
    const { result } = await mount();

    let value: Awaited<ReturnType<typeof result.current.testLlm>> | undefined;
    await act(async () => {
      value = await result.current.testLlm({ index: 0 });
    });

    expect(value).toEqual({ ok: false, error: 'nope' });
  });

  it('returns a generic error for an unexpected test reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/globalLlmConfig': { type: 'bridge/globalLlmConfig', ok: true, llm: [] },
      'bridge/testLlm': null,
    };
    const { result } = await mount();

    let value: Awaited<ReturnType<typeof result.current.testLlm>> | undefined;
    await act(async () => {
      value = await result.current.testLlm({ index: 0 });
    });

    expect(value).toEqual({ ok: false, error: 'Could not test the LLM connection.' });
  });

  it('returns a generic error when the bridge transport fails during a test', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '',
        linkedinUrl: '',
      },
      'bridge/globalLlmConfig': { type: 'bridge/globalLlmConfig', ok: true, llm: [] },
      'bridge/testLlm': () => Promise.reject(new Error('bridge gone')),
    };
    const { result } = await mount();

    let value: Awaited<ReturnType<typeof result.current.testLlm>> | undefined;
    await act(async () => {
      value = await result.current.testLlm({ index: 0 });
    });

    expect(value).toEqual({ ok: false, error: 'Could not test the LLM connection.' });
  });
});

describe('GitHub config', () => {
  const baseResponses = (github: unknown) => ({
    'bridge/status': status('http://a/mcp'),
    'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
    'bridge/campaignConfig': {
      type: 'bridge/campaignConfig',
      ok: true,
      cvPath: '',
      linkedinUrl: '',
    },
    'bridge/globalLlmConfig': { type: 'bridge/globalLlmConfig', ok: true, llm: [] },
    'bridge/globalGithubConfig': github,
  });

  const githubRead = (user: string, repos: string[], hasToken: boolean) => ({
    type: 'bridge/globalGithubConfig',
    ok: true as const,
    user,
    repos,
    hasToken,
  });

  it('loads github values without the token', async () => {
    responses = baseResponses(githubRead('octocat', ['octocat/repo'], true));
    const { result } = await mount();

    expect(result.current.githubValues).toEqual({
      user: 'octocat',
      repos: ['octocat/repo'],
      hasToken: true,
    });
    expect(result.current.githubLoading).toBe(false);
    expect(result.current.githubError).toBeUndefined();
  });

  it('reports the bridge error when the github read fails', async () => {
    responses = baseResponses({
      type: 'bridge/globalGithubConfig',
      ok: false,
      error: 'config exploded',
    });
    const { result } = await mount();

    expect(result.current.githubValues).toEqual({ user: '', repos: [], hasToken: false });
    expect(result.current.githubError).toBe('config exploded');
    expect(result.current.githubLoading).toBe(false);
  });

  it('falls back to a generic error for an unexpected github reply', async () => {
    responses = baseResponses(status('http://a/mcp'));
    const { result } = await mount();

    expect(result.current.githubError).toBe('Failed to read GitHub settings.');
  });

  it('treats a rejected github request as a failed read', async () => {
    responses = baseResponses(() => Promise.reject(new Error('bridge exploded')));
    const { result } = await mount();

    expect(result.current.githubError).toBe('Failed to read GitHub settings.');
  });

  it('saves a github patch and refreshes the values', async () => {
    let calls = 0;
    responses = {
      ...baseResponses(() => {
        calls += 1;
        return calls === 1 ? githubRead('old', [], false) : githubRead('new', ['new/repo'], true);
      }),
      'bridge/setGlobalGithub': { type: 'bridge/setting', ok: true },
    };
    const { result } = await mount();

    await act(async () => {
      await result.current.saveGlobalGithub({ github: { user: 'new', repos: ['new/repo'] } });
    });

    expect(send).toHaveBeenCalledWith({
      type: 'bridge/setGlobalGithub',
      patch: { github: { user: 'new', repos: ['new/repo'] } },
    });
    expect(result.current.githubValues).toEqual({
      user: 'new',
      repos: ['new/repo'],
      hasToken: true,
    });
  });

  it('surfaces the bridge error when it refuses the github save', async () => {
    responses = {
      ...baseResponses(githubRead('octocat', [], false)),
      'bridge/setGlobalGithub': { type: 'bridge/error', ok: false, error: 'config locked' },
    };
    const { result } = await mount();

    await act(async () => {
      await expect(
        result.current.saveGlobalGithub({ github: { user: 'octocat', repos: [] } }),
      ).rejects.toThrow('config locked');
    });
  });

  it('falls back to a generic error for an unexpected github save reply', async () => {
    responses = {
      ...baseResponses(githubRead('octocat', [], false)),
      'bridge/setGlobalGithub': status('http://a/mcp'),
    };
    const { result } = await mount();

    await act(async () => {
      await expect(
        result.current.saveGlobalGithub({ github: { user: 'octocat', repos: [] } }),
      ).rejects.toThrow('Could not save the GitHub settings.');
    });
  });

  it('falls back to a generic error when the bridge sends no github save reply', async () => {
    responses = {
      ...baseResponses(githubRead('octocat', [], false)),
      'bridge/setGlobalGithub': null,
    };
    const { result } = await mount();

    await act(async () => {
      await expect(
        result.current.saveGlobalGithub({ github: { user: 'octocat', repos: [] } }),
      ).rejects.toThrow('Could not save the GitHub settings.');
    });
  });
});

describe('general config', () => {
  const generalRead = (
    level: string,
    file: string,
    disableFileLogging: boolean,
    redactPaths: string[],
    timeoutMs: number,
  ) => ({
    type: 'bridge/globalGeneralConfig',
    ok: true as const,
    level,
    file,
    disableFileLogging,
    redactPaths,
    timeoutMs,
  });

  const baseResponses = (general: unknown) => ({
    'bridge/status': status('http://a/mcp'),
    'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
    'bridge/campaignConfig': {
      type: 'bridge/campaignConfig',
      ok: true,
      cvPath: '',
      linkedinUrl: '',
    },
    'bridge/globalLlmConfig': { type: 'bridge/globalLlmConfig', ok: true, llm: [] },
    'bridge/globalGithubConfig': {
      type: 'bridge/globalGithubConfig',
      ok: true,
      user: '',
      repos: [],
      hasToken: false,
    },
    'bridge/globalGeneralConfig': general,
  });

  it('loads general values without redacting them', async () => {
    responses = baseResponses(
      generalRead('warn', '/tmp/jho.log', true, ['*.token', 'config.github.token'], 60_000),
    );
    const { result } = await mount();

    expect(result.current.generalValues).toEqual({
      level: 'warn',
      file: '/tmp/jho.log',
      disableFileLogging: true,
      redactPaths: ['*.token', 'config.github.token'],
      timeoutMs: 60_000,
    });
    expect(result.current.generalLoading).toBe(false);
    expect(result.current.generalError).toBeUndefined();
  });

  it('reports the bridge error when the general read fails', async () => {
    responses = baseResponses({
      type: 'bridge/globalGeneralConfig',
      ok: false,
      error: 'config exploded',
    });
    const { result } = await mount();

    expect(result.current.generalError).toBe('config exploded');
    expect(result.current.generalLoading).toBe(false);
  });

  it('falls back to a generic error for an unexpected general reply', async () => {
    responses = baseResponses(status('http://a/mcp'));
    const { result } = await mount();

    expect(result.current.generalError).toBe('Failed to read general settings.');
  });

  it('treats a rejected general request as a failed read', async () => {
    responses = baseResponses(() => Promise.reject(new Error('bridge exploded')));
    const { result } = await mount();

    expect(result.current.generalError).toBe('Failed to read general settings.');
  });

  it('saves a general patch and refreshes the values', async () => {
    let calls = 0;
    responses = {
      ...baseResponses(() => {
        calls += 1;
        return calls === 1
          ? generalRead('info', '', false, ['*.token'], 30_000)
          : generalRead('warn', '/tmp/jho.log', true, ['*.token', 'new.path'], 60_000);
      }),
      'bridge/setGlobalGeneral': { type: 'bridge/setting', ok: true },
    };
    const { result } = await mount();

    await act(async () => {
      await result.current.saveGeneral({
        logging: {
          level: 'warn',
          file: '/tmp/jho.log',
          disableFileLogging: true,
          redactPaths: ['*.token', 'new.path'],
        },
        fetch: { timeoutMs: 60_000 },
      });
    });

    expect(send).toHaveBeenCalledWith({
      type: 'bridge/setGlobalGeneral',
      patch: {
        logging: {
          level: 'warn',
          file: '/tmp/jho.log',
          disableFileLogging: true,
          redactPaths: ['*.token', 'new.path'],
        },
        fetch: { timeoutMs: 60_000 },
      },
    });
    expect(result.current.generalValues).toEqual({
      level: 'warn',
      file: '/tmp/jho.log',
      disableFileLogging: true,
      redactPaths: ['*.token', 'new.path'],
      timeoutMs: 60_000,
    });
  });

  it('returns false when the post-save general read fails', async () => {
    let calls = 0;
    responses = {
      ...baseResponses(() => {
        calls += 1;
        return calls === 1
          ? generalRead('info', '', false, ['*.token'], 30_000)
          : {
              type: 'bridge/globalGeneralConfig',
              ok: false as const,
              error: 'general read failed',
            };
      }),
      'bridge/setGlobalGeneral': { type: 'bridge/setting', ok: true },
    };
    const { result } = await mount();

    let refreshed: boolean | undefined;
    await act(async () => {
      refreshed = await result.current.saveGeneral({
        logging: {
          level: 'warn',
          file: '/tmp/jho.log',
          disableFileLogging: true,
          redactPaths: ['*.token'],
        },
        fetch: { timeoutMs: 60_000 },
      });
    });

    expect(refreshed).toBe(false);
    expect(result.current.generalError).toBe('general read failed');
  });

  it('surfaces the bridge error when it refuses the general save', async () => {
    responses = {
      ...baseResponses(generalRead('info', '', false, ['*.token'], 30_000)),
      'bridge/setGlobalGeneral': { type: 'bridge/error', ok: false, error: 'config locked' },
    };
    const { result } = await mount();

    await act(async () => {
      await expect(
        result.current.saveGeneral({
          logging: {
            level: 'info',
            file: '',
            disableFileLogging: false,
            redactPaths: ['*.token'],
          },
          fetch: { timeoutMs: 30_000 },
        }),
      ).rejects.toThrow('config locked');
    });
  });

  it('falls back to a generic error for an unexpected general save reply', async () => {
    responses = {
      ...baseResponses(generalRead('info', '', false, ['*.token'], 30_000)),
      'bridge/setGlobalGeneral': status('http://a/mcp'),
    };
    const { result } = await mount();

    await act(async () => {
      await expect(
        result.current.saveGeneral({
          logging: {
            level: 'info',
            file: '',
            disableFileLogging: false,
            redactPaths: ['*.token'],
          },
          fetch: { timeoutMs: 30_000 },
        }),
      ).rejects.toThrow('Could not save the general settings.');
    });
  });

  it('falls back to a generic error when the bridge sends no general save reply', async () => {
    responses = {
      ...baseResponses(generalRead('info', '', false, ['*.token'], 30_000)),
      'bridge/setGlobalGeneral': null,
    };
    const { result } = await mount();

    await act(async () => {
      await expect(
        result.current.saveGeneral({
          logging: {
            level: 'info',
            file: '',
            disableFileLogging: false,
            redactPaths: ['*.token'],
          },
          fetch: { timeoutMs: 30_000 },
        }),
      ).rejects.toThrow('Could not save the general settings.');
    });
  });
});

describe('campaigns', () => {
  it('lists the campaigns and tracks the active campaign', async () => {
    responses = {
      'bridge/status': status('http://a/mcp', true),
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [
          { name: 'default', applicationCount: 2 },
          { name: 'freelance', applicationCount: 0 },
        ],
      },
    };
    const { result } = await mount();

    expect(result.current.campaigns).toEqual(['default', 'freelance']);
    expect(result.current.campaign).toBe('default');
    expect(result.current.campaignsError).toBeUndefined();
    expect(result.current.loading).toBe(false);
  });

  it('drops rows that are not campaign names', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { applicationCount: 3 }, null, 7],
      },
    };
    const { result } = await mount();

    expect(result.current.campaigns).toEqual(['default']);
  });

  it('reports the bridge error when the campaign list fails', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: false, error: 'bridge exploded' },
    };
    const { result } = await mount();

    expect(result.current.campaigns).toEqual([]);
    expect(result.current.campaignsError).toBe('bridge exploded');
  });

  it('falls back to a generic error for an unexpected campaign reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': status('http://a/mcp'),
    };
    const { result } = await mount();

    expect(result.current.campaigns).toEqual([]);
    expect(result.current.campaignsError).toBe('Failed to read campaigns.');
  });

  it('treats a missing campaign list as empty', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: undefined },
    };
    const { result } = await mount();

    expect(result.current.campaigns).toEqual([]);
    expect(result.current.campaignsError).toBeUndefined();
  });

  it('treats a rejected campaign request as a failed read', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': () => Promise.reject(new Error('bridge exploded')),
    };
    const { result } = await mount();

    expect(result.current.campaigns).toEqual([]);
    expect(result.current.campaignsError).toBe('Failed to read campaigns.');
  });

  it('uses the default campaign when the status reply is not a status', async () => {
    responses = {
      'bridge/status': { type: 'bridge/error', ok: false, error: 'nope' },
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'freelance' }],
      },
    };
    const { result } = await mount();

    expect(result.current.campaign).toBe('default');
    expect(result.current.campaigns).toEqual(['freelance']);
  });

  it('falls back to the default campaign when the status request fails', async () => {
    responses = { 'bridge/status': () => Promise.reject(new Error('bridge gone')) };
    const { result } = await mount();

    expect(result.current.campaign).toBe('default');
    expect(result.current.campaigns).toEqual([]);
    expect(result.current.campaignsError).toBe('Could not read campaigns.');
  });

  it('switches the campaign and reloads the bridge state', async () => {
    let statusCalls = 0;
    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        return status('http://a/mcp', true, statusCalls === 1 ? 'default' : 'freelance');
      },
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'freelance' }],
      },
      'bridge/setCampaign': { type: 'bridge/setting', ok: true },
    };
    const { result } = await mount();

    await act(async () => {
      await result.current.switchCampaign('freelance');
    });

    expect(send).toHaveBeenCalledWith({ type: 'bridge/setCampaign', campaign: 'freelance' });
    expect(result.current.campaign).toBe('freelance');
    expect(statusCalls).toBe(2);
  });

  it('rejects the switch when the post-switch refresh fails', async () => {
    let statusCalls = 0;
    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        if (statusCalls === 1) {
          return status('http://a/mcp', true, 'default');
        }
        return Promise.reject(new Error('refresh failed'));
      },
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'freelance' }],
      },
      'bridge/setCampaign': { type: 'bridge/setting', ok: true },
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.switchCampaign('freelance')).rejects.toThrow(
        /did not confirm the new campaign/,
      );
    });

    expect(result.current.campaign).toBe('default');
    expect(result.current.switching).toBe(false);
  });

  it('surfaces the bridge error when it refuses the switch', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/setCampaign': { type: 'bridge/error', ok: false, error: 'Unknown campaign' },
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.switchCampaign('freelance')).rejects.toThrow('Unknown campaign');
    });
  });

  it('falls back to a generic error for an unexpected switch reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/setCampaign': status('http://a/mcp'),
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.switchCampaign('freelance')).rejects.toThrow(
        'Could not switch campaign.',
      );
    });
  });

  it('falls back to a generic error when the bridge sends no reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/setCampaign': null,
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.switchCampaign('freelance')).rejects.toThrow(
        'Could not switch campaign.',
      );
    });
  });

  it('sets switching while a campaign switch is in flight', async () => {
    let releaseSwitch!: (value: unknown) => void;
    let statusCalls = 0;
    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        return status('http://a/mcp', true, statusCalls === 1 ? 'default' : 'freelance');
      },
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'freelance' }],
      },
      'bridge/campaignConfig': {
        type: 'bridge/campaignConfig',
        ok: true,
        cvPath: '/cv/resume.pdf',
        linkedinUrl: '',
      },
      'bridge/globalLlmConfig': { type: 'bridge/globalLlmConfig', ok: true, llm: [] },
      'bridge/globalGithubConfig': {
        type: 'bridge/globalGithubConfig',
        ok: true,
        user: '',
        repos: [],
        hasToken: false,
      },
      'bridge/setCampaign': () => new Promise((resolve) => (releaseSwitch = resolve)),
    };
    const { result } = await mount();

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.switchCampaign('freelance');
    });
    expect(result.current.switching).toBe(true);

    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      releaseSwitch({ type: 'bridge/setting', ok: true });
      await pending;
    });

    expect(result.current.switching).toBe(false);
    expect(result.current.campaign).toBe('freelance');
  });
});

describe('campaign create', () => {
  const campaignConfig = {
    type: 'bridge/campaignConfig',
    ok: true,
    cvPath: '/cv/new.pdf',
    linkedinUrl: '',
  };

  const llmConfig = { type: 'bridge/globalLlmConfig', ok: true, llm: [] };

  const githubConfig = {
    type: 'bridge/globalGithubConfig',
    ok: true,
    user: '',
    repos: [],
    hasToken: false,
  };

  it('creates the campaign, switches to it and reloads the bridge state', async () => {
    let statusCalls = 0;
    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        return status('http://a/mcp', true, statusCalls === 1 ? 'default' : 'freelance');
      },
      'bridge/campaigns': () => ({
        type: 'bridge/campaigns',
        ok: true,
        campaigns:
          statusCalls === 1 ? [{ name: 'default' }] : [{ name: 'default' }, { name: 'freelance' }],
      }),
      'bridge/createCampaign': { type: 'bridge/createCampaign', ok: true, campaign: 'freelance' },
      'bridge/setCampaign': { type: 'bridge/setting', ok: true },
      'bridge/campaignConfig': campaignConfig,
      'bridge/globalLlmConfig': llmConfig,
      'bridge/globalGithubConfig': githubConfig,
    };
    const { result } = await mount();

    await act(async () => {
      await result.current.createCampaign('freelance');
    });

    expect(send).toHaveBeenCalledWith({ type: 'bridge/createCampaign', campaign: 'freelance' });
    expect(send).toHaveBeenCalledWith({ type: 'bridge/setCampaign', campaign: 'freelance' });
    expect(result.current.campaign).toBe('freelance');
    expect(result.current.campaigns).toEqual(['default', 'freelance']);
    expect(result.current.campaignConfig.cvPath).toBe('/cv/new.pdf');
    expect(statusCalls).toBe(3);
  });

  it('exposes creating while the create and its refresh are in flight', async () => {
    let releaseCreate!: (value: unknown) => void;
    responses = {
      'bridge/status': status('http://a/mcp', true, 'freelance'),
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'freelance' }],
      },
      'bridge/createCampaign': () => new Promise((resolve) => (releaseCreate = resolve)),
      'bridge/setCampaign': { type: 'bridge/setting', ok: true },
      'bridge/campaignConfig': campaignConfig,
      'bridge/globalLlmConfig': llmConfig,
      'bridge/globalGithubConfig': githubConfig,
    };
    const { result } = await mount();

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.createCampaign('freelance');
    });

    expect(result.current.creating).toBe(true);

    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      releaseCreate({ type: 'bridge/createCampaign', ok: true, campaign: 'freelance' });
      await pending;
    });

    expect(result.current.creating).toBe(false);
  });

  it('reports a successful create when the active campaign cannot be confirmed', async () => {
    responses = {
      'bridge/status': () => status('http://a/mcp', true, 'default'),
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'freelance' }],
      },
      'bridge/createCampaign': { type: 'bridge/createCampaign', ok: true, campaign: 'freelance' },
      'bridge/setCampaign': { type: 'bridge/setting', ok: true },
      'bridge/campaignConfig': campaignConfig,
      'bridge/globalLlmConfig': llmConfig,
      'bridge/globalGithubConfig': githubConfig,
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.createCampaign('freelance')).rejects.toThrow(
        /could not confirm it is active/,
      );
    });

    expect(result.current.campaign).toBe('default');
    expect(result.current.campaigns).toEqual(['default', 'freelance']);
    expect(result.current.creating).toBe(false);
  });

  it('reports when the post-create confirmation cannot be read', async () => {
    let statusCalls = 0;
    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        if (statusCalls === 1) {
          return status('http://a/mcp', true, 'default');
        }
        if (statusCalls === 2) {
          return status('http://a/mcp', true, 'freelance');
        }
        return Promise.reject(new Error('bridge gone'));
      },
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'freelance' }],
      },
      'bridge/createCampaign': { type: 'bridge/createCampaign', ok: true, campaign: 'freelance' },
      'bridge/setCampaign': { type: 'bridge/setting', ok: true },
      'bridge/campaignConfig': campaignConfig,
      'bridge/globalLlmConfig': llmConfig,
      'bridge/globalGithubConfig': githubConfig,
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.createCampaign('freelance')).rejects.toThrow(
        /could not confirm it is active/,
      );
    });

    expect(result.current.creating).toBe(false);
  });

  it('does not resolve the create when the post-switch refresh fails but the confirmation succeeds', async () => {
    let statusCalls = 0;
    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        if (statusCalls === 1) {
          return status('http://a/mcp', true, 'default');
        }
        if (statusCalls === 2) {
          return Promise.reject(new Error('refresh failed'));
        }
        return status('http://a/mcp', true, 'freelance');
      },
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'freelance' }],
      },
      'bridge/createCampaign': { type: 'bridge/createCampaign', ok: true, campaign: 'freelance' },
      'bridge/setCampaign': { type: 'bridge/setting', ok: true },
      'bridge/campaignConfig': campaignConfig,
      'bridge/globalLlmConfig': llmConfig,
      'bridge/globalGithubConfig': githubConfig,
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.createCampaign('freelance')).rejects.toThrow(
        /could not confirm it is active/,
      );
    });

    expect(result.current.campaign).toBe('default');
    expect(result.current.creating).toBe(false);
  });

  it('does not resolve the create when the campaign list reload fails', async () => {
    let statusCalls = 0;
    let campaignsCalls = 0;
    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        return status('http://a/mcp', true, statusCalls === 1 ? 'default' : 'freelance');
      },
      'bridge/campaigns': () => {
        campaignsCalls += 1;
        if (campaignsCalls === 1) {
          return { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] };
        }
        return Promise.reject(new Error('campaigns gone'));
      },
      'bridge/createCampaign': { type: 'bridge/createCampaign', ok: true, campaign: 'freelance' },
      'bridge/setCampaign': { type: 'bridge/setting', ok: true },
      'bridge/campaignConfig': campaignConfig,
      'bridge/globalLlmConfig': llmConfig,
      'bridge/globalGithubConfig': githubConfig,
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.createCampaign('freelance')).rejects.toThrow(
        /could not confirm it is active/,
      );
    });

    expect(result.current.creating).toBe(false);
  });

  it('keeps creating true while switching and refreshing', async () => {
    let releaseSwitch!: (value: unknown) => void;
    let releaseReadStatus!: (value: unknown) => void;
    let statusCalls = 0;
    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        if (statusCalls === 1) {
          return Promise.resolve(status('http://a/mcp', true, 'freelance'));
        }
        if (statusCalls === 2) {
          return new Promise((resolve) => (releaseReadStatus = resolve));
        }
        return Promise.resolve(status('http://a/mcp', true, 'freelance'));
      },
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'freelance' }],
      },
      'bridge/createCampaign': { type: 'bridge/createCampaign', ok: true, campaign: 'freelance' },
      'bridge/setCampaign': () => new Promise((resolve) => (releaseSwitch = resolve)),
      'bridge/campaignConfig': campaignConfig,
      'bridge/globalLlmConfig': llmConfig,
      'bridge/globalGithubConfig': githubConfig,
    };
    const { result } = await mount();

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.createCampaign('freelance');
    });
    expect(result.current.creating).toBe(true);

    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({ type: 'bridge/setCampaign', campaign: 'freelance' }),
    );
    expect(result.current.creating).toBe(true);

    await act(async () => {
      releaseSwitch({ type: 'bridge/setting', ok: true });
    });
    await waitFor(() => expect(statusCalls).toBe(2));
    expect(result.current.creating).toBe(true);

    await act(async () => {
      releaseReadStatus(status('http://a/mcp', true, 'freelance'));
      await pending;
    });

    expect(result.current.creating).toBe(false);
    expect(result.current.campaign).toBe('freelance');
  });

  it('waits for an in-flight campaign config save before creating', async () => {
    let releaseSave!: (value: unknown) => void;
    let statusCalls = 0;
    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        return status(
          'http://a/mcp',
          true,
          statusCalls === 1 || statusCalls === 2 ? 'default' : 'freelance',
        );
      },
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'freelance' }],
      },
      'bridge/campaignConfig': campaignConfig,
      'bridge/globalLlmConfig': llmConfig,
      'bridge/globalGithubConfig': githubConfig,
      'bridge/setCampaignConfig': () => new Promise((resolve) => (releaseSave = resolve)),
      'bridge/createCampaign': { type: 'bridge/createCampaign', ok: true, campaign: 'freelance' },
      'bridge/setCampaign': { type: 'bridge/setting', ok: true },
    };
    const { result } = await mount();

    let savePending!: Promise<void>;
    act(() => {
      savePending = result.current.saveCampaignConfig({
        cv: { path: '/cv/new.pdf' },
        linkedin: { url: '' },
      });
    });

    let createPending!: Promise<void>;
    act(() => {
      createPending = result.current.createCampaign('freelance');
    });

    expect(result.current.creating).toBe(true);
    expect(send).not.toHaveBeenCalledWith({
      type: 'bridge/createCampaign',
      campaign: 'freelance',
    });

    await act(async () => {
      releaseSave({ type: 'bridge/setting', ok: true });
      await Promise.all([savePending, createPending]);
    });

    expect(send).toHaveBeenCalledWith({ type: 'bridge/createCampaign', campaign: 'freelance' });
    expect(result.current.campaign).toBe('freelance');
  });

  it('proceeds with the create when an in-flight source save failed', async () => {
    let rejectSave!: (reason: unknown) => void;
    let statusCalls = 0;
    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        return status('http://a/mcp', true, statusCalls === 1 ? 'default' : 'freelance');
      },
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'freelance' }],
      },
      'bridge/campaignConfig': campaignConfig,
      'bridge/globalLlmConfig': llmConfig,
      'bridge/globalGithubConfig': githubConfig,
      'bridge/setCampaignConfig': () =>
        new Promise((_resolve, reject) => {
          rejectSave = reject;
        }),
      'bridge/createCampaign': { type: 'bridge/createCampaign', ok: true, campaign: 'freelance' },
      'bridge/setCampaign': { type: 'bridge/setting', ok: true },
    };
    const { result } = await mount();

    let savePending!: Promise<void>;
    act(() => {
      savePending = result.current.saveCampaignConfig({
        cv: { path: '/cv/new.pdf' },
        linkedin: { url: '' },
      });
    });
    const saveError = savePending.catch(() => undefined);

    let createPending!: Promise<void>;
    act(() => {
      createPending = result.current.createCampaign('freelance');
    });

    await act(async () => {
      rejectSave(new Error('save failed'));
      await saveError;
      await createPending;
    });

    expect(send).toHaveBeenCalledWith({ type: 'bridge/createCampaign', campaign: 'freelance' });
    expect(result.current.campaign).toBe('freelance');
  });

  it('keeps tracking the latest in-flight config save when an older save settles', async () => {
    let releaseSave1!: (value: unknown) => void;
    let releaseSave2!: (value: unknown) => void;
    let saveCalls = 0;
    let statusCalls = 0;
    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        return status('http://a/mcp', true, statusCalls <= 3 ? 'default' : 'freelance');
      },
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'freelance' }],
      },
      'bridge/campaignConfig': campaignConfig,
      'bridge/globalLlmConfig': llmConfig,
      'bridge/globalGithubConfig': githubConfig,
      'bridge/setCampaignConfig': () => {
        saveCalls += 1;
        return saveCalls === 1
          ? new Promise((resolve) => (releaseSave1 = resolve))
          : new Promise((resolve) => (releaseSave2 = resolve));
      },
      'bridge/createCampaign': { type: 'bridge/createCampaign', ok: true, campaign: 'freelance' },
      'bridge/setCampaign': { type: 'bridge/setting', ok: true },
    };
    const { result } = await mount();

    let save1!: Promise<void>;
    act(() => {
      save1 = result.current.saveCampaignConfig({
        cv: { path: '/cv/1.pdf' },
        linkedin: { url: '' },
      });
    });
    let save2!: Promise<void>;
    act(() => {
      save2 = result.current.saveCampaignConfig({
        cv: { path: '/cv/2.pdf' },
        linkedin: { url: '' },
      });
    });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    await act(async () => {
      releaseSave1({ type: 'bridge/setting', ok: true });
      await Promise.resolve();
    });

    let createPending!: Promise<void>;
    act(() => {
      createPending = result.current.createCampaign('freelance');
    });
    expect(result.current.creating).toBe(true);
    expect(send).not.toHaveBeenCalledWith({
      type: 'bridge/createCampaign',
      campaign: 'freelance',
    });

    await act(async () => {
      releaseSave2({ type: 'bridge/setting', ok: true });
      await Promise.all([save1, save2, createPending]);
    });

    expect(send).toHaveBeenCalledWith({ type: 'bridge/createCampaign', campaign: 'freelance' });
    expect(result.current.campaign).toBe('freelance');
  });

  it('waits for an older save still in flight when the newer save settles first', async () => {
    let releaseSave1!: (value: unknown) => void;
    let releaseSave2!: (value: unknown) => void;
    let saveCalls = 0;
    let statusCalls = 0;
    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        return status('http://a/mcp', true, statusCalls <= 3 ? 'default' : 'freelance');
      },
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'freelance' }],
      },
      'bridge/campaignConfig': campaignConfig,
      'bridge/globalLlmConfig': llmConfig,
      'bridge/globalGithubConfig': githubConfig,
      'bridge/setCampaignConfig': () => {
        saveCalls += 1;
        return saveCalls === 1
          ? new Promise((resolve) => (releaseSave1 = resolve))
          : new Promise((resolve) => (releaseSave2 = resolve));
      },
      'bridge/createCampaign': { type: 'bridge/createCampaign', ok: true, campaign: 'freelance' },
      'bridge/setCampaign': { type: 'bridge/setting', ok: true },
    };
    const { result } = await mount();

    let save1!: Promise<void>;
    act(() => {
      save1 = result.current.saveCampaignConfig({
        cv: { path: '/cv/1.pdf' },
        linkedin: { url: '' },
      });
    });
    let save2!: Promise<void>;
    act(() => {
      save2 = result.current.saveCampaignConfig({
        cv: { path: '/cv/2.pdf' },
        linkedin: { url: '' },
      });
    });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // The newer save settles first; the older save is still in flight.
    await act(async () => {
      releaseSave2({ type: 'bridge/setting', ok: true });
      await save2;
    });

    let createPending!: Promise<void>;
    act(() => {
      createPending = result.current.createCampaign('freelance');
    });
    expect(result.current.creating).toBe(true);
    expect(send).not.toHaveBeenCalledWith({
      type: 'bridge/createCampaign',
      campaign: 'freelance',
    });

    await act(async () => {
      releaseSave1({ type: 'bridge/setting', ok: true });
      await Promise.all([save1, createPending]);
    });

    expect(send).toHaveBeenCalledWith({ type: 'bridge/createCampaign', campaign: 'freelance' });
    expect(result.current.campaign).toBe('freelance');
  });

  it('surfaces the bridge error when it refuses the creation', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/createCampaign': {
        type: 'bridge/createCampaign',
        ok: false,
        error: 'campaign "freelance" already exists',
      },
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.createCampaign('freelance')).rejects.toThrow(
        'campaign "freelance" already exists',
      );
    });

    expect(result.current.campaign).toBe('default');
    expect(result.current.creating).toBe(false);
  });

  it('falls back to a generic error for an unexpected creation reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/createCampaign': status('http://a/mcp'),
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.createCampaign('freelance')).rejects.toThrow(
        'Could not create the campaign.',
      );
    });
  });

  it('falls back to a generic error when the bridge sends no creation reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/createCampaign': null,
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.createCampaign('freelance')).rejects.toThrow(
        'Could not create the campaign.',
      );
    });
  });

  it('falls back to a generic error when the bridge transport fails on create', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/createCampaign': () => Promise.reject(new Error('extension gone')),
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.createCampaign('freelance')).rejects.toThrow(
        'Could not reach the extension.',
      );
    });
  });

  it('surfaces a generic bridge error reply on create', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/createCampaign': { type: 'bridge/error', ok: false, error: 'extension is busy' },
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.createCampaign('freelance')).rejects.toThrow('extension is busy');
    });
  });

  it('reports a created campaign that cannot be activated when the switch is refused', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'freelance' }],
      },
      'bridge/createCampaign': { type: 'bridge/createCampaign', ok: true, campaign: 'freelance' },
      'bridge/setCampaign': { type: 'bridge/error', ok: false, error: 'switch failed' },
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.createCampaign('freelance')).rejects.toThrow(
        /could not be activated.*switch failed/s,
      );
    });

    expect(result.current.campaign).toBe('default');
    expect(result.current.campaigns).toEqual(['default', 'freelance']);
    expect(result.current.creating).toBe(false);
  });

  it('falls back to an activation error for an unexpected switch reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/createCampaign': { type: 'bridge/createCampaign', ok: true, campaign: 'freelance' },
      'bridge/setCampaign': status('http://a/mcp'),
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.createCampaign('freelance')).rejects.toThrow(
        /could not be activated/,
      );
    });
  });

  it('falls back to an activation error when the bridge transport fails on switch', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/createCampaign': { type: 'bridge/createCampaign', ok: true, campaign: 'freelance' },
      'bridge/setCampaign': () => Promise.reject(new Error('extension gone')),
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.createCampaign('freelance')).rejects.toThrow(
        /could not be activated/,
      );
    });
  });
});

describe('campaign rename', () => {
  it('renames the campaign and reloads the bridge state', async () => {
    let statusCalls = 0;
    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        return status('http://a/mcp', true, statusCalls === 1 ? 'default' : 'renamed');
      },
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'renamed' }],
      },
      'bridge/renameCampaign': {
        type: 'bridge/renameCampaign',
        ok: true,
        from: 'default',
        to: 'renamed',
        campaigns: [{ name: 'renamed' }],
      },
    };
    const { result } = await mount();

    await act(async () => {
      await result.current.renameCampaign('default', 'renamed');
    });

    expect(send).toHaveBeenCalledWith({
      type: 'bridge/renameCampaign',
      from: 'default',
      to: 'renamed',
    });
    expect(result.current.campaign).toBe('renamed');
    expect(result.current.campaigns).toEqual(['default', 'renamed']);
    expect(statusCalls).toBe(2);
  });

  it('rejects the rename when the post-rename refresh fails', async () => {
    let statusCalls = 0;
    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        if (statusCalls === 1) {
          return status('http://a/mcp', true, 'default');
        }
        return Promise.reject(new Error('refresh failed'));
      },
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'renamed' }],
      },
      'bridge/renameCampaign': {
        type: 'bridge/renameCampaign',
        ok: true,
        from: 'default',
        to: 'renamed',
        campaigns: [{ name: 'renamed' }],
      },
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.renameCampaign('default', 'renamed')).rejects.toThrow(
        /did not confirm the new campaign/,
      );
    });

    expect(result.current.campaign).toBe('default');
    expect(result.current.renaming).toBe(false);
  });

  it('exposes renaming while the rename and its refresh are in flight', async () => {
    let releaseRename!: (value: unknown) => void;
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': {
        type: 'bridge/campaigns',
        ok: true,
        campaigns: [{ name: 'default' }, { name: 'renamed' }],
      },
      'bridge/renameCampaign': () => new Promise((resolve) => (releaseRename = resolve)),
    };
    const { result } = await mount();

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.renameCampaign('default', 'renamed');
    });

    expect(result.current.renaming).toBe(true);

    await act(async () => {
      releaseRename({ type: 'bridge/renameCampaign', ok: true, from: 'default', to: 'renamed' });
      await pending;
    });

    expect(result.current.renaming).toBe(false);
  });

  it('surfaces the bridge error when it refuses the rename', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/renameCampaign': {
        type: 'bridge/renameCampaign',
        ok: false,
        error: 'campaign "renamed" already exists',
      },
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.renameCampaign('default', 'renamed')).rejects.toThrow(
        'campaign "renamed" already exists',
      );
    });

    expect(result.current.campaign).toBe('default');
    expect(result.current.renaming).toBe(false);
  });

  it('falls back to a generic error for an unexpected rename reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/renameCampaign': status('http://a/mcp'),
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.renameCampaign('default', 'renamed')).rejects.toThrow(
        'Could not rename the campaign.',
      );
    });
  });

  it('falls back to a generic error when the bridge sends no reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/renameCampaign': null,
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.renameCampaign('default', 'renamed')).rejects.toThrow(
        'Could not rename the campaign.',
      );
    });
  });

  it('falls back to a generic error when the bridge transport fails', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/renameCampaign': () => Promise.reject(new Error('extension gone')),
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.renameCampaign('default', 'renamed')).rejects.toThrow(
        'Could not reach the extension.',
      );
    });
  });
});

describe('campaign rename bridge error reply', () => {
  it('surfaces a generic bridge error reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/renameCampaign': { type: 'bridge/error', ok: false, error: 'extension is busy' },
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.renameCampaign('default', 'renamed')).rejects.toThrow(
        'extension is busy',
      );
    });
  });
});

describe('campaign delete', () => {
  it('deletes the campaign and reloads the bridge state', async () => {
    let campaignListCalls = 0;
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': () => {
        campaignListCalls += 1;
        return {
          type: 'bridge/campaigns',
          ok: true,
          campaigns:
            campaignListCalls === 1
              ? [{ name: 'default' }, { name: 'freelance' }]
              : [{ name: 'default' }],
        };
      },
      'bridge/removeCampaign': {
        type: 'bridge/removeCampaign',
        ok: true,
        campaign: 'freelance',
        campaigns: [{ name: 'default' }],
      },
    };
    const { result } = await mount();

    let removed: Awaited<ReturnType<typeof result.current.removeCampaign>> | undefined;
    await act(async () => {
      removed = await result.current.removeCampaign('freelance');
    });

    expect(send).toHaveBeenCalledWith({ type: 'bridge/removeCampaign', campaign: 'freelance' });
    expect(removed).toEqual({ removed: true, refreshed: true });
    expect(result.current.campaign).toBe('default');
    expect(result.current.campaigns).toEqual(['default']);
    expect(result.current.deleting).toBe(false);
    expect(campaignListCalls).toBe(2);
  });

  it('exposes deleting while the deletion and its refresh are in flight', async () => {
    let releaseRemoval!: (value: unknown) => void;
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/removeCampaign': () => new Promise((resolve) => (releaseRemoval = resolve)),
    };
    const { result } = await mount();

    let pending!: Promise<Awaited<ReturnType<typeof result.current.removeCampaign>>>;
    act(() => {
      pending = result.current.removeCampaign('freelance');
    });

    expect(result.current.deleting).toBe(true);

    await act(async () => {
      releaseRemoval({ type: 'bridge/removeCampaign', ok: true, campaign: 'freelance' });
      await pending;
    });

    expect(result.current.deleting).toBe(false);
  });

  it('surfaces the bridge error when it refuses the deletion', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/removeCampaign': {
        type: 'bridge/removeCampaign',
        ok: false,
        error: 'refusing to remove the active campaign "default"; switch to another campaign first',
      },
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.removeCampaign('default')).rejects.toThrow(
        'refusing to remove the active campaign "default"; switch to another campaign first',
      );
    });

    expect(result.current.campaign).toBe('default');
    expect(result.current.deleting).toBe(false);
  });

  it('surfaces a generic bridge error reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/removeCampaign': { type: 'bridge/error', ok: false, error: 'extension is busy' },
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.removeCampaign('freelance')).rejects.toThrow('extension is busy');
    });
  });

  it('falls back to a generic error for an unexpected deletion reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/removeCampaign': status('http://a/mcp'),
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.removeCampaign('freelance')).rejects.toThrow(
        'Could not delete the campaign.',
      );
    });
  });

  it('falls back to a generic error when the bridge sends no deletion reply', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/removeCampaign': null,
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.removeCampaign('freelance')).rejects.toThrow(
        'Could not delete the campaign.',
      );
    });
  });

  it('falls back to a generic error when the bridge transport fails', async () => {
    responses = {
      'bridge/status': status('http://a/mcp'),
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/removeCampaign': () => Promise.reject(new Error('extension gone')),
    };
    const { result } = await mount();

    await act(async () => {
      await expect(result.current.removeCampaign('freelance')).rejects.toThrow(
        'Could not reach the extension.',
      );
    });
  });

  it('reports a confirmed removal when the post-deletion refresh fails', async () => {
    let statusCalls = 0;
    responses = {
      'bridge/status': () => {
        statusCalls += 1;
        if (statusCalls === 1) return status('http://a/mcp');
        return Promise.reject(new Error('refresh failed'));
      },
      'bridge/campaigns': { type: 'bridge/campaigns', ok: true, campaigns: [{ name: 'default' }] },
      'bridge/removeCampaign': {
        type: 'bridge/removeCampaign',
        ok: true,
        campaign: 'freelance',
        campaigns: [{ name: 'default' }],
      },
    };
    const { result } = await mount();

    let removed: Awaited<ReturnType<typeof result.current.removeCampaign>> | undefined;
    await act(async () => {
      removed = await result.current.removeCampaign('freelance');
    });

    expect(removed).toEqual({ removed: true, refreshed: false });
    expect(result.current.deleting).toBe(false);
  });
});
