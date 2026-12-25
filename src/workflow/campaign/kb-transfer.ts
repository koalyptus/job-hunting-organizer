/**
 * Base64 file-transfer contract for campaign knowledge-base ingestion.
 *
 * This module owns the wire shape and the server-side validation for files
 * carried as base64 contents (for example from the browser extension). It
 * performs no I/O and ingests nothing: the decoded bytes are returned for the
 * caller to persist. Path-based ingestion (`kb add <path>`, `kb_add` with
 * `paths`) stays in `kb-ingest.ts` and is a separate, local-trust path.
 *
 * Contract: docs/kb-transfer-contract.md
 */

/** Limits and policy for one base64 file-transfer batch. */
export interface KbTransferLimits {
  /** Maximum size of one transferred file, in bytes. */
  maxFileBytes: number;
  /** Maximum total size of one batch, in bytes. */
  maxTotalBytes: number;
  /** Maximum number of files in one batch. */
  maxFiles: number;
  /** Maximum length of a client-relative path, in characters. */
  maxNameLength: number;
  /** Maximum UTF-8 bytes in one path component (OS NAME_MAX). */
  maxComponentBytes: number;
  /** Accepted extensions, lowercase and including the dot. */
  allowedExtensions: readonly string[];
  /** Basenames that are tool-owned and never accepted, lowercase. */
  reservedFileNames: readonly string[];
}

/** Default limits: 5 MiB per file, 10 MiB per batch, 20 files per batch. */
export const KB_TRANSFER_LIMITS: Readonly<KbTransferLimits> = Object.freeze({
  maxFileBytes: 5 * 1024 * 1024,
  maxTotalBytes: 10 * 1024 * 1024,
  maxFiles: 20,
  maxNameLength: 255,
  maxComponentBytes: 255,
  allowedExtensions: Object.freeze(['.pdf', '.docx', '.md', '.txt']),
  reservedFileNames: Object.freeze(['my-voice.md']),
});

/** One file as it travels over the bridge: a safe relative path and raw bytes. */
export interface KbFileTransfer {
  /** Relative path under the campaign knowledge base; no absolute paths or `..`. */
  name: string;
  /** Standard base64 (RFC 4648, padded) of the raw file bytes. */
  dataBase64: string;
}

/** Stable machine code for a per-file transfer failure. */
export type KbTransferErrorCode =
  | 'INVALID_REQUEST'
  | 'TOO_MANY_FILES'
  | 'FILE_TOO_LARGE'
  | 'BATCH_TOO_LARGE'
  | 'UNSUPPORTED_TYPE'
  | 'INVALID_FILENAME'
  | 'RESERVED_FILE'
  | 'WINDOWS_RESERVED_NAME'
  | 'INVALID_BASE64'
  | 'EMPTY_FILE';

/** One file that failed validation, with enough context to show to the user. */
export interface KbFileTransferFailure {
  /** Path as sent (or `(entry)`/`(batch)` when the entry itself was malformed). */
  name: string;
  /** Machine-readable reason. */
  code: KbTransferErrorCode;
  /** Human-readable explanation. */
  message: string;
}

/** A file that passed every check and is ready to persist. */
export interface KbTransferAccepted {
  /** Normalized relative path under the campaign knowledge base. */
  name: string;
  /** Size of the decoded bytes. */
  bytes: number;
  /** Decoded file bytes; the caller owns and writes them. */
  data: Buffer;
}

/** Outcome of validating one batch: accepted files and per-file failures. */
export interface KbTransferResult {
  /** Files that passed validation, in input order. */
  accepted: KbTransferAccepted[];
  /** Per-file (or batch-level) failures, in input order. */
  failures: KbFileTransferFailure[];
}

/**
 * Encode one file for the KB wire contract.
 *
 * Encoding only: the result still has to pass {@link decodeKbTransfers} for
 * name/limit validation on the server.
 *
 * @param name - Client-relative path (validated on decode).
 * @param data - Raw file bytes.
 * @returns The wire entry with standard padded base64.
 */
export function encodeKbFile(name: string, data: Uint8Array): KbFileTransfer {
  return { name, dataBase64: Buffer.from(data).toString('base64') };
}

/**
 * Validate and decode a batch of KB file transfers.
 *
 * Per-file problems are reported in `failures` and never throw; a batch-level
 * problem (empty batch, too many files) or a malformed entry is reported the
 * same way so the caller can always render a complete result. Accepted files
 * carry decoded bytes and the normalized path the caller should persist.
 *
 * @param transfers - Untyped batch from an untrusted caller (e.g. MCP args).
 * @param limits - Limits to apply; defaults to {@link KB_TRANSFER_LIMITS}.
 * @returns Accepted files and failures, in input order.
 */
export function decodeKbTransfers(
  transfers: readonly unknown[],
  limits: KbTransferLimits = KB_TRANSFER_LIMITS,
): KbTransferResult {
  const accepted: KbTransferAccepted[] = [];
  const failures: KbFileTransferFailure[] = [];

  if (!Array.isArray(transfers)) {
    return {
      accepted: [],
      failures: [makeFailure('(batch)', 'INVALID_REQUEST', 'The files payload must be an array.')],
    };
  }

  if (transfers.length === 0) {
    failures.push(makeFailure('(batch)', 'INVALID_REQUEST', 'At least one file is required.'));
    return { accepted, failures };
  }

  if (transfers.length > limits.maxFiles) {
    failures.push(
      makeFailure(
        '(batch)',
        'TOO_MANY_FILES',
        `A batch may contain at most ${limits.maxFiles} files.`,
      ),
    );
    return { accepted, failures };
  }

  let totalBytes = 0;

  for (const entry of transfers) {
    const checked = checkEntry(entry, limits);

    if ('failure' in checked) {
      failures.push(checked.failure);
      continue;
    }

    const { name, data } = checked.file;

    if (totalBytes + data.length > limits.maxTotalBytes) {
      failures.push(
        makeFailure(
          name,
          'BATCH_TOO_LARGE',
          `Adding "${name}" would exceed the batch limit of ${limits.maxTotalBytes} bytes.`,
        ),
      );
      continue;
    }

    totalBytes += data.length;
    accepted.push({ name, bytes: data.length, data });
  }

  return { accepted, failures };
}

type CheckedEntry = { file: { name: string; data: Buffer } } | { failure: KbFileTransferFailure };

/**
 * Validate one entry: shape, name, extension, reserved name, and base64.
 *
 * @param entry - One element of the transfer batch.
 * @param limits - Limits to apply.
 * @returns The decoded file (normalized name) or a failure.
 */
function checkEntry(entry: unknown, limits: KbTransferLimits): CheckedEntry {
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
    return {
      failure: makeFailure(
        '(entry)',
        'INVALID_REQUEST',
        'Each file must be an object with string name and dataBase64 fields.',
      ),
    };
  }

  const candidate = entry as Partial<KbFileTransfer>;

  if (typeof candidate.name !== 'string' || typeof candidate.dataBase64 !== 'string') {
    const label = typeof candidate.name === 'string' ? candidate.name : '(entry)';
    return {
      failure: makeFailure(
        label,
        'INVALID_REQUEST',
        'Each file needs a string name and a string dataBase64 field.',
      ),
    };
  }

  const name = normalizeName(candidate.name, limits);

  if (name === undefined) {
    return {
      failure: makeFailure(
        candidate.name,
        'INVALID_FILENAME',
        `"${candidate.name}" is not a safe relative path (no absolute paths, drive letters, dot-dot segments, empty segments, control characters, or trailing dots/spaces).`,
      ),
    };
  }

  const extension = extensionOf(name);

  if (!limits.allowedExtensions.includes(extension)) {
    return {
      failure: makeFailure(
        candidate.name,
        'UNSUPPORTED_TYPE',
        `Unsupported file type "${extension || '(none)'}" for "${name}"; allowed: ${limits.allowedExtensions.join(', ')}.`,
      ),
    };
  }

  if (isReserved(name, limits)) {
    return {
      failure: makeFailure(
        candidate.name,
        'RESERVED_FILE',
        `"${candidate.name}" is tool-owned and cannot be added.`,
      ),
    };
  }

  const reservedComponent = name.split('/').find((segment) => isWindowsReservedDevice(segment));

  if (reservedComponent !== undefined) {
    return {
      failure: makeFailure(
        candidate.name,
        'WINDOWS_RESERVED_NAME',
        `"${reservedComponent}" in "${candidate.name}" is a reserved Windows device name and cannot be added.`,
      ),
    };
  }

  if (candidate.dataBase64.length === 0) {
    return { failure: makeFailure(candidate.name, 'EMPTY_FILE', `"${candidate.name}" is empty.`) };
  }

  if (candidate.dataBase64.length > base64LengthFor(limits.maxFileBytes)) {
    return {
      failure: makeFailure(
        candidate.name,
        'FILE_TOO_LARGE',
        `"${candidate.name}" exceeds the ${limits.maxFileBytes}-byte limit.`,
      ),
    };
  }

  const data = decodeBase64(candidate.dataBase64);

  if (data === undefined) {
    return {
      failure: makeFailure(
        candidate.name,
        'INVALID_BASE64',
        `"${candidate.name}" is not standard padded base64.`,
      ),
    };
  }

  if (data.length > limits.maxFileBytes) {
    return {
      failure: makeFailure(
        candidate.name,
        'FILE_TOO_LARGE',
        `"${candidate.name}" is ${data.length} bytes; the limit is ${limits.maxFileBytes}.`,
      ),
    };
  }

  return { file: { name, data } };
}

/**
 * Normalize a client-supplied relative path or reject it.
 *
 * Backslashes are treated as separators so Windows clients cannot smuggle a
 * separator past the check. Absolute paths, drive letters, empty, `.` and
 * `..` segments, control characters, and trailing dots/spaces are rejected.
 *
 * @param raw - Path as sent by the client.
 * @param limits - Limits supplying the maximum length.
 * @returns The normalized POSIX-style path, or `undefined` when unsafe.
 */
function normalizeName(raw: string, limits: KbTransferLimits): string | undefined {
  if (raw.length === 0 || raw.length > limits.maxNameLength) {
    return undefined;
  }

  const normalized = raw.replace(/\\/g, '/');

  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    return undefined;
  }

  const segments = normalized.split('/');

  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return undefined;
  }

  if (segments.some((segment) => hasControlCharacter(segment))) {
    return undefined;
  }

  if (segments.some((segment) => WINDOWS_ILLEGAL_CHARS.test(segment))) {
    return undefined;
  }

  if (segments.some((segment) => Buffer.byteLength(segment, 'utf8') > limits.maxComponentBytes)) {
    return undefined;
  }

  if (segments.some((segment) => segment.endsWith(' ') || segment.endsWith('.'))) {
    return undefined;
  }

  return segments.join('/');
}

/**
 * Whether a string contains a C0 control character or DEL.
 *
 * @param value - Text to inspect.
 * @returns True when any code unit is a control character.
 */
function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }

  return false;
}

/**
 * Read the lowercase extension of a normalized relative path.
 *
 * @param normalizedPath - A path produced by {@link normalizeName}.
 * @returns The extension including the dot, or an empty string.
 */
function extensionOf(normalizedPath: string): string {
  const basename = normalizedPath.slice(normalizedPath.lastIndexOf('/') + 1);
  const dot = basename.lastIndexOf('.');

  return dot === -1 ? '' : basename.slice(dot).toLowerCase();
}

/**
 * Whether a basename's stem is a Windows device name (CON, PRN, AUX, NUL,
 * COM1-9, LPT1-9), with or without an extension.
 *
 * @param basename - The final path component.
 * @returns True when Windows would treat it as a device, not a file.
 */
function isWindowsReservedDevice(basename: string): boolean {
  const stem = basename.split('.')[0]?.trim().toLowerCase() ?? '';

  return WINDOWS_DEVICE_NAMES.has(stem);
}

/**
 * Whether a normalized path's basename is tool-owned.
 *
 * @param normalizedPath - A path produced by {@link normalizeName}.
 * @param limits - Limits supplying the reserved basenames.
 * @returns True when the basename is reserved.
 */
function isReserved(normalizedPath: string, limits: KbTransferLimits): boolean {
  const basename = normalizedPath.slice(normalizedPath.lastIndexOf('/') + 1).toLowerCase();

  return limits.reservedFileNames.some((name) => name.toLowerCase() === basename);
}

const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;

/** Characters Windows forbids in a path component; reject them for cross-platform writes. */
const WINDOWS_ILLEGAL_CHARS = /[<>:"|?*]/;

const WINDOWS_DEVICE_NAMES = new Set([
  'con',
  'prn',
  'aux',
  'nul',
  'conin$',
  'conout$',
  'clock$',
  ...Array.from({ length: 9 }, (_, index) => `com${index + 1}`),
  ...Array.from({ length: 9 }, (_, index) => `lpt${index + 1}`),
]);

/**
 * The base64 text length that can encode `byteLength` bytes (including padding).
 *
 * @param byteLength - Maximum decoded size.
 * @returns The longest valid base64 string for that size.
 */
function base64LengthFor(byteLength: number): number {
  return 4 * Math.ceil(byteLength / 3);
}

/**
 * Decode strict, canonical, padded base64.
 *
 * Rejects whitespace, missing padding, non-alphabet characters, and
 * non-zero trailing bits (whose re-encoding would differ).
 *
 * @param value - Base64 text from the client.
 * @returns The decoded bytes, or `undefined` when the text is not canonical.
 */
function decodeBase64(value: string): Buffer | undefined {
  if (value.length === 0 || value.length % 4 !== 0 || !BASE64_PATTERN.test(value)) {
    return undefined;
  }

  const data = Buffer.from(value, 'base64');

  return data.toString('base64') === value ? data : undefined;
}

/**
 * Build a per-file failure.
 *
 * @param name - Display name (or `(batch)`/`(entry)`).
 * @param code - Stable machine code.
 * @param message - Human-readable explanation.
 * @returns The failure object.
 */
function makeFailure(
  name: string,
  code: KbTransferErrorCode,
  message: string,
): KbFileTransferFailure {
  return { name, code, message };
}
