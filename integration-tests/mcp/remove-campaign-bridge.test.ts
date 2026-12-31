// @vitest-environment node
import { access, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startHttpServer } from '../../src/mcp/http-server.js';
import { createServer } from '../../src/mcp/server.js';
import { registerTools } from '../../src/mcp/tools.js';
import { createStore } from '../../src/storage/index.js';
import type { BridgeResponse } from '../../browser-extension/src/bridge/messages';
import { createTestCampaign, cleanupTestDir, setupTestEnv } from '../helpers.js';

/**
 * End-to-end check of the campaign removal bridge: the real background worker,
 * the real MCP client, a real MCP HTTP server and a real temp data root.
 *
 * The extension never touches the filesystem; every call goes through
 * `jho mcp --http`. This proves a non-active campaign can be removed through
 * the bridge while the active campaign and the extension's stored campaign
 * stay intact, and that the active/last-campaign refusals leave data in place.
 */

type Listener = (message: unknown) => Promise<unknown>;

interface Fixture {
  dataRoot: string;
  storage: Map<string, string>;
  listener: Listener;
  restoreEnv: () => void;
  close: () => Promise<void>;
}

const BRIDGE_URL_KEY = 'bridgeUrl';
const CAMPAIGN_KEY = 'campaign';

type RemoveSuccess = Extract<BridgeResponse, { type: 'bridge/removeCampaign'; ok: true }>;
type RemoveFailure = Extract<BridgeResponse, { type: 'bridge/removeCampaign'; ok: false }>;

function isRemoveResponse(
  response: unknown,
): response is Extract<BridgeResponse, { type: 'bridge/removeCampaign' }> {
  return (
    typeof response === 'object' &&
    response !== null &&
    (response as { type?: unknown }).type === 'bridge/removeCampaign'
  );
}

function okRemove(response: unknown): RemoveSuccess {
  expect(isRemoveResponse(response)).toBe(true);
  if (!isRemoveResponse(response) || !response.ok) {
    throw new Error('removal did not succeed');
  }
  return response;
}

function refusedRemove(response: unknown): RemoveFailure {
  expect(isRemoveResponse(response)).toBe(true);
  if (!isRemoveResponse(response) || response.ok) {
    throw new Error('expected a refusal');
  }
  return response;
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/** Minimal campaign config so `list_campaigns` sees a valid campaign. */
const CAMPAIGN_CONFIG = {
  version: 1,
  profile: { path: '' },
  cv: { path: '' },
  linkedin: { url: '' },
  applied: { dir: '' },
  knowledgeBase: { dir: '' },
};

async function createSecondCampaign(dataRoot: string): Promise<void> {
  const dir = join(dataRoot, 'campaigns', 'freelance');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'config.json'), JSON.stringify(CAMPAIGN_CONFIG));
}

/**
 * Load the real background worker against an in-memory extension storage.
 *
 * The MCP client is deliberately not mocked: the worker must reach the real
 * bridge, exactly as the extension does in a browser.
 */
async function loadBackground(storage: Map<string, string>): Promise<Listener> {
  vi.resetModules();

  const g = globalThis as unknown as Record<string, unknown>;
  let listener: Listener | undefined;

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
            if (storage.has(key)) {
              out[key] = storage.get(key) as string;
            }
          }

          return out;
        },
        set: async (items: Record<string, string>) => {
          for (const [key, value] of Object.entries(items)) {
            storage.set(key, value);
          }
        },
      },
    },
  };

  await import('../../browser-extension/entrypoints/background');

  if (listener === undefined) {
    throw new Error('background did not register a message listener');
  }
  return listener;
}

async function startFixture(options: { withSecondCampaign?: boolean } = {}): Promise<Fixture> {
  const env = await createTestCampaign('default');
  const restoreEnv = setupTestEnv(env.configHome, env.dataRoot);

  if (options.withSecondCampaign) {
    await createSecondCampaign(env.dataRoot);
  }

  const buildServer = () => {
    const server = createServer();
    registerTools(server, createStore(), 'http');
    return server;
  };
  const http = await startHttpServer(buildServer, 0, '127.0.0.1');
  const port = (http.address() as AddressInfo).port;

  const storage = new Map<string, string>([
    [BRIDGE_URL_KEY, `http://127.0.0.1:${port}/mcp`],
    [CAMPAIGN_KEY, 'default'],
  ]);
  const listener = await loadBackground(storage);

  return {
    dataRoot: env.dataRoot,
    storage,
    listener,
    restoreEnv,
    close: async () => {
      http.closeAllConnections?.();
      await new Promise<void>((resolve, reject) => {
        http.close((err) => (err ? reject(err) : resolve()));
      });
      restoreEnv();
      await cleanupTestDir(env.testHome);
    },
  };
}

describe('remove_campaign through the extension bridge', () => {
  let fx: Fixture | undefined;

  beforeEach(async () => {
    fx = await startFixture({ withSecondCampaign: true });
  });

  afterEach(async () => {
    if (fx !== undefined) {
      await fx.close();
    }
  });

  it('removes a non-active campaign, refreshes the list and keeps the active campaign', async () => {
    const removed = okRemove(
      await fx!.listener({ type: 'bridge/removeCampaign', campaign: 'freelance' }),
    );

    expect(removed.campaign).toBe('freelance');
    expect(removed.campaigns?.map((campaign: { name: string }) => campaign.name)).toEqual([
      'default',
    ]);

    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'freelance'))).toBe(false);
    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'default'))).toBe(true);
    expect(fx!.storage.get(CAMPAIGN_KEY)).toBe('default');

    const listed = (await fx!.listener({ type: 'bridge/campaigns' })) as unknown;
    expect(listed).toEqual({
      type: 'bridge/campaigns',
      ok: true,
      campaigns: [{ name: 'default', applicationCount: 0 }],
    });
  });

  it('refuses to remove the active campaign and leaves it intact', async () => {
    const refused = refusedRemove(
      await fx!.listener({ type: 'bridge/removeCampaign', campaign: 'default' }),
    );

    expect(refused.error).toContain('active campaign');
    expect(refused.error).toContain('switch to another campaign first');

    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'default'))).toBe(true);
    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'freelance'))).toBe(true);
    expect(fx!.storage.get(CAMPAIGN_KEY)).toBe('default');

    const listed = (await fx!.listener({ type: 'bridge/campaigns' })) as unknown;
    expect(listed).toEqual({
      type: 'bridge/campaigns',
      ok: true,
      campaigns: [
        { name: 'default', applicationCount: 0 },
        { name: 'freelance', applicationCount: 0 },
      ],
    });
  });

  it('refuses to remove the last campaign when the active campaign is stale', async () => {
    await fx!.close();
    fx = await startFixture();

    // The extension points at a campaign that no longer exists; deleting the
    // only remaining one would leave it without a campaign to switch to.
    fx!.storage.set(CAMPAIGN_KEY, 'ghost');

    const refused = refusedRemove(
      await fx!.listener({ type: 'bridge/removeCampaign', campaign: 'default' }),
    );

    expect(refused.error).toContain('last campaign');
    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'default'))).toBe(true);
    expect(fx!.storage.get(CAMPAIGN_KEY)).toBe('ghost');
  });

  it('surfaces a missing campaign and leaves the folders in place', async () => {
    const refused = refusedRemove(
      await fx!.listener({ type: 'bridge/removeCampaign', campaign: 'ghost' }),
    );

    expect(refused.error).toContain('not found');

    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'default'))).toBe(true);
    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'freelance'))).toBe(true);
    expect(fx!.storage.get(CAMPAIGN_KEY)).toBe('default');
  });

  it('rejects a missing or empty campaign name at the message guard', async () => {
    expect(await fx!.listener({ type: 'bridge/removeCampaign' })).toEqual({
      type: 'bridge/error',
      ok: false,
      error: 'invalid bridge message',
    });
    expect(await fx!.listener({ type: 'bridge/removeCampaign', campaign: '' })).toEqual({
      type: 'bridge/error',
      ok: false,
      error: 'invalid bridge message',
    });

    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'default'))).toBe(true);
    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'freelance'))).toBe(true);
  });

  it('removes a campaign that was active before the extension switched', async () => {
    await fx!.listener({ type: 'bridge/setCampaign', campaign: 'freelance' });

    const removed = okRemove(
      await fx!.listener({ type: 'bridge/removeCampaign', campaign: 'default' }),
    );

    expect(removed.campaign).toBe('default');
    expect(fx!.storage.get(CAMPAIGN_KEY)).toBe('freelance');
    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'default'))).toBe(false);
    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'freelance'))).toBe(true);
  });
});
