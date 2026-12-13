import { describe, expect, it } from 'vitest';
import { createLlmDraft, draftsFromEntries, parseTags, toLlmEntries } from '../llm';

describe('toLlmEntries', () => {
  it('maps stored entries without API keys', () => {
    expect(
      toLlmEntries({
        llm: [
          {
            baseUrl: 'http://one:11434/v1',
            apiKey: 'secret',
            model: 'one-model',
            timeoutMs: 60_000,
            tags: ['user=jho', 'project=jho'],
          },
          {
            baseUrl: 'http://two:11434/v1',
            apiKey: 'other-secret',
            model: 'two-model',
            timeoutMs: 30_000,
          },
        ],
      }),
    ).toEqual([
      {
        baseUrl: 'http://one:11434/v1',
        model: 'one-model',
        timeoutMs: 60_000,
        tags: ['user=jho', 'project=jho'],
        hasApiKey: true,
      },
      {
        baseUrl: 'http://two:11434/v1',
        model: 'two-model',
        timeoutMs: 30_000,
        tags: [],
        hasApiKey: true,
      },
    ]);
  });

  it('degrades malformed entries and missing sections to safe defaults', () => {
    expect(
      toLlmEntries({
        llm: [
          null,
          7,
          'nope',
          {
            baseUrl: 42,
            model: null,
            timeoutMs: 'soon',
            tags: 'user=jho',
            apiKey: '',
          },
          {
            baseUrl: 'http://three:11434/v1',
            model: 'three-model',
            timeoutMs: 90_000,
            tags: ['ok', 7, null, ''],
            apiKey: 'stored',
          },
        ],
      }),
    ).toEqual([
      {
        baseUrl: '',
        model: '',
        timeoutMs: 1_200_000,
        tags: [],
        hasApiKey: false,
      },
      {
        baseUrl: 'http://three:11434/v1',
        model: 'three-model',
        timeoutMs: 90_000,
        tags: ['ok', ''],
        hasApiKey: true,
      },
    ]);
  });

  it('returns an empty list when the config is not an object or has no llm array', () => {
    expect(toLlmEntries(null)).toEqual([]);
    expect(toLlmEntries('nope')).toEqual([]);
    expect(toLlmEntries([])).toEqual([]);
    expect(toLlmEntries({ github: { user: 'octocat' } })).toEqual([]);
    expect(toLlmEntries({ llm: 'nope' })).toEqual([]);
  });
});

describe('draftsFromEntries', () => {
  it('maps entries to drafts with their current index and key presence', () => {
    expect(
      draftsFromEntries([
        {
          baseUrl: 'http://one:11434/v1',
          model: 'one-model',
          timeoutMs: 60_000,
          tags: ['user=jho'],
          hasApiKey: true,
        },
        {
          baseUrl: 'http://two:11434/v1',
          model: 'two-model',
          timeoutMs: 30_000,
          tags: [],
          hasApiKey: false,
        },
      ]),
    ).toEqual([
      {
        key: 'existing-0',
        previousIndex: 0,
        hasApiKey: true,
        baseUrl: 'http://one:11434/v1',
        apiKey: '',
        model: 'one-model',
        timeoutMs: '60000',
        tags: 'user=jho',
        initialTags: 'user=jho',
      },
      {
        key: 'existing-1',
        previousIndex: 1,
        hasApiKey: false,
        baseUrl: 'http://two:11434/v1',
        apiKey: '',
        model: 'two-model',
        timeoutMs: '30000',
        tags: '',
        initialTags: '',
      },
    ]);
  });

  it('maps an empty list to no drafts', () => {
    expect(draftsFromEntries([])).toEqual([]);
  });
});

describe('createLlmDraft', () => {
  it('creates a new draft with the schema defaults and no previous index', () => {
    expect(createLlmDraft('new-1')).toEqual({
      key: 'new-1',
      baseUrl: 'http://localhost:11434/v1',
      apiKey: '',
      hasApiKey: false,
      model: 'llama3.1',
      timeoutMs: '1200000',
      tags: '',
      initialTags: '',
    });
  });
});

describe('parseTags', () => {
  it('splits, trims and drops empty tags', () => {
    expect(parseTags('user=jho, project=jho ,,')).toEqual(['user=jho', 'project=jho']);
    expect(parseTags('  ')).toEqual([]);
    expect(parseTags('')).toEqual([]);
  });
});
