// @vitest-environment node
import { access, readFile, writeFile } from 'node:fs/promises';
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
 * End-to-end check of the campaign creation bridge: the real background worker,
 * the real MCP client, a real MCP HTTP server and a real temp data root.
 *
 * The extension never touches the filesystem; every call goes through
 * `jho mcp --http`. This proves the created campaign matches the campaign-side
 * half of `jho init <name> --yes` and that creating one does not rewrite the
 * global config.
 */

type Listener = (message: unknown) => Promise<unknown>;

interface Fixture {
  dataRoot: string;
  configHome: string;
  storage: Map<string, string>;
  listener: Listener;
  restoreEnv: () => void;
  close: () => Promise<void>;
}

const BRIDGE_URL_KEY = 'bridgeUrl';
const CAMPAIGN_KEY = 'campaign';

type CreateSuccess = Extract<BridgeResponse, { type: 'bridge/createCampaign'; ok: true }>;
type CreateFailure = Extract<BridgeResponse, { type: 'bridge/createCampaign'; ok: false }>;

function isCreateResponse(
  response: unknown,
): response is Extract<BridgeResponse, { type: 'bridge/createCampaign' }> {
  return (
    typeof response === 'object' &&
    response !== null &&
    (response as { type?: unknown }).type === 'bridge/createCampaign'
  );
}

function okCreate(response: unknown): CreateSuccess {
  expect(isCreateResponse(response)).toBe(true);
  if (!isCreateResponse(response) || !response.ok) {
    throw new Error('create did not succeed');
  }
  return response;
}

function refusedCreate(response: unknown): CreateFailure {
  expect(isCreateResponse(response)).toBe(true);
  if (!isCreateResponse(response) || response.ok) {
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
  const env = await createTestCampaign('default');
  const restoreEnv = setupTestEnv(env.configHome, env.dataRoot);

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
    configHome: env.configHome,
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

describe('create_campaign through the extension bridge', () => {
  let fx: Fixture | undefined;

  beforeEach(async () => {
    fx = await startFixture();
  });

  afterEach(async () => {
    if (fx !== undefined) {
      await fx.close();
    }
  });

  it('creates the campaign with the init-equivalent skeleton and leaves global settings alone', async () => {
    const globalConfigPath = join(fx!.configHome, 'config.json');
    const globalBefore = await readFile(globalConfigPath, 'utf8');

    const created = okCreate(
      await fx!.listener({ type: 'bridge/createCampaign', campaign: 'freelance' }),
    );

    expect(created.campaign).toBe('freelance');
    expect(created.campaigns?.map((campaign: { name: string }) => campaign.name).sort()).toEqual([
      'default',
      'freelance',
    ]);

    const campaignRoot = join(fx!.dataRoot, 'campaigns', 'freelance');
    expect(await pathExists(join(campaignRoot, 'config.json'))).toBe(true);
    expect(await pathExists(join(campaignRoot, 'profile.md'))).toBe(true);
    expect(await pathExists(join(campaignRoot, 'knowledge-base', 'my-voice.md'))).toBe(true);

    const config = JSON.parse(await readFile(join(campaignRoot, 'config.json'), 'utf8')) as {
      version: number;
      cv: { path: string };
      linkedin: { url: string };
      knowledgeBase: { dir: string };
    };
    expect(config.version).toBe(2);
    expect(config).not.toHaveProperty('profile');
    expect(config.knowledgeBase.dir).toBe(join(campaignRoot, 'knowledge-base'));
    expect(config.cv.path).toBe('');
    expect(config.linkedin.url).toBe('');

    // Skeleton profile, not an LLM build.
    expect(await readFile(join(campaignRoot, 'profile.md'), 'utf8')).toContain('## Target roles');

    // Creating does not switch the extension's active campaign.
    expect(fx!.storage.get(CAMPAIGN_KEY)).toBe('default');

    // No init side effects: the global config is byte-for-byte unchanged.
    expect(await readFile(globalConfigPath, 'utf8')).toBe(globalBefore);
  });

  it('refuses a duplicate and leaves the existing campaign untouched', async () => {
    const existingProfile = join(fx!.dataRoot, 'campaigns', 'default', 'profile.md');
    await writeFile(existingProfile, '# sentinel\n');

    const refused = refusedCreate(
      await fx!.listener({ type: 'bridge/createCampaign', campaign: 'default' }),
    );

    expect(refused.error).toContain('already exists');
    // A duplicate must not reinitialize the campaign (which is what `init` does).
    expect(await readFile(existingProfile, 'utf8')).toBe('# sentinel\n');
    expect(fx!.storage.get(CAMPAIGN_KEY)).toBe('default');

    const campaigns = (await fx!.listener({ type: 'bridge/campaigns' })) as unknown;
    expect(campaigns).toEqual({
      type: 'bridge/campaigns',
      ok: true,
      campaigns: [{ name: 'default', applicationCount: 0 }],
    });
  });

  it('refuses an invalid name and creates nothing', async () => {
    const refused = refusedCreate(
      await fx!.listener({ type: 'bridge/createCampaign', campaign: 'bad name' }),
    );

    expect(refused.error).toContain('invalid campaign name');
    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'bad name'))).toBe(false);
  });

  it('rejects an empty name at the message guard without calling the backend', async () => {
    const response = await fx!.listener({ type: 'bridge/createCampaign', campaign: '' });

    expect(response).toEqual({ type: 'bridge/error', ok: false, error: 'invalid bridge message' });
  });

  it('creates a second campaign alongside the first', async () => {
    okCreate(await fx!.listener({ type: 'bridge/createCampaign', campaign: 'freelance' }));
    const second = okCreate(
      await fx!.listener({ type: 'bridge/createCampaign', campaign: 'contract' }),
    );

    expect(second.campaign).toBe('contract');
    expect(second.campaigns?.map((campaign: { name: string }) => campaign.name).sort()).toEqual([
      'contract',
      'default',
      'freelance',
    ]);
    expect(await pathExists(join(fx!.dataRoot, 'campaigns', 'contract', 'profile.md'))).toBe(true);
  });
});
