import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestServer, getTextContent } from './helpers.js';
import { z } from 'zod';

vi.mock('../../../lib/logger/logger.js', () => ({
  moduleLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
  getRootLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

vi.mock('../../error-handler.js', () => ({
  handleToolError: vi.fn((err: unknown) => ({
    content: [{ type: 'text' as const, text: err instanceof Error ? err.message : String(err) }],
    isError: true as const,
  })),
}));

vi.mock('../../schemas.js', () => ({
  ReadConfigInput: z.object({}),
}));

vi.mock('../../logger.js', () => ({
  mcpLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../../../lib/config/config.js', () => ({
  loadGlobalConfig: vi.fn(),
}));

vi.mock('../../../lib/config/config.view.js', () => ({
  redactSecrets: vi.fn((c: unknown) => c),
}));

import { loadGlobalConfig } from '../../../lib/config/config.js';
import { redactSecrets } from '../../../lib/config/config.view.js';
import { registerReadConfig } from '../../tools/read-config.js';
import { createStore } from '../../../storage/index.js';

describe('read_config tool', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('successfully returns redacted global configuration', async () => {
    const testConfig = {
      global: {
        llm: { model: 'gpt-4', baseUrl: 'https://api.openai.com/v1', apiKey: 'secret-key' },
        github: { username: 'testuser', token: 'gh-token' },
        logging: { level: 'info', file: '/path/to/log' },
      },
      campaign: {
        targetRole: 'senior-engineer',
        cvPath: '/path/to/cv.pdf',
        linkedinUrl: 'https://linkedin.com/in/testuser',
        employmentType: 'permanent',
      },
    };

    vi.mocked(loadGlobalConfig).mockReturnValue(testConfig as never);
    vi.mocked(redactSecrets).mockReturnValue({
      ...testConfig,
      global: { ...testConfig.global, llm: { ...testConfig.global.llm, apiKey: '[REDACTED]' } },
    } as never);

    const { client } = await createTestServer((srv) => registerReadConfig(srv, createStore()));

    const result = await client.callTool({ name: 'read_config', arguments: {} });
    const data = JSON.parse(getTextContent(result));

    expect(data.global.llm.apiKey).toBe('[REDACTED]');
    expect(data.global.llm.model).toBe('gpt-4');
    expect(data.campaign.targetRole).toBe('senior-engineer');
    expect(data.campaign.linkedinUrl).toBe('https://linkedin.com/in/testuser');
  });

  it('redacts absolute paths over HTTP', async () => {
    const testConfig = {
      global: {
        llm: { model: 'gpt-4', baseUrl: 'https://api.openai.com/v1' },
        logging: { level: 'info', file: '/path/to/log' },
      },
      campaign: { targetRole: 'senior-engineer', cvPath: '/path/to/cv.pdf' },
    };
    vi.mocked(loadGlobalConfig).mockReturnValue(testConfig as never);
    vi.mocked(redactSecrets).mockReturnValue(testConfig as never);

    const { client } = await createTestServer((srv) =>
      registerReadConfig(srv, createStore(), 'http'),
    );

    const result = await client.callTool({ name: 'read_config', arguments: {} });
    expect(result.isError ?? false).toBe(false);
    const text = getTextContent(result);
    const data = JSON.parse(text);
    expect(data.global.logging.file).toBe('[REDACTED]');
    expect(data.campaign.cvPath).toBe('[REDACTED]');
    expect(text).not.toContain('/path/to');
  });

  it('keeps absolute paths on stdio', async () => {
    const testConfig = {
      global: {
        llm: { model: 'gpt-4', baseUrl: 'https://api.openai.com/v1' },
        logging: { level: 'info', file: '/path/to/log' },
      },
      campaign: { targetRole: 'senior-engineer', cvPath: '/path/to/cv.pdf' },
    };
    vi.mocked(loadGlobalConfig).mockReturnValue(testConfig as never);
    vi.mocked(redactSecrets).mockReturnValue(testConfig as never);

    const { client } = await createTestServer((srv) => registerReadConfig(srv, createStore()));

    const result = await client.callTool({ name: 'read_config', arguments: {} });
    const data = JSON.parse(getTextContent(result));
    expect(data.global.logging.file).toBe('/path/to/log');
    expect(data.campaign.cvPath).toBe('/path/to/cv.pdf');
  });

  it('handles config loading error gracefully', async () => {
    vi.mocked(loadGlobalConfig).mockImplementation(() => {
      throw new Error('Cannot read config file: "config.json" not found');
    });

    const { client } = await createTestServer((srv) => registerReadConfig(srv, createStore()));

    const result = await client.callTool({ name: 'read_config', arguments: {} });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain('Cannot read config file');
    expect(getTextContent(result)).toContain('config.json');
  });

  it('ensures sensitive data is redacted from the response', async () => {
    const configWithSecrets = {
      global: {
        apiKey: 'sk-1234567890abcdef',
        token: 'ghp_1234567890abcdef1234567890abcdef1234',
        password: 'super-secret-password',
      },
      campaign: {
        targetRole: 'test',
      },
    };

    vi.mocked(loadGlobalConfig).mockReturnValue(configWithSecrets as never);
    vi.mocked(redactSecrets).mockReturnValue({
      global: { apiKey: '[REDACTED]', token: '[REDACTED]', password: '[REDACTED]' },
      campaign: { targetRole: 'test' },
    } as never);

    const { client } = await createTestServer((srv) => registerReadConfig(srv, createStore()));

    const result = await client.callTool({ name: 'read_config', arguments: {} });
    const data = JSON.parse(getTextContent(result));

    expect(data.global.apiKey).toBe('[REDACTED]');
    expect(data.global.token).toBe('[REDACTED]');
    expect(data.global.password).toBe('[REDACTED]');
  });

  it('processes empty config when file does not exist', async () => {
    vi.mocked(loadGlobalConfig).mockReturnValue({} as never);
    vi.mocked(redactSecrets).mockReturnValue({} as never);

    const { client } = await createTestServer((srv) => registerReadConfig(srv, createStore()));

    const result = await client.callTool({ name: 'read_config', arguments: {} });
    const data = JSON.parse(getTextContent(result));

    expect(Object.keys(data).length).toBe(0);
    expect(data).toEqual({});
  });

  it('handles malformed config JSON gracefully', async () => {
    vi.mocked(loadGlobalConfig).mockImplementation(() => {
      throw new Error('Unexpected token }\\n at position 42 in JSON string');
    });

    const { client } = await createTestServer((srv) => registerReadConfig(srv, createStore()));

    const result = await client.callTool({ name: 'read_config', arguments: {} });
    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain('Unexpected token');
  });
});
