import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { chmod, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import {
  Client,
  InMemoryTransport,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { createServer } from '../../src/mcp/server.js';
import { registerTools } from '../../src/mcp/tools.js';
import { createStore } from '../../src/storage/index.js';
import { startHttpServer } from '../../src/mcp/http-server.js';
import { createTestCampaign, setupTestEnv, cleanupTestDir } from '../helpers.js';

function text(result: { content: readonly { type: string; text?: string }[] }): string {
  const item = result.content[0];
  if (!item || item.type !== 'text' || item.text === undefined) {
    throw new Error('Expected text content');
  }
  return item.text;
}

describe('KB MCP tools through the real HTTP server', () => {
  let env: Awaited<ReturnType<typeof createTestCampaign>>;
  let restore: () => void;

  beforeEach(async () => {
    env = await createTestCampaign();
    restore = setupTestEnv(env.configHome, env.dataRoot);
  });

  afterEach(async () => {
    restore();
    await cleanupTestDir(env.testHome);
  });

  it('redacts source paths from kb_update over HTTP', async () => {
    const campaignDir = join(env.dataRoot, 'campaigns', 'default');
    const sourceDir = join(env.testHome, 'source');
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, 'source.md'), '# Source\n\nCV content.');
    const missingDir = join(env.testHome, 'missing-source');
    const configPath = join(campaignDir, 'config.json');
    const config = JSON.parse(await readFile(configPath, 'utf8')) as {
      knowledgeBase: { dir: string; sources?: string[] };
    };
    config.knowledgeBase.sources = [sourceDir, missingDir];
    await writeFile(configPath, JSON.stringify(config));

    const buildServer = () => {
      const server = createServer();
      registerTools(server, createStore(), 'http');
      return server;
    };
    const http = await startHttpServer(buildServer, 0, '127.0.0.1');
    const address = http.address();
    if (!address || typeof address === 'string') {
      await new Promise<void>((resolve) => http.close(() => resolve()));
      throw new Error('Expected a TCP address');
    }
    const port = (address as AddressInfo).port;

    const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`));
    const client = new Client({ name: 'kb-update-redact-test', version: '1.0.0' });
    await client.connect(transport);

    try {
      const result = await client.callTool({
        name: 'kb_update',
        arguments: { campaign: 'default' },
      });
      expect(result.isError ?? false).toBe(false);
      const payloadText = text(result);
      const parsed = JSON.parse(payloadText);
      expect(parsed.ok).toBe(true);
      expect(parsed.present).toContain('source.md');
      expect(parsed.ingestedSources).toEqual([]);
      expect(parsed.skippedSources).toEqual([]);
      expect(parsed.ingestedSourceCount).toBe(1);
      expect(parsed.skippedSourceCount).toBe(1);
      expect(payloadText).not.toContain(sourceDir);
      expect(payloadText).not.toContain(missingDir);
    } finally {
      await client.close();
      http.closeAllConnections?.();
      await new Promise<void>((resolve) => http.close(() => resolve()));
    }
  });

  it('exposes the base64 tool but not the path-based tool or kb_sources over HTTP', async () => {
    const buildServer = () => {
      const server = createServer();
      registerTools(server, createStore(), 'http');
      return server;
    };
    const http = await startHttpServer(buildServer, 0, '127.0.0.1');
    const address = http.address();
    if (!address || typeof address === 'string') {
      await new Promise<void>((resolve) => http.close(() => resolve()));
      throw new Error('Expected a TCP address');
    }
    const port = (address as AddressInfo).port;

    const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`));
    const client = new Client({ name: 'kb-transport-test', version: '1.0.0' });
    await client.connect(transport);

    try {
      const { tools } = await client.listTools();
      const names = tools.map((tool) => tool.name);
      expect(names).toContain('kb_add_files');
      expect(names).toContain('kb_update');
      expect(names).not.toContain('kb_add');
      expect(names).not.toContain('kb_sources');

      const result = await client.callTool({
        name: 'kb_add_files',
        arguments: {
          campaign: 'default',
          files: [
            {
              name: 'http-note.md',
              dataBase64: Buffer.from('http note', 'utf8').toString('base64'),
            },
          ],
        },
      });
      expect(result.isError ?? false).toBe(false);
      const parsed = JSON.parse(text(result));
      expect(parsed.ok).toBe(true);
      expect(parsed.copied).toEqual(['http-note.md']);
      await expect(
        readFile(
          join(env.dataRoot, 'campaigns', 'default', 'knowledge-base', 'http-note.md'),
          'utf8',
        ),
      ).resolves.toBe('http note');
    } finally {
      await client.close();
      http.closeAllConnections?.();
      await new Promise<void>((resolve) => http.close(() => resolve()));
    }
  });

  it('redacts absolute paths from read_campaign_config over HTTP', async () => {
    const campaignDir = join(env.dataRoot, 'campaigns', 'default');
    const configPath = join(campaignDir, 'config.json');
    const config = JSON.parse(await readFile(configPath, 'utf8')) as {
      cv: { path: string };
      knowledgeBase: { dir: string; sources?: string[] };
    };
    config.cv.path = join(env.testHome, 'cv.md');
    config.knowledgeBase.dir = join(env.testHome, 'kb-custom');
    config.knowledgeBase.sources = [join(env.testHome, 'source')];
    await writeFile(configPath, JSON.stringify(config));

    const buildServer = () => {
      const server = createServer();
      registerTools(server, createStore(), 'http');
      return server;
    };
    const http = await startHttpServer(buildServer, 0, '127.0.0.1');
    const address = http.address();
    if (!address || typeof address === 'string') {
      await new Promise<void>((resolve) => http.close(() => resolve()));
      throw new Error('Expected a TCP address');
    }
    const port = (address as AddressInfo).port;

    const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`));
    const client = new Client({ name: 'read-config-redact-test', version: '1.0.0' });
    await client.connect(transport);

    try {
      const result = await client.callTool({
        name: 'read_campaign_config',
        arguments: { campaign: 'default' },
      });
      expect(result.isError ?? false).toBe(false);
      const payloadText = text(result);
      const parsed = JSON.parse(payloadText);
      expect(parsed.cv.path).toBe('[REDACTED]');
      expect(parsed.knowledgeBase.dir).toBe('[REDACTED]');
      expect(parsed.knowledgeBase.sources).toEqual(['[REDACTED]']);
      expect(payloadText).not.toContain(env.testHome);
    } finally {
      await client.close();
      http.closeAllConnections?.();
      await new Promise<void>((resolve) => http.close(() => resolve()));
    }
  });

  it('returns a generic error without source paths when a source is unreadable', async ({
    skip,
  }) => {
    const campaignDir = join(env.dataRoot, 'campaigns', 'default');
    const kbDir = join(campaignDir, 'knowledge-base');
    await mkdir(kbDir, { recursive: true });
    const sourceDir = join(env.testHome, 'source');
    await mkdir(sourceDir, { recursive: true });
    const sourceFile = join(sourceDir, 'source.md');
    await writeFile(sourceFile, '# Source\n\nCV content.');
    await chmod(sourceFile, 0o000);

    // Root and some Windows setups ignore the mode; the hard-copy-failure path
    // is not reproducible there, so skip rather than assert a false result.
    try {
      await readFile(sourceFile, 'utf8');
      skip();
      return;
    } catch {
      // Expected: the source is unreadable.
    }

    const configPath = join(campaignDir, 'config.json');
    const config = JSON.parse(await readFile(configPath, 'utf8')) as {
      knowledgeBase: { dir: string; sources?: string[] };
    };
    config.knowledgeBase.sources = [sourceDir];
    await writeFile(configPath, JSON.stringify(config));

    const buildServer = () => {
      const server = createServer();
      registerTools(server, createStore(), 'http');
      return server;
    };
    const http = await startHttpServer(buildServer, 0, '127.0.0.1');
    const address = http.address();
    if (!address || typeof address === 'string') {
      await new Promise<void>((resolve) => http.close(() => resolve()));
      throw new Error('Expected a TCP address');
    }
    const port = (address as AddressInfo).port;

    const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`));
    const client = new Client({ name: 'kb-update-error-redact-test', version: '1.0.0' });
    await client.connect(transport);

    try {
      const result = await client.callTool({
        name: 'kb_update',
        arguments: { campaign: 'default' },
      });
      expect(result.isError).toBe(true);
      const payloadText = text(result);
      expect(payloadText).toContain('kb_update failed');
      expect(payloadText).not.toContain(sourceDir);
    } finally {
      await client.close();
      http.closeAllConnections?.();
      await new Promise<void>((resolve) => http.close(() => resolve()));
    }
  });

  it('redacts absolute paths from read_config over HTTP', async () => {
    const globalConfigPath = join(env.configHome, 'config.json');
    const globalConfig = JSON.parse(await readFile(globalConfigPath, 'utf8')) as {
      dataRoot: string;
      logging?: Record<string, unknown>;
    };
    globalConfig.dataRoot = join(env.testHome, 'data');
    globalConfig.logging = { ...globalConfig.logging, file: join(env.testHome, 'jho.log') };
    await writeFile(globalConfigPath, JSON.stringify(globalConfig));

    const buildServer = () => {
      const server = createServer();
      registerTools(server, createStore(), 'http');
      return server;
    };
    const http = await startHttpServer(buildServer, 0, '127.0.0.1');
    const address = http.address();
    if (!address || typeof address === 'string') {
      await new Promise<void>((resolve) => http.close(() => resolve()));
      throw new Error('Expected a TCP address');
    }
    const port = (address as AddressInfo).port;

    const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`));
    const client = new Client({ name: 'read-config-test', version: '1.0.0' });
    await client.connect(transport);

    try {
      const result = await client.callTool({ name: 'read_config', arguments: {} });
      expect(result.isError ?? false).toBe(false);
      const payloadText = text(result);
      const parsed = JSON.parse(payloadText);
      expect(parsed.dataRoot).toBe('[REDACTED]');
      expect(parsed.logging.file).toBe('[REDACTED]');
      expect(payloadText).not.toContain(env.testHome);
    } finally {
      await client.close();
      http.closeAllConnections?.();
      await new Promise<void>((resolve) => http.close(() => resolve()));
    }
  });

  it('does not register read_logs or get_root over HTTP', async () => {
    const buildServer = () => {
      const server = createServer();
      registerTools(server, createStore(), 'http');
      return server;
    };
    const http = await startHttpServer(buildServer, 0, '127.0.0.1');
    const address = http.address();
    if (!address || typeof address === 'string') {
      await new Promise<void>((resolve) => http.close(() => resolve()));
      throw new Error('Expected a TCP address');
    }
    const port = (address as AddressInfo).port;

    const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`));
    const client = new Client({ name: 'read-logs-gate-test', version: '1.0.0' });
    await client.connect(transport);

    try {
      const { tools } = await client.listTools();
      const names = tools.map((tool) => tool.name);
      expect(names).not.toContain('read_logs');
      expect(names).not.toContain('get_root');
    } finally {
      await client.close();
      http.closeAllConnections?.();
      await new Promise<void>((resolve) => http.close(() => resolve()));
    }
  });

  it('rejects escaping or missing campaign names over HTTP', async () => {
    const escapeDir = join(env.testHome, 'escape-target');
    const buildServer = () => {
      const server = createServer();
      registerTools(server, createStore(), 'http');
      return server;
    };
    const http = await startHttpServer(buildServer, 0, '127.0.0.1');
    const address = http.address();
    if (!address || typeof address === 'string') {
      await new Promise<void>((resolve) => http.close(() => resolve()));
      throw new Error('Expected a TCP address');
    }
    const port = (address as AddressInfo).port;

    const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`));
    const client = new Client({ name: 'campaign-guard-test', version: '1.0.0' });
    await client.connect(transport);

    const file = { name: 'x.md', dataBase64: Buffer.from('x').toString('base64') };
    const calls: Array<{ name: string; arguments: Record<string, unknown> }> = [
      { name: 'kb_add_files', arguments: { campaign: escapeDir, files: [file] } },
      { name: 'kb_update', arguments: { campaign: escapeDir } },
      { name: 'read_campaign_config', arguments: { campaign: escapeDir } },
      { name: 'kb_add_files', arguments: { campaign: '../escaped', files: [file] } },
      { name: 'kb_update', arguments: { campaign: '../escaped' } },
      { name: 'read_campaign_config', arguments: { campaign: '../escaped' } },
      { name: 'update_profile', arguments: { campaign: escapeDir, content: 'x' } },
      { name: 'remove_application', arguments: { campaign: escapeDir, slug: 'x', confirm: true } },
      { name: 'update_profile', arguments: { campaign: '../escaped', content: 'x' } },
      {
        name: 'remove_application',
        arguments: { campaign: '../escaped', slug: 'x', confirm: true },
      },
      { name: 'kb_add_files', arguments: { campaign: 'does-not-exist', files: [file] } },
      { name: 'kb_update', arguments: { campaign: 'does-not-exist' } },
      { name: 'read_campaign_config', arguments: { campaign: 'does-not-exist' } },
    ];

    try {
      for (const call of calls) {
        const result = await client.callTool(call);
        expect(result.isError, `${call.name} campaign=${String(call.arguments.campaign)}`).toBe(
          true,
        );
      }
      await expect(stat(escapeDir)).rejects.toThrow();
      await expect(stat(join(escapeDir, 'profile.md'))).rejects.toThrow();
      await expect(stat(join(escapeDir, 'applied'))).rejects.toThrow();
      await expect(stat(join(env.dataRoot, 'escaped'))).rejects.toThrow();
      await expect(stat(join(env.dataRoot, 'escaped', 'profile.md'))).rejects.toThrow();
      await expect(stat(join(env.dataRoot, 'escaped', 'applied'))).rejects.toThrow();
      await expect(stat(join(env.dataRoot, 'campaigns', 'does-not-exist'))).rejects.toThrow();
    } finally {
      await client.close();
      http.closeAllConnections?.();
      await new Promise<void>((resolve) => http.close(() => resolve()));
    }
  });
});

describe('KB MCP tool registration on stdio', () => {
  it('registers the path-based tool, the base64 tool, kb_sources, and read_logs', async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = new McpServer({ name: 'stdio-test', version: '1.0.0' });
    registerTools(server, createStore(), 'stdio');
    await server.connect(serverTransport);
    const client = new Client({ name: 'stdio-test-client', version: '1.0.0' });
    await client.connect(clientTransport);

    try {
      const { tools } = await client.listTools();
      const names = tools.map((tool) => tool.name);
      expect(names).toContain('kb_add');
      expect(names).toContain('kb_add_files');
      expect(names).toContain('kb_sources');
      expect(names).toContain('kb_update');
      expect(names).toContain('read_logs');
      expect(names).toContain('get_root');
    } finally {
      await client.close();
    }
  });
});
