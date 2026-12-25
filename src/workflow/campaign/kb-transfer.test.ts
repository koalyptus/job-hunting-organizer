import { describe, expect, it } from 'vitest';
import {
  KB_TRANSFER_LIMITS,
  decodeKbTransfers,
  encodeKbFile,
  type KbFileTransfer,
  type KbTransferLimits,
} from './kb-transfer.js';

function encoder() {
  return new TextEncoder();
}

function file(name: string, content: string | Uint8Array): KbFileTransfer {
  const data = typeof content === 'string' ? encoder().encode(content) : content;
  return encodeKbFile(name, data);
}

function codes(result: { failures: { code: string }[] }): string[] {
  return result.failures.map((failure) => failure.code);
}

function limits(overrides: Partial<KbTransferLimits>): KbTransferLimits {
  return { ...KB_TRANSFER_LIMITS, ...overrides };
}

describe('encodeKbFile', () => {
  it('encodes standard padded base64', () => {
    expect(encodeKbFile('note.md', encoder().encode('hi')).dataBase64).toBe('aGk=');
  });

  it('round-trips through decodeKbTransfers', () => {
    const transfer = file('round-trip.txt', 'hello \u0000 binary-ish');

    const result = decodeKbTransfers([transfer]);

    expect(result.failures).toEqual([]);
    expect(result.accepted).toHaveLength(1);
    expect(result.accepted[0]?.data).toEqual(Buffer.from('hello \u0000 binary-ish'));
    expect(result.accepted[0]?.bytes).toBe('hello \u0000 binary-ish'.length);
  });
});

describe('decodeKbTransfers accepts valid files', () => {
  it('accepts a simple markdown file and returns the decoded bytes', () => {
    const result = decodeKbTransfers([file('notes.md', '# Hello')]);

    expect(result.failures).toEqual([]);
    expect(result.accepted).toEqual([expect.objectContaining({ name: 'notes.md', bytes: 7 })]);
    expect(Buffer.isBuffer(result.accepted[0]?.data)).toBe(true);
  });

  it('accepts an uppercase extension', () => {
    const result = decodeKbTransfers([file('manual.PDF', 'pdf-ish')]);

    expect(result.failures).toEqual([]);
    expect(result.accepted[0]?.name).toBe('manual.PDF');
  });

  it('normalizes backslashes to separators and accepts nested paths', () => {
    const result = decodeKbTransfers([file('notes\\tips.md', 'tip')]);

    expect(result.failures).toEqual([]);
    expect(result.accepted[0]?.name).toBe('notes/tips.md');
  });

  it('accepts binary bytes', () => {
    const bytes = new Uint8Array([0x00, 0xff, 0x10, 0x7f]);

    const result = decodeKbTransfers([file('blob.pdf', bytes)]);

    expect(result.failures).toEqual([]);
    expect(result.accepted[0]?.data).toEqual(Buffer.from(bytes));
  });
});

describe('decodeKbTransfers rejects unsafe filenames', () => {
  it.each([
    '/etc/passwd.md',
    'C:\\temp\\note.md',
    'C:/temp/note.md',
    '../escape.md',
    'a/../../b.md',
    'a/..\\b.md',
    './note.md',
    'a//b.md',
    'note.md\\',
    'bad\u0000name.md',
    'bad\nname.md',
    'trailing.',
    'trailing ',
    '',
  ])('rejects unsafe filename %s', (name) => {
    const result = decodeKbTransfers([file(name, 'x')]);

    expect(result.accepted).toEqual([]);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.code).toBe('INVALID_FILENAME');
    expect(result.failures[0]?.name).toBe(name);
  });

  it('rejects a path longer than the limit', () => {
    const longName = `${'a'.repeat(253)}.md`;

    const result = decodeKbTransfers([file(longName, 'x')]);

    expect(codes(result)).toEqual(['INVALID_FILENAME']);
  });

  it('accepts a path at the length limit', () => {
    const maxLengthName = `${'a'.repeat(252)}.md`;

    expect(maxLengthName).toHaveLength(255);

    const result = decodeKbTransfers([file(maxLengthName, 'x')]);

    expect(result.failures).toEqual([]);
    expect(result.accepted[0]?.name).toBe(maxLengthName);
  });

  it.each(['a:b.md', 'dir/C:x.md'])('rejects a colon in %s', (name) => {
    const result = decodeKbTransfers([file(name, 'x')]);

    expect(result.accepted).toEqual([]);
    expect(result.failures[0]?.code).toBe('INVALID_FILENAME');
  });

  it('rejects a single component over the byte limit even when the path is shorter', () => {
    // 70 emoji = 280 bytes, plus '.md' = 283 bytes, but only 146 UTF-16 units,
    // so the whole-path character limit would not catch it.
    const longComponent = `${'😀'.repeat(70)}.md`;

    expect(Buffer.byteLength(longComponent)).toBe(283);

    const result = decodeKbTransfers([file(longComponent, 'x')]);

    expect(result.accepted).toEqual([]);
    expect(result.failures[0]?.code).toBe('INVALID_FILENAME');
  });

  it('accepts a single component at the byte limit', () => {
    const maxComponentName = `${'😀'.repeat(63)}.md`;

    expect(Buffer.byteLength(maxComponentName)).toBe(255);

    const result = decodeKbTransfers([file(maxComponentName, 'x')]);

    expect(result.failures).toEqual([]);
    expect(result.accepted[0]?.name).toBe(maxComponentName);
  });

  it('rejects a single component one byte over the byte limit', () => {
    const overComponentName = `${'😀'.repeat(63)}-.md`;

    expect(Buffer.byteLength(overComponentName)).toBe(256);

    const result = decodeKbTransfers([file(overComponentName, 'x')]);

    expect(result.accepted).toEqual([]);
    expect(result.failures[0]?.code).toBe('INVALID_FILENAME');
  });
});

describe('decodeKbTransfers rejects unsupported and reserved files', () => {
  it.each(['notes.exe', 'README', 'archive.tar.gz', 'note.md.exe'])(
    'rejects unsupported type %s',
    (name) => {
      const result = decodeKbTransfers([file(name, 'x')]);

      expect(result.accepted).toEqual([]);
      expect(result.failures[0]?.code).toBe('UNSUPPORTED_TYPE');
    },
  );

  it.each(['my-voice.md', 'notes/MY-VOICE.MD'])('rejects the tool-owned voice file %s', (name) => {
    const result = decodeKbTransfers([file(name, 'x')]);

    expect(result.accepted).toEqual([]);
    expect(result.failures[0]?.code).toBe('RESERVED_FILE');
  });

  it.each([
    'CON.md',
    'con.MD',
    'con .md',
    'CONIN$.md',
    'CONOUT$.md',
    'CLOCK$.md',
    'NUL.txt',
    'aux.md',
    'prn.pdf',
    'COM1.md',
    'LPT9.txt',
  ])('rejects the Windows device name %s', (name) => {
    const result = decodeKbTransfers([file(name, 'x')]);

    expect(result.accepted).toEqual([]);
    expect(result.failures[0]?.code).toBe('WINDOWS_RESERVED_NAME');
  });

  it.each([
    'CON/notes.md',
    'LPT1/docs.txt',
    'dir/COM1.md',
    'CONIN$/notes.md',
    'dir/CONOUT$.md',
    'CLOCK$/x.md',
  ])('rejects a Windows device name in any path component: %s', (name) => {
    const result = decodeKbTransfers([file(name, 'x')]);

    expect(result.accepted).toEqual([]);
    expect(result.failures[0]?.code).toBe('WINDOWS_RESERVED_NAME');
  });
});

describe('decodeKbTransfers validates base64', () => {
  it.each(['not base64!', 'abc', 'AB==', 'data:text/plain;base64,aGk=', 'aG ='])(
    'rejects invalid base64 %s',
    (dataBase64) => {
      const result = decodeKbTransfers([{ name: 'note.md', dataBase64 }]);

      expect(result.accepted).toEqual([]);
      expect(result.failures[0]?.code).toBe('INVALID_BASE64');
    },
  );

  it('rejects an empty payload as EMPTY_FILE', () => {
    const result = decodeKbTransfers([file('empty.md', '')]);

    expect(result.accepted).toEqual([]);
    expect(result.failures[0]?.code).toBe('EMPTY_FILE');
  });
});

describe('decodeKbTransfers enforces limits', () => {
  it('rejects one file over the per-file limit', () => {
    const result = decodeKbTransfers(
      [file('large.md', 'a'.repeat(15))],
      limits({ maxFileBytes: 10 }),
    );

    expect(result.accepted).toEqual([]);
    expect(result.failures[0]?.code).toBe('FILE_TOO_LARGE');
  });

  it('rejects a padded encoding that fits the length but decodes past the limit', () => {
    // 11 bytes encode to 16 characters (one '='), exactly the length budget
    // for a 10-byte limit, so only the decoded-size check can catch it.
    const transfer = encodeKbFile('edge.md', new Uint8Array(11));
    expect(transfer.dataBase64).toHaveLength(16);

    const result = decodeKbTransfers([transfer], limits({ maxFileBytes: 10 }));

    expect(result.accepted).toEqual([]);
    expect(result.failures[0]?.code).toBe('FILE_TOO_LARGE');
  });

  it('rejects a batch that is too long before processing', () => {
    const batch = Array.from({ length: 3 }, (_, index) => file(`f${index}.md`, 'x'));

    const result = decodeKbTransfers(batch, limits({ maxFiles: 2 }));

    expect(result.accepted).toEqual([]);
    expect(result.failures).toEqual([
      expect.objectContaining({ name: '(batch)', code: 'TOO_MANY_FILES' }),
    ]);
  });

  it('rejects the file that would exceed the batch total, keeping earlier files', () => {
    const batch = [file('a.md', 'a'.repeat(15)), file('b.md', 'b'.repeat(15))];

    const result = decodeKbTransfers(batch, limits({ maxTotalBytes: 20 }));

    expect(result.accepted.map((accepted) => accepted.name)).toEqual(['a.md']);
    expect(result.failures.map((failure) => failure.code)).toEqual(['BATCH_TOO_LARGE']);
    expect(result.failures[0]?.name).toBe('b.md');
  });

  it('accepts a batch exactly at the total limit', () => {
    const batch = [file('a.md', 'a'.repeat(10)), file('b.md', 'b'.repeat(10))];

    const result = decodeKbTransfers(batch, limits({ maxTotalBytes: 20 }));

    expect(result.failures).toEqual([]);
    expect(result.accepted.map((accepted) => accepted.name)).toEqual(['a.md', 'b.md']);
  });

  it('accepts exactly maxFiles and rejects one more', () => {
    const atLimit = Array.from({ length: 20 }, (_, index) => file(`f${index}.md`, 'x'));
    const overLimit = [...atLimit, file('extra.md', 'x')];

    expect(decodeKbTransfers(atLimit).failures).toEqual([]);
    expect(decodeKbTransfers(overLimit).failures).toEqual([
      expect.objectContaining({ name: '(batch)', code: 'TOO_MANY_FILES' }),
    ]);
  });

  it('sanity-checks the default limits', () => {
    expect(KB_TRANSFER_LIMITS.maxFileBytes).toBe(5 * 1024 * 1024);
    expect(KB_TRANSFER_LIMITS.maxTotalBytes).toBe(10 * 1024 * 1024);
    expect(KB_TRANSFER_LIMITS.maxFiles).toBe(20);
    expect(KB_TRANSFER_LIMITS.maxNameLength).toBe(255);
    expect(KB_TRANSFER_LIMITS.maxComponentBytes).toBe(255);
    expect(KB_TRANSFER_LIMITS.allowedExtensions).toEqual(['.pdf', '.docx', '.md', '.txt']);
    expect(KB_TRANSFER_LIMITS.reservedFileNames).toEqual(['my-voice.md']);
  });
});

describe('decodeKbTransfers handles a non-array payload', () => {
  it.each([null, undefined, {}, 'x', 42])('returns INVALID_REQUEST for %s', (input) => {
    const result = decodeKbTransfers(input as unknown as readonly unknown[]);

    expect(result.accepted).toEqual([]);
    expect(result.failures).toEqual([
      expect.objectContaining({ name: '(batch)', code: 'INVALID_REQUEST' }),
    ]);
  });
});

describe('decodeKbTransfers reports per-file failures in isolation', () => {
  it('accepts the valid files and reports the invalid one', () => {
    const result = decodeKbTransfers([
      file('a.md', 'one'),
      file('bad.exe', 'x'),
      file('b.txt', 'two'),
    ]);

    expect(result.accepted.map((accepted) => accepted.name)).toEqual(['a.md', 'b.txt']);
    expect(result.failures).toEqual([
      expect.objectContaining({ name: 'bad.exe', code: 'UNSUPPORTED_TYPE' }),
    ]);
  });

  it('reports malformed entries without dropping the valid ones', () => {
    const result = decodeKbTransfers([
      null,
      42,
      'not-an-object',
      { name: 'missing-data.md' },
      { dataBase64: 'aGk=' },
      { name: 'ok.md', dataBase64: 'aGk=' },
    ]);

    expect(result.accepted.map((accepted) => accepted.name)).toEqual(['ok.md']);
    expect(result.failures).toHaveLength(5);
    expect(result.failures.every((failure) => failure.code === 'INVALID_REQUEST')).toBe(true);
    expect(result.failures.map((failure) => failure.name)).toEqual([
      '(entry)',
      '(entry)',
      '(entry)',
      'missing-data.md',
      '(entry)',
    ]);
  });

  it('rejects an empty batch at the batch level', () => {
    const result = decodeKbTransfers([]);

    expect(result.accepted).toEqual([]);
    expect(result.failures).toEqual([
      expect.objectContaining({ name: '(batch)', code: 'INVALID_REQUEST' }),
    ]);
  });

  it('never throws for arbitrary input', () => {
    const result = decodeKbTransfers([
      {},
      { name: 1, dataBase64: 'aGk=' },
      { name: 'ok.md', dataBase64: 42 },
      [],
      'x',
    ]);

    expect(result.accepted.map((accepted) => accepted.name)).toEqual([]);
    expect(result.failures).toHaveLength(5);
    expect(result.failures.every((failure) => typeof failure.message === 'string')).toBe(true);
  });
});
