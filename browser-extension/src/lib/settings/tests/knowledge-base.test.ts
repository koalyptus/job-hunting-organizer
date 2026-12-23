import { describe, expect, it } from 'vitest';
import {
  extractKnowledgeBaseValues,
  toKnowledgeBasePatch,
  validateKnowledgeBaseSources,
} from '../knowledge-base';

describe('toKnowledgeBasePatch', () => {
  it('sends the folder, a numeric limit and the source list', () => {
    const patch = toKnowledgeBasePatch(
      { 'knowledgeBase.dir': '/kb/notes', 'knowledgeBase.maxChars': '50000' },
      ['/kb/notes/a.md', '/kb/notes/b'],
    );

    expect(patch).toEqual({
      knowledgeBase: {
        dir: '/kb/notes',
        maxChars: 50000,
        sources: ['/kb/notes/a.md', '/kb/notes/b'],
      },
    });
  });

  it('omits the limit when the field is empty so the stored value is kept', () => {
    const patch = toKnowledgeBasePatch({ 'knowledgeBase.dir': '' }, []);

    expect(patch).toEqual({ knowledgeBase: { dir: '', sources: [] } });
    expect('maxChars' in patch.knowledgeBase).toBe(false);
  });

  it('copies the source list instead of aliasing it', () => {
    const sources = ['/kb/a'];
    const patch = toKnowledgeBasePatch({ 'knowledgeBase.dir': '/kb' }, sources);

    expect(patch.knowledgeBase.sources).not.toBe(sources);
    expect(patch.knowledgeBase.sources).toEqual(sources);
  });

  it('defaults a missing folder to an empty string', () => {
    expect(toKnowledgeBasePatch({}, ['/kb/a'])).toEqual({
      knowledgeBase: { dir: '', sources: ['/kb/a'] },
    });
  });
});

describe('extractKnowledgeBaseValues', () => {
  it('reads the folder, limit and sources from a campaign config', () => {
    expect(
      extractKnowledgeBaseValues({
        knowledgeBase: {
          dir: '/kb/notes',
          maxChars: 200000,
          sources: ['/kb/notes/a.md', '/kb/notes/b'],
        },
      }),
    ).toEqual({
      dir: '/kb/notes',
      maxChars: '200000',
      sources: ['/kb/notes/a.md', '/kb/notes/b'],
    });
  });

  it('degrades a missing section to empty values', () => {
    expect(extractKnowledgeBaseValues({})).toEqual({
      dir: '',
      maxChars: '',
      sources: [],
    });
    expect(extractKnowledgeBaseValues(null)).toEqual({
      dir: '',
      maxChars: '',
      sources: [],
    });
  });

  it('degrades malformed values to empty rather than throwing', () => {
    expect(
      extractKnowledgeBaseValues({
        knowledgeBase: { dir: 7, maxChars: 0, sources: 'not-a-list' },
      }),
    ).toEqual({ dir: '', maxChars: '', sources: [] });
  });

  it('shows only a positive integer limit and filters non-string sources', () => {
    expect(
      extractKnowledgeBaseValues({
        knowledgeBase: { maxChars: 1.5, sources: ['/a', 3, null, '/b'] },
      }),
    ).toEqual({ dir: '', maxChars: '', sources: ['/a', '/b'] });
  });
});

describe('validateKnowledgeBaseSources', () => {
  it('accepts a non-empty list of paths', () => {
    expect(validateKnowledgeBaseSources(['/kb/a.md', '/kb/b'])).toBeUndefined();
    expect(validateKnowledgeBaseSources([])).toBeUndefined();
  });

  it('rejects a blank entry', () => {
    expect(validateKnowledgeBaseSources(['/kb/a', '   '])).toBe(
      'Knowledge base sources must not contain blank entries.',
    );
  });

  it('rejects a NUL character in an entry', () => {
    expect(validateKnowledgeBaseSources(['/kb/a\0b'])).toBe(
      'Knowledge base sources must not contain a null character.',
    );
  });

  it('rejects a relative path', () => {
    expect(validateKnowledgeBaseSources(['notes/me.md'])).toBe(
      'Knowledge base sources must be absolute paths (for example /home/me/notes/me.md or C:\\notes\\me.md).',
    );
  });

  it('accepts Windows absolute paths', () => {
    expect(
      validateKnowledgeBaseSources(['C:\\notes\\me.md', '\\\\server\\share\\me.md']),
    ).toBeUndefined();
  });
});
