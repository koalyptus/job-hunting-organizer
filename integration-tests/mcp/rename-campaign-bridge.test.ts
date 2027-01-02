// @vitest-environment node
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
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
 * End-to-end check of the campaign rename bridge: the real background worker,
 * the real MCP client, a real MCP HTTP server and a real temp data root.
 *
 * The extension never touches the filesystem; every call goes through
 * `jho mcp --http`, so this test drives the same path the Settings UI will use
 * once #193 lands.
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

/** Campaign config the rename must carry with the folder. */
const OLD_CONFIG = {
  version: 1,
  profile: { path: '/profiles/me.md' },
  cv: { path: '/cv/me.pdf' },
  linkedin: { url: 'https://lnkd.in/me' },
  applied: { dir: '' },
  knowledgeBase: { dir: '' },
};

type RenameSuccess = Extract<BridgeResponse, { type: 'bridge/renameCampaign'; ok: true }>;
type RenameFailure = Extract<BridgeResponse, { type: 'bridge/renameCampaign'; ok: false }>;

function isRenameResponse(
  response: unknown,
): response is Extract<BridgeResponse, { type: 'bridge/renameCampaign' }> {
  return (
    typeof response === 'object' &&
    response !== null &&
    (response as { type?: unknown }).type === 'bridge/renameCampaign'
  );
}

function okRename(response: unknown): RenameSuccess {
  expect(isRenameResponse(response)).toBe(true);
  if (!isRenameResponse(response) || !response.ok) {
    throw new Error('rename did not succeed');
  }
  return response;
}

function refusedRename(response: unknown): RenameFailure {
  expect(isRenameResponse(response)).toBe(true);
  if (!isRenameResponse(response) || response.ok) {
    throw new Error('expected a refusal');
  }
  return response;
}

function isCampaignConfigResponse(
  response: unknown,
): response is Extract<BridgeResponse, { type: 'bridge/campaignConfig' }> {
  return (
    typeof response === 'object' &&
    response !== null &&
    (response as { type?: unknown }).type === 'bridge/campaignConfig'
  );
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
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

async function startFixture(): Promise<Fixture> {
  const env = await createTestCampaign('old');
  const restoreEnv = setupTestEnv(env.configHome, env.dataRoot);

  // A distinctive config so the test proves the folder, and its config, moved.
  await writeFile(
    join(env.dataRoot, 'campaigns', 'old', 'config.json'),
    JSON.stringify(OLD_CONFIG),
  );

  const buildServer = () => {
    const server = createServer();
    registerTools(server, createStore(), 'http');
    return server;
  };
  const http = await startHttpServer(buildServer, 0, '127.0.0.1');
  const port = (http.address() as AddressInfo).port;

  const storage = new Map<string, string>([
    [BRIDGE_URL_KEY, `http://127.0.0.1:${port}/mcp`],
    [CAMPAIGN_KEY, 'old'],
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

describe('rename_campaign through the extension bridge', () => {
  let fx: Fixture | undefined;

  beforeEach(async () => {
    fx = await startFixture();
  });

  afterEach(async () => {
    if (fx !== undefined) {
      await fx.close();
    }
  });

  it('renames the active campaign, moves its config and repoints the extension', async () => {
    const renamed = okRename(
      await fx!.listener({ type: 'bridge/renameCampaign', from: 'old', to: 'new' }),
    );

    expect(renamed.from).toBe('old');
    expect(renamed.to).toBe('new');
    expect(renamed.campaigns?.map((campaign: { name: string }) => campaign.name)).toEqual(['new']);

    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'new'))).toBe(true);
    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'old'))).toBe(false);
    expect(fx.storage.get(CAMPAIGN_KEY)).toBe('new');

    const config = JSON.parse(
      await readFile(join(fx!.dataRoot, 'campaigns', 'new', 'config.json'), 'utf8'),
    ) as { cv: { path: string } };
    expect(config.cv.path).toBe('/cv/me.pdf');

    // The extension follows the rename and the MCP config cache was cleared,
    // so reading the new campaign returns the moved config.
    const cfg = (await fx!.listener({ type: 'bridge/campaignConfig' })) as unknown;
    expect(isCampaignConfigResponse(cfg)).toBe(true);
    if (!isCampaignConfigResponse(cfg) || !cfg.ok) {
      throw new Error('campaign config read failed');
    }
    // Over HTTP absolute paths are redacted; the stored config still carries
    // the real path, asserted above.
    expect(cfg.cvPath).toBe('[REDACTED]');
  });

  it('refuses a rename whose source is not the active campaign', async () => {
    const refused = refusedRename(
      await fx!.listener({ type: 'bridge/renameCampaign', from: 'other', to: 'new' }),
    );

    expect(refused.error).toContain('active campaign is "old"');

    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'old'))).toBe(true);
    expect(fx.storage.get(CAMPAIGN_KEY)).toBe('old');
  });

  it('surfaces an invalid new name and leaves the campaign in place', async () => {
    const refused = refusedRename(
      await fx!.listener({ type: 'bridge/renameCampaign', from: 'old', to: 'bad name' }),
    );

    expect(refused.error).toContain('invalid campaign name');

    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'old'))).toBe(true);
    expect(fx.storage.get(CAMPAIGN_KEY)).toBe('old');
  });

  it('surfaces a collision and leaves the campaign in place', async () => {
    await mkdir(join(fx!.dataRoot, 'campaigns', 'taken'), { recursive: true });

    const refused = refusedRename(
      await fx!.listener({ type: 'bridge/renameCampaign', from: 'old', to: 'taken' }),
    );

    expect(refused.error).toContain('already exists');

    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'old'))).toBe(true);
    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'taken'))).toBe(true);
    expect(fx.storage.get(CAMPAIGN_KEY)).toBe('old');
  });

  it('surfaces a missing source campaign', async () => {
    fx!.storage.set(CAMPAIGN_KEY, 'ghost');

    const refused = refusedRename(
      await fx!.listener({ type: 'bridge/renameCampaign', from: 'ghost', to: 'new' }),
    );

    expect(refused.error).toContain('not found');

    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'old'))).toBe(true);
    expect(fx.storage.get(CAMPAIGN_KEY)).toBe('ghost');
  });
});
