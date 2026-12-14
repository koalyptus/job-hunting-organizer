import { describe, expect, it } from 'vitest';
import { BRIDGE_URL_ERROR, isValidBridgeUrl } from '@/src/bridge/settings';
import {
  CAMPAIGN_ADVANCED_FIELDS,
  CAMPAIGN_SETTINGS_FIELDS,
  GLOBAL_SETTINGS_FIELDS,
  LLM_ENTRY_FIELDS,
  LOG_LEVELS,
  validateField,
  validateSettingsValues,
  type FieldSpec,
} from '../validation';

const textSpec: FieldSpec = { key: 'value', label: 'Value', kind: 'text' };

describe('LOG_LEVELS', () => {
  it('lists every log level including silent', () => {
    expect([...LOG_LEVELS]).toEqual(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']);
  });
});

describe('validateField: text and path', () => {
  it('rejects a NUL character in a path', () => {
    const pathSpec: FieldSpec = { key: 'path', label: 'Applied folder', kind: 'path' };

    expect(validateField(pathSpec, '/bad\0path')).toBe(
      'Applied folder must not contain a null character.',
    );
    expect(validateField(pathSpec, '/good/path')).toBeNull();
  });
  it('accepts non-empty text', () => {
    expect(validateField(textSpec, 'octocat')).toBeNull();
  });

  it('accepts empty optional text', () => {
    expect(validateField(textSpec, '   ')).toBeNull();
  });

  it('trims text before accepting it', () => {
    expect(validateField(textSpec, '  octocat  ')).toBeNull();
  });

  it('rejects empty required text with a generated message', () => {
    const spec: FieldSpec = { key: 'value', label: 'Value', kind: 'text', required: true };

    expect(validateField(spec, '')).toBe('Value is required.');
  });

  it('rejects empty required text with the field message', () => {
    const spec: FieldSpec = {
      key: 'value',
      label: 'Value',
      kind: 'text',
      required: true,
      message: 'Custom message.',
    };

    expect(validateField(spec, ' ')).toBe('Custom message.');
  });

  it('accepts paths without checking that they exist', () => {
    expect(
      validateField({ key: 'path', label: 'Path', kind: 'path' }, '/does/not/exist'),
    ).toBeNull();
  });
});

describe('validateField: url', () => {
  const urlSpec: FieldSpec = { key: 'url', label: 'URL', kind: 'url' };

  it('accepts http and https URLs', () => {
    expect(validateField(urlSpec, 'http://localhost:11434/v1')).toBeNull();
    expect(validateField(urlSpec, 'https://example.com/v1')).toBeNull();
  });

  it('rejects a value that is not a URL', () => {
    expect(validateField(urlSpec, 'not a url')).toBe('URL must be a valid URL.');
  });

  it('rejects non-http(s) protocols', () => {
    expect(validateField(urlSpec, 'ftp://example.com/v1')).toBe('URL must be an http(s) URL.');
  });

  it('rejects credentials in the URL', () => {
    expect(validateField(urlSpec, 'http://user:pass@example.com/v1')).toBe(
      'URL must not include a username or password.',
    );
    expect(validateField(urlSpec, 'http://user@example.com/v1')).toBe(
      'URL must not include a username or password.',
    );
    expect(validateField(urlSpec, 'http://:pass@example.com/v1')).toBe(
      'URL must not include a username or password.',
    );
  });

  it('accepts credentials when the field allows them', () => {
    const spec: FieldSpec = { key: 'url', label: 'URL', kind: 'url', allowCredentials: true };

    expect(validateField(spec, 'http://user:pass@example.com/v1')).toBeNull();
  });

  it('rejects non-loopback hosts when the field is loopback-only', () => {
    const spec: FieldSpec = { key: 'url', label: 'URL', kind: 'url', loopbackOnly: true };

    expect(validateField(spec, 'http://example.com/mcp')).toBe(
      'URL must be a local address (127.0.0.1 or localhost).',
    );
    expect(validateField(spec, 'http://127.0.0.1:7331/mcp')).toBeNull();
    expect(validateField(spec, 'http://localhost:7331/mcp')).toBeNull();
  });

  it('accepts non-loopback hosts when the field is not loopback-only', () => {
    expect(validateField(urlSpec, 'http://example.com/mcp')).toBeNull();
  });

  it('restricts protocols when the field lists them', () => {
    const spec: FieldSpec = {
      key: 'url',
      label: 'URL',
      kind: 'url',
      protocols: ['http:'],
    };

    expect(validateField(spec, 'https://127.0.0.1:7331/mcp')).toBe('URL must be an http(s) URL.');
    expect(validateField(spec, 'http://127.0.0.1:7331/mcp')).toBeNull();
  });

  it('uses the field message for every URL failure', () => {
    const spec: FieldSpec = {
      key: 'url',
      label: 'URL',
      kind: 'url',
      message: 'Custom URL message.',
    };

    expect(validateField(spec, 'not a url')).toBe('Custom URL message.');
    expect(validateField(spec, 'ftp://example.com')).toBe('Custom URL message.');
    expect(validateField(spec, 'http://user:pass@example.com')).toBe('Custom URL message.');
  });
});

describe('validateField: number', () => {
  const boundedSpec: FieldSpec = {
    key: 'timeoutMs',
    label: 'Timeout (ms)',
    kind: 'number',
    min: 30_000,
    max: 3_600_000,
    integer: true,
  };

  it('accepts an integer inside the bounds', () => {
    expect(validateField(boundedSpec, '120000')).toBeNull();
    expect(validateField(boundedSpec, '30000')).toBeNull();
    expect(validateField(boundedSpec, '3600000')).toBeNull();
  });

  it('rejects a value below the minimum', () => {
    expect(validateField(boundedSpec, '29999')).toBe('Timeout (ms) must be at least 30000.');
  });

  it('rejects a value above the maximum', () => {
    expect(validateField(boundedSpec, '3600001')).toBe('Timeout (ms) must be at most 3600000.');
  });

  it('rejects a fraction for an integer field', () => {
    expect(validateField(boundedSpec, '120000.5')).toBe('Timeout (ms) must be a whole number.');
  });

  it('accepts a fraction when the field is not integer-only', () => {
    const spec: FieldSpec = { key: 'value', label: 'Value', kind: 'number', min: 0, max: 10 };

    expect(validateField(spec, '1.5')).toBeNull();
  });

  it('rejects a non-numeric value', () => {
    expect(validateField(boundedSpec, 'abc')).toBe('Timeout (ms) must be a number.');
  });

  it('accepts any number when the field has no bounds', () => {
    const spec: FieldSpec = { key: 'value', label: 'Value', kind: 'number' };

    expect(validateField(spec, '0')).toBeNull();
    expect(validateField(spec, '-12.5')).toBeNull();
  });

  it('uses the field message for number failures', () => {
    const spec: FieldSpec = {
      key: 'timeoutMs',
      label: 'Timeout (ms)',
      kind: 'number',
      min: 30_000,
      message: 'Custom number message.',
    };

    expect(validateField(spec, '1')).toBe('Custom number message.');
  });
});

describe('validateField: enum', () => {
  const levelSpec: FieldSpec = {
    key: 'level',
    label: 'Log level',
    kind: 'enum',
    options: LOG_LEVELS,
  };

  it('accepts a known log level', () => {
    expect(validateField(levelSpec, 'info')).toBeNull();
    expect(validateField(levelSpec, 'silent')).toBeNull();
  });

  it('rejects an unknown log level and lists the options', () => {
    expect(validateField(levelSpec, 'verbose')).toBe(
      `Log level must be one of: ${LOG_LEVELS.join(', ')}.`,
    );
  });

  it('rejects an enum without options with an empty list', () => {
    const spec: FieldSpec = { key: 'level', label: 'Log level', kind: 'enum' };

    expect(validateField(spec, 'info')).toBe('Log level must be one of: .');
  });
});

describe('validateSettingsValues: global settings', () => {
  it('accepts a complete, valid form and trims values', () => {
    const result = validateSettingsValues(
      {
        dataRoot: '  /tmp/jho-data  ',
        'github.user': ' octocat ',
        'github.token': 'tok',
        'fetch.timeoutMs': ' 30000 ',
        'logging.level': ' info ',
        'logging.file': '/tmp/jho.log',
      },
      GLOBAL_SETTINGS_FIELDS,
    );

    expect(result.ok).toBe(true);
    expect(result.ok ? result.values : {}).toEqual({
      dataRoot: '/tmp/jho-data',
      'github.user': 'octocat',
      'github.token': 'tok',
      'fetch.timeoutMs': '30000',
      'logging.level': 'info',
      'logging.file': '/tmp/jho.log',
    });
  });

  it('omits secret/number/enum fields left empty and clears empty text/path fields', () => {
    const result = validateSettingsValues(
      {
        dataRoot: '',
        'github.user': '',
        'github.token': '',
        'fetch.timeoutMs': '',
        'logging.level': '',
        'logging.file': '',
      },
      GLOBAL_SETTINGS_FIELDS,
    );

    expect(result.ok).toBe(true);
    expect(result.ok ? result.values : {}).toEqual({
      'github.user': '',
      'logging.file': '',
    });
  });

  it('accepts an all-empty form', () => {
    expect(validateSettingsValues({}, GLOBAL_SETTINGS_FIELDS).ok).toBe(true);
  });

  it('reports a field-level error and no values for an out-of-bounds timeout', () => {
    const result = validateSettingsValues({ 'fetch.timeoutMs': '4000' }, GLOBAL_SETTINGS_FIELDS);

    expect(result.ok).toBe(false);
    expect(result.ok ? {} : result.errors).toEqual({
      'fetch.timeoutMs': 'Fetch timeout (ms) must be at least 5000.',
    });
  });

  it('reports a field-level error for an unknown log level', () => {
    const result = validateSettingsValues({ 'logging.level': 'verbose' }, GLOBAL_SETTINGS_FIELDS);

    expect(result.ok).toBe(false);
    expect(result.ok ? {} : result.errors).toEqual({
      'logging.level': `Log level must be one of: ${LOG_LEVELS.join(', ')}.`,
    });
  });

  it('reports every invalid field at once', () => {
    const result = validateSettingsValues(
      { 'fetch.timeoutMs': 'abc', 'logging.level': 'verbose' },
      GLOBAL_SETTINGS_FIELDS,
    );

    expect(result.ok).toBe(false);
    expect(result.ok ? {} : Object.keys(result.errors)).toEqual([
      'fetch.timeoutMs',
      'logging.level',
    ]);
  });
});

describe('validateSettingsValues: LLM entries', () => {
  it('accepts a valid entry and keeps an empty key or model out of the result', () => {
    const result = validateSettingsValues(
      {
        baseUrl: ' http://localhost:11434/v1 ',
        apiKey: '',
        model: '',
        timeoutMs: '120000',
        tags: 'existing-tag',
      },
      LLM_ENTRY_FIELDS,
    );

    expect(result.ok).toBe(true);
    expect(result.ok ? result.values : {}).toEqual({
      baseUrl: 'http://localhost:11434/v1',
      timeoutMs: '120000',
      tags: 'existing-tag',
    });
  });

  it('rejects an out-of-bounds timeout', () => {
    const result = validateSettingsValues(
      { baseUrl: 'http://localhost:11434/v1', timeoutMs: '20000' },
      LLM_ENTRY_FIELDS,
    );

    expect(result.ok).toBe(false);
    expect(result.ok ? {} : result.errors).toEqual({
      timeoutMs: 'Timeout (ms) must be at least 30000.',
    });
  });

  it('rejects a non-http(s) base URL', () => {
    const result = validateSettingsValues(
      { baseUrl: 'ftp://localhost:11434/v1', timeoutMs: '120000' },
      LLM_ENTRY_FIELDS,
    );

    expect(result.ok).toBe(false);
    expect(result.ok ? {} : result.errors).toEqual({
      baseUrl: 'Base URL must be an http(s) URL.',
    });
  });

  it('treats an empty base URL as keep-existing, not as an error', () => {
    const result = validateSettingsValues(
      {
        baseUrl: '',
        apiKey: 'key',
        model: 'llama3.1',
        timeoutMs: '120000',
        tags: 'existing-tag',
      },
      LLM_ENTRY_FIELDS,
    );

    expect(result.ok).toBe(true);
    expect(result.ok ? result.values : {}).toEqual({
      apiKey: 'key',
      model: 'llama3.1',
      timeoutMs: '120000',
      tags: 'existing-tag',
    });
  });

  it('includes non-empty tags and clears empty tags', () => {
    const withTags = validateSettingsValues(
      {
        baseUrl: 'http://localhost:11434/v1',
        model: 'llama3.1',
        timeoutMs: '120000',
        tags: 'user=jho, project=jho',
      },
      LLM_ENTRY_FIELDS,
    );
    expect(withTags.ok).toBe(true);
    expect(withTags.ok ? withTags.values : {}).toEqual({
      baseUrl: 'http://localhost:11434/v1',
      model: 'llama3.1',
      timeoutMs: '120000',
      tags: 'user=jho, project=jho',
    });

    const withoutTags = validateSettingsValues(
      { baseUrl: 'http://localhost:11434/v1', model: 'llama3.1', timeoutMs: '120000', tags: '  ' },
      LLM_ENTRY_FIELDS,
    );
    expect(withoutTags.ok).toBe(true);
    expect(withoutTags.ok ? withoutTags.values : {}).toEqual({
      baseUrl: 'http://localhost:11434/v1',
      model: 'llama3.1',
      timeoutMs: '120000',
      // The panel turns this empty string into [] so the server clears tags.
      tags: '',
    });
  });
});

describe('validateSettingsValues: campaign settings', () => {
  it('accepts paths, a LinkedIn URL and a valid maxChars without touching the filesystem', () => {
    const result = validateSettingsValues(
      {
        'profile.path': '/does/not/exist/profile.md',
        'cv.path': '',
        'linkedin.url': 'https://www.linkedin.com/in/octocat',
        'applied.dir': '/also/missing/applied',
        'knowledgeBase.dir': '',
        'knowledgeBase.maxChars': '200000',
      },
      CAMPAIGN_SETTINGS_FIELDS,
    );

    expect(result.ok).toBe(true);
    expect(result.ok ? result.values : {}).toEqual({
      'profile.path': '/does/not/exist/profile.md',
      'cv.path': '',
      'linkedin.url': 'https://www.linkedin.com/in/octocat',
      'applied.dir': '/also/missing/applied',
      'knowledgeBase.dir': '',
      'knowledgeBase.maxChars': '200000',
    });
  });

  it('rejects a malformed LinkedIn URL with a field-level error', () => {
    const result = validateSettingsValues(
      { 'linkedin.url': 'not a url' },
      CAMPAIGN_SETTINGS_FIELDS,
    );

    expect(result.ok).toBe(false);
    expect(result.ok ? {} : result.errors).toEqual({
      'linkedin.url': 'LinkedIn URL must be a valid URL.',
    });
  });

  it('rejects a non-positive or fractional maxChars', () => {
    expect(
      validateSettingsValues({ 'knowledgeBase.maxChars': '0' }, CAMPAIGN_SETTINGS_FIELDS),
    ).toEqual({
      ok: false,
      errors: { 'knowledgeBase.maxChars': 'Knowledge base max characters must be at least 1.' },
    });
    expect(
      validateSettingsValues({ 'knowledgeBase.maxChars': '1.5' }, CAMPAIGN_SETTINGS_FIELDS),
    ).toEqual({
      ok: false,
      errors: { 'knowledgeBase.maxChars': 'Knowledge base max characters must be a whole number.' },
    });
  });

  it('accepts an all-empty campaign form', () => {
    expect(validateSettingsValues({}, CAMPAIGN_SETTINGS_FIELDS).ok).toBe(true);
  });
});

describe('CAMPAIGN_ADVANCED_FIELDS', () => {
  it('accepts trimmed paths and clears empty ones', () => {
    const result = validateSettingsValues(
      { 'applied.dir': '  /new/applied  ', 'profile.path': '  /new/profile.md  ' },
      CAMPAIGN_ADVANCED_FIELDS,
    );

    expect(result.ok).toBe(true);
    expect(result.ok ? result.values : {}).toEqual({
      'applied.dir': '/new/applied',
      'profile.path': '/new/profile.md',
    });
  });

  it('accepts empty paths and clears them', () => {
    const result = validateSettingsValues(
      { 'applied.dir': '', 'profile.path': '' },
      CAMPAIGN_ADVANCED_FIELDS,
    );

    expect(result.ok).toBe(true);
    expect(result.ok ? result.values : {}).toEqual({ 'applied.dir': '', 'profile.path': '' });
  });

  it('rejects a NUL character in either path with a field-level error', () => {
    expect(
      validateSettingsValues(
        { 'applied.dir': '/bad\0path', 'profile.path': '/profile.md' },
        CAMPAIGN_ADVANCED_FIELDS,
      ),
    ).toEqual({
      ok: false,
      errors: { 'applied.dir': 'Applied folder must not contain a null character.' },
    });
  });
});

describe('bridge address validation', () => {
  it('accepts a loopback http address and trims it', () => {
    expect(isValidBridgeUrl('http://127.0.0.1:7331/mcp')).toBe(true);
    expect(isValidBridgeUrl('  http://localhost:8080/mcp  ')).toBe(true);
  });

  it('rejects a blank address', () => {
    expect(isValidBridgeUrl('')).toBe(false);
    expect(isValidBridgeUrl('   ')).toBe(false);
  });

  it('rejects a non-loopback or credential-bearing address', () => {
    expect(isValidBridgeUrl('http://example.com/mcp')).toBe(false);
    expect(isValidBridgeUrl('http://user:pass@127.0.0.1:7331/mcp')).toBe(false);
    expect(isValidBridgeUrl('http://[::1]:7331/mcp')).toBe(false);
  });

  it('rejects https because the bridge serves plain http', () => {
    expect(isValidBridgeUrl('https://127.0.0.1:7331/mcp')).toBe(false);
  });

  it('uses the bridge-specific message for every rejection', () => {
    const spec: FieldSpec = {
      key: 'url',
      label: 'Bridge address',
      kind: 'url',
      required: true,
      protocols: ['http:'],
      loopbackOnly: true,
      message: BRIDGE_URL_ERROR,
    };

    expect(validateField(spec, 'example.com')).toBe(BRIDGE_URL_ERROR);
    expect(validateField(spec, '')).toBe(BRIDGE_URL_ERROR);
  });
});
