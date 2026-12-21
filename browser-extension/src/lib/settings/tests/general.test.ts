import { describe, expect, it } from 'vitest';
import {
  MAX_TIMEOUT_MS,
  MIN_TIMEOUT_MS,
  extractGeneralConfigValues,
  toGeneralConfigPatch,
  type GeneralConfigValues,
} from '../general';

const values: GeneralConfigValues = {
  level: 'warn',
  file: ' /tmp/jho.log ',
  disableFileLogging: true,
  redactPaths: ['*.token', 'config.github.token'],
  timeoutMs: 60_000,
};

const config = {
  logging: {
    level: 'warn',
    file: '/tmp/jho.log',
    disableFileLogging: true,
    redactPaths: ['*.token'],
  },
  fetch: { timeoutMs: 60_000 },
};

describe('toGeneralConfigPatch', () => {
  it('builds the full logging and fetch sections', () => {
    expect(toGeneralConfigPatch(values)).toEqual({
      logging: {
        level: 'warn',
        file: '/tmp/jho.log',
        disableFileLogging: true,
        redactPaths: ['*.token', 'config.github.token'],
      },
      fetch: { timeoutMs: 60_000 },
    });
  });

  it('trims the log file and keeps an empty file as the default', () => {
    expect(toGeneralConfigPatch({ ...values, file: '   ' }).logging.file).toBe('');
    expect(toGeneralConfigPatch({ ...values, file: '' }).logging.file).toBe('');
  });

  it('copies the redaction list so later edits do not mutate the patch', () => {
    const patch = toGeneralConfigPatch(values);

    patch.logging.redactPaths.push('new.path');

    expect(values.redactPaths).toEqual(['*.token', 'config.github.token']);
  });
});

describe('extractGeneralConfigValues', () => {
  it('reads a complete payload', () => {
    expect(extractGeneralConfigValues(config)).toEqual({
      level: 'warn',
      file: '/tmp/jho.log',
      disableFileLogging: true,
      redactPaths: ['*.token'],
      timeoutMs: 60_000,
    });
  });

  it('copies the redaction list', () => {
    const extracted = extractGeneralConfigValues(config);

    expect(extracted?.redactPaths).not.toBe(config.logging.redactPaths);
  });

  it('reads the trace level', () => {
    expect(
      extractGeneralConfigValues({ ...config, logging: { ...config.logging, level: 'trace' } })
        ?.level,
    ).toBe('trace');
  });

  it('reads a missing log file as the default', () => {
    const loggingWithoutFile = {
      level: 'warn',
      disableFileLogging: true,
      redactPaths: ['*.token'],
    };

    expect(extractGeneralConfigValues({ ...config, logging: loggingWithoutFile })?.file).toBe('');
  });

  it('rejects a non-string log file, including null', () => {
    expect(
      extractGeneralConfigValues({ ...config, logging: { ...config.logging, file: null } }),
    ).toBeNull();
  });

  it('accepts the timeout boundaries', () => {
    expect(
      extractGeneralConfigValues({ ...config, fetch: { timeoutMs: MIN_TIMEOUT_MS } })?.timeoutMs,
    ).toBe(MIN_TIMEOUT_MS);
    expect(
      extractGeneralConfigValues({ ...config, fetch: { timeoutMs: MAX_TIMEOUT_MS } })?.timeoutMs,
    ).toBe(MAX_TIMEOUT_MS);
  });

  it('returns null for a non-object payload', () => {
    expect(extractGeneralConfigValues(null)).toBeNull();
    expect(extractGeneralConfigValues('nope')).toBeNull();
    expect(extractGeneralConfigValues([])).toBeNull();
  });

  it('returns null when the logging or fetch section is missing', () => {
    expect(extractGeneralConfigValues({ fetch: config.fetch })).toBeNull();
    expect(extractGeneralConfigValues({ logging: config.logging })).toBeNull();
  });

  it('returns null when a section is not an object', () => {
    expect(extractGeneralConfigValues({ logging: 'nope', fetch: config.fetch })).toBeNull();
    expect(extractGeneralConfigValues({ logging: config.logging, fetch: [] })).toBeNull();
  });

  it('returns null when a logging field has the wrong type', () => {
    expect(
      extractGeneralConfigValues({
        ...config,
        logging: { ...config.logging, level: 'verbose' },
      }),
    ).toBeNull();
    expect(
      extractGeneralConfigValues({
        ...config,
        logging: { ...config.logging, file: 3 },
      }),
    ).toBeNull();
    expect(
      extractGeneralConfigValues({
        ...config,
        logging: { ...config.logging, disableFileLogging: 'false' },
      }),
    ).toBeNull();
    expect(
      extractGeneralConfigValues({
        ...config,
        logging: { ...config.logging, redactPaths: '*.token' },
      }),
    ).toBeNull();
    expect(
      extractGeneralConfigValues({
        ...config,
        logging: { ...config.logging, redactPaths: ['*.token', 3] },
      }),
    ).toBeNull();
  });

  it('returns null when the timeout is not an integer or is out of bounds', () => {
    expect(extractGeneralConfigValues({ ...config, fetch: { timeoutMs: 1_500 } })).toBeNull();
    expect(
      extractGeneralConfigValues({ ...config, fetch: { timeoutMs: MIN_TIMEOUT_MS - 1 } }),
    ).toBeNull();
    expect(
      extractGeneralConfigValues({ ...config, fetch: { timeoutMs: MAX_TIMEOUT_MS + 1 } }),
    ).toBeNull();
  });
});
