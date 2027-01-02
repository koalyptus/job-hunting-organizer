import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, readdir, stat, mkdir, rm, lstat, cp, mkdtemp, rename } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pipeline } from 'node:stream/promises';
import type { Stats } from 'node:fs';
import { resolveKnowledgeBaseDir, DEFAULT_MY_VOICE_FILENAME } from '../../lib/paths.js';
import { pathExists, atomicWrite } from '../../lib/fs.js';
import { CV_EXTENSIONS, KB_GITHUB } from '../../lib/constants.js';
import { moduleLogger } from '../../lib/logger/logger.js';
import type { KbTransferAccepted } from './kb-transfer.js';

const log = moduleLogger(import.meta.url);

/**
 * Whether a file is the campaign's personal voice guide. The voice file is
 * excluded from ingestion, re-sync cleanup, listing, and LLM context — it is
 * a configuration file for output personalization, not a knowledge document.
 * @param filename - The file name (basename) to test.
 */
function isMyVoiceFile(filename: string): boolean {
  return filename === DEFAULT_MY_VOICE_FILENAME;
}

/** Stable machine code for a path-based ingest failure. */
export type KbIngestErrorCode =
  | 'INVALID_REQUEST'
  | 'SOURCE_NOT_FOUND'
  | 'UNSUPPORTED_TYPE'
  | 'NO_SUPPORTED_DOCS'
  | 'RESERVED_FILE'
  | 'SYMLINK_DESTINATION'
  | 'COPY_FAILED'
  | 'INVALID_SOURCE';

/** One file or source that failed during path-based ingestion. */
export interface KbIngestFailure {
  /** Absolute source path (or `(batch)` for a batch-level problem). */
  name: string;
  /** Stable machine code. */
  code: KbIngestErrorCode;
  /** Human-readable explanation. */
  message: string;
}

/** Outcome of ingesting a batch of sources. */
export interface KbIngestResult {
  /** KB-relative paths written or replaced during this run. */
  copied: string[];
  /** KB-relative paths already present with identical bytes (no-op). */
  skipped: string[];
  /** KB-relative paths skipped while scanning a folder (unsupported or reserved). */
  ignored: string[];
  /** Per-file/source failures; the batch never throws for these. */
  failures: KbIngestFailure[];
  /** Absolute source paths that produced at least one ingested document. */
  ingestedSources: string[];
}

interface IngestOptions {
  /** Skip destinations whose bytes already match (batch/CLI/MCP behavior). */
  dedupe: boolean;
}

/**
 * Copy knowledge-base docs from `source` into the campaign's
 * `knowledge-base/` folder. Accepts a single file or a directory
 * (walked recursively). Only {@link CV_EXTENSIONS} files are copied;
 * everything else is skipped silently. The `my-voice.md` file is explicitly
 * excluded from ingestion as it's a configuration file, not a knowledge document.
 *
 * This is the legacy single-source helper: it overwrites an existing
 * destination and throws {@link KbError} for missing sources or copy failures,
 * while a source with no supported documents yields an empty list (init/sync
 * treat that as a warning). Use {@link ingestKnowledgeBaseBatch} for dedupe and
 * per-file failure reporting.
 *
 * @param campaignRoot - Absolute path to the campaign root.
 * @param source - Absolute or relative path to a file or folder; relative paths resolve against the campaign root.
 * @returns The list of destination relative paths that were copied.
 * @throws {KbError} If the source is missing or a copy fails.
 */
export async function ingestKnowledgeBase(campaignRoot: string, source: string): Promise<string[]> {
  const result = await runIngest(campaignRoot, [source], { dedupe: false });

  // A source with nothing ingestible is not an error for the legacy callers
  // (init warns, sync skips); missing sources and copy failures still throw.
  const fatal = result.failures.filter((failure) => !isIgnorableIngestCode(failure.code));
  if (fatal.length > 0) {
    throw new KbError(fatal.map((failure) => failure.message).join(' '));
  }

  return result.copied;
}

/**
 * Copy knowledge-base docs from one or more sources into the campaign's
 * `knowledge-base/` folder, reporting per-file outcomes instead of throwing.
 *
 * Identical content already at the destination is a no-op (`skipped`); changed
 * content at the same relative path is replaced (`copied`). While scanning a
 * folder, unsupported extensions and the tool-owned `my-voice.md` are collected
 * in `ignored`. Missing sources and copy failures are collected in `failures`;
 * other files in the batch still process. A source is listed in
 * `ingestedSources` only once it has produced at least one ingested document
 * (copied or skipped), so a source whose files all fail is not recorded.
 * Relative source paths resolve against the campaign root.
 *
 * @param campaignRoot - Absolute path to the campaign root.
 * @param sources - Absolute or relative file/folder paths to ingest.
 * @returns Copied, skipped, ignored, and failed entries, in input order.
 */
export async function ingestKnowledgeBaseBatch(
  campaignRoot: string,
  sources: readonly string[],
): Promise<KbIngestResult> {
  return runIngest(campaignRoot, sources, { dedupe: true });
}

/**
 * Ingest pre-validated file transfers (base64 contents from the MCP bridge or
 * the browser extension) into the campaign's `knowledge-base/` folder.
 *
 * The caller must pass entries that {@link decodeKbTransfers} already accepted:
 * relative names without traversal, allowed extensions, and non-empty bytes
 * within the size limits. This function performs the writes and reports the
 * same per-file outcomes as path-based ingestion: identical content at the
 * destination is a no-op (`skipped`), different content at the same relative
 * path is replaced (`copied`), and a directory destination, a symlinked
 * destination or a symlinked parent inside the KB is a per-file failure. The
 * KB directory is created when absent; no sources are recorded because the
 * transfer carries no source paths.
 *
 * @param campaignRoot - Absolute path to the campaign root.
 * @param files - Accepted transfers from {@link decodeKbTransfers}.
 * @returns Copied, skipped, ignored (always empty), failed, and ingested-source
 *   entries, in input order.
 */
export async function ingestKnowledgeBaseFiles(
  campaignRoot: string,
  files: readonly KbTransferAccepted[],
): Promise<KbIngestResult> {
  const result: KbIngestResult = {
    copied: [],
    skipped: [],
    ignored: [],
    failures: [],
    ingestedSources: [],
  };

  if (files.length === 0) {
    return result;
  }

  const kbDir = resolveKnowledgeBaseDir(campaignRoot);
  await mkdir(kbDir, { recursive: true });

  for (const file of files) {
    try {
      await assertNoSymlinkedParents(kbDir, file.name);

      const dest = join(kbDir, file.name);
      let destStat: Stats | undefined;
      try {
        destStat = await lstat(dest);
      } catch (err) {
        if (!isNotFoundError(err)) {
          throw err;
        }
      }

      if (destStat?.isDirectory()) {
        result.failures.push(
          makeIngestFailure(file.name, 'COPY_FAILED', `Destination "${file.name}" is a directory.`),
        );
        continue;
      }
      if (destStat?.isSymbolicLink()) {
        result.failures.push(
          makeIngestFailure(
            file.name,
            'SYMLINK_DESTINATION',
            `Destination "${file.name}" is a symlink; refusing to write through it.`,
          ),
        );
        continue;
      }
      if (destStat !== undefined && (await hashEquals(file.data, dest))) {
        result.skipped.push(file.name);
        continue;
      }

      // atomicWrite writes a sibling temp file and renames it over the
      // destination, so the KB never sees a half-written file.
      const wrote = await atomicWrite(dest, file.data);
      if (!wrote) {
        result.failures.push(
          makeIngestFailure(file.name, 'COPY_FAILED', `Failed to write "${file.name}".`),
        );
        continue;
      }
      result.copied.push(file.name);
    } catch (err) {
      if (err instanceof KbError) {
        result.failures.push(makeIngestFailure(file.name, 'SYMLINK_DESTINATION', err.message));
      } else {
        result.failures.push(
          makeIngestFailure(
            file.name,
            'COPY_FAILED',
            `Failed to write "${file.name}": ${errorMessage(err)}`,
          ),
        );
      }
    }
  }

  return result;
}

async function runIngest(
  campaignRoot: string,
  sources: readonly string[],
  options: IngestOptions,
  kbDirOverride?: string,
): Promise<KbIngestResult> {
  const result: KbIngestResult = {
    copied: [],
    skipped: [],
    ignored: [],
    failures: [],
    ingestedSources: [],
  };

  if (sources.length === 0) {
    result.failures.push(
      makeIngestFailure('(batch)', 'INVALID_REQUEST', 'At least one source path is required.'),
    );
    return result;
  }

  const kbDir = kbDirOverride ?? resolveKnowledgeBaseDir(campaignRoot);
  await mkdir(kbDir, { recursive: true });

  for (const source of sources) {
    if (source.length === 0) {
      result.failures.push(
        makeIngestFailure('(batch)', 'INVALID_REQUEST', 'Source paths must not be empty.'),
      );
      continue;
    }
    const abs = isAbsolute(source) ? source : resolve(campaignRoot, source);
    await ingestSource(kbDir, abs, options, result);
  }

  return result;
}

async function ingestSource(
  kbDir: string,
  source: string,
  options: IngestOptions,
  result: KbIngestResult,
): Promise<void> {
  let stats: Stats;
  try {
    stats = await stat(source);
  } catch (err) {
    if (isNotFoundError(err)) {
      result.failures.push(
        makeIngestFailure(source, 'SOURCE_NOT_FOUND', `Source not found: ${source}`),
      );
    } else {
      // An existing source that cannot be inspected is a real failure, not a
      // missing path: a re-sync must abort instead of skipping it silently.
      result.failures.push(
        makeIngestFailure(
          source,
          'COPY_FAILED',
          `Failed to access source ${source}: ${errorMessage(err)}`,
        ),
      );
    }
    return;
  }

  if (stats.isFile()) {
    if (isMyVoiceFile(basename(source))) {
      result.failures.push(
        makeIngestFailure(
          source,
          'RESERVED_FILE',
          `"${basename(source)}" is tool-owned and cannot be added.`,
        ),
      );
      return;
    }
    if (!isSupportedDocument(source)) {
      result.failures.push(
        makeIngestFailure(
          source,
          'UNSUPPORTED_TYPE',
          `Unsupported file type "${extname(source) || '(none)'}" for "${source}"; allowed: ${CV_EXTENSIONS.join(', ')}.`,
        ),
      );
      return;
    }

    const ingested = await ingestOneFile(kbDir, source, basename(source), source, options, result);
    if (ingested) {
      result.ingestedSources.push(source);
    }
    return;
  }

  if (stats.isDirectory()) {
    let outcome: WalkOutcome;
    try {
      outcome = await walkIngest(kbDir, source, source, options, result);
    } catch (err) {
      result.failures.push(
        makeIngestFailure(
          source,
          'COPY_FAILED',
          `Failed to read directory ${source}: ${errorMessage(err)}`,
        ),
      );
      return;
    }
    if (outcome.hadSuccess) {
      result.ingestedSources.push(source);
    } else if (!outcome.sawSupported) {
      result.failures.push(
        makeIngestFailure(
          source,
          'NO_SUPPORTED_DOCS',
          `No supported docs (${CV_EXTENSIONS.join(', ')}) found at ${source}.`,
        ),
      );
    }
    return;
  }

  result.failures.push(
    makeIngestFailure(source, 'INVALID_SOURCE', `Source is not a file or folder: ${source}`),
  );
}

interface WalkOutcome {
  sawSupported: boolean;
  hadSuccess: boolean;
}

async function walkIngest(
  kbDir: string,
  dir: string,
  sourceRoot: string,
  options: IngestOptions,
  result: KbIngestResult,
): Promise<WalkOutcome> {
  let sawSupported = false;
  let hadSuccess = false;
  const items = await readdir(dir, { withFileTypes: true });
  for (const item of items) {
    const abs = join(dir, item.name);
    if (item.isDirectory()) {
      if (item.name === KB_GITHUB) {
        continue;
      }
      let child: WalkOutcome;
      try {
        child = await walkIngest(kbDir, abs, sourceRoot, options, result);
      } catch (err) {
        // Contain the failure per subdirectory: keep the files already copied
        // and report the unreadable subtree instead of aborting the whole walk.
        result.failures.push(
          makeIngestFailure(
            abs,
            'COPY_FAILED',
            `Failed to read directory ${abs}: ${errorMessage(err)}`,
          ),
        );
        continue;
      }
      sawSupported = sawSupported || child.sawSupported;
      hadSuccess = hadSuccess || child.hadSuccess;
      continue;
    }
    if (!item.isFile()) {
      // Symlinks and special files are not followed (previous behavior); report
      // them so the caller can see what was left out.
      result.ignored.push(relative(sourceRoot, abs).split('\\').join('/'));
      continue;
    }
    if (isMyVoiceFile(item.name) || !isSupportedDocument(abs)) {
      result.ignored.push(relative(sourceRoot, abs).split('\\').join('/'));
      continue;
    }
    sawSupported = true;
    const rel = relative(sourceRoot, abs).split('\\').join('/');
    if (await ingestOneFile(kbDir, abs, rel, abs, options, result)) {
      hadSuccess = true;
    }
  }
  return { sawSupported, hadSuccess };
}

async function ingestOneFile(
  kbDir: string,
  source: string,
  relativePath: string,
  displayName: string,
  options: IngestOptions,
  result: KbIngestResult,
): Promise<boolean> {
  const dest = join(kbDir, relativePath);
  try {
    await mkdir(dirname(dest), { recursive: true });

    let destStat: Stats | undefined;
    try {
      destStat = await lstat(dest);
    } catch (err) {
      if (!isNotFoundError(err)) {
        throw err;
      }
    }

    if (destStat?.isSymbolicLink()) {
      result.failures.push(
        makeIngestFailure(
          displayName,
          'SYMLINK_DESTINATION',
          `Destination "${relativePath}" is a symlink; refusing to write through it.`,
        ),
      );
      return false;
    }
    if (destStat?.isDirectory()) {
      result.failures.push(
        makeIngestFailure(
          displayName,
          'COPY_FAILED',
          `Destination "${relativePath}" is a directory.`,
        ),
      );
      return false;
    }

    if (options.dedupe && destStat && (await filesEqual(source, dest))) {
      result.skipped.push(relativePath);
      return true;
    }

    await copyFile(source, dest);
    result.copied.push(relativePath);
    return true;
  } catch (err) {
    result.failures.push(
      makeIngestFailure(
        displayName,
        'COPY_FAILED',
        `Failed to copy "${source}" to "${relativePath}": ${errorMessage(err)}`,
      ),
    );
    return false;
  }
}

async function filesEqual(a: string, b: string): Promise<boolean> {
  const [hashA, hashB] = await Promise.all([hashFile(a), hashFile(b)]);
  return hashA === hashB;
}

async function hashBuffer(data: Buffer): Promise<string> {
  return createHash('sha256').update(data).digest('hex');
}

async function hashEquals(data: Buffer, path: string): Promise<boolean> {
  return (await hashBuffer(data)) === (await hashFile(path));
}

async function hashFile(path: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

/**
 * Why a recorded source was skipped during a re-sync.
 */
export type KbSyncSkipCode = 'SOURCE_NOT_FOUND' | 'NO_SUPPORTED_DOCS' | 'RESERVED_FILE';

/**
 * A recorded source that produced no document during a re-sync.
 */
export interface KbSyncSkip {
  /** Absolute source path. */
  source: string;
  /** Why the source was skipped. */
  code: KbSyncSkipCode;
  /** Human-readable explanation. */
  message: string;
}

/**
 * Outcome of re-syncing the knowledge base from recorded sources.
 */
export interface KbSyncResult {
  /**
   * KB-relative doc paths present after the sync (all managed docs, not only
   * the paths written by this run).
   */
  paths: string[];
  /** KB-relative paths copied or replaced during this sync. */
  copied: string[];
  /**
   * KB-relative root-level managed files removed during this sync (files no
   * source produced any more).
   */
  removed: string[];
  /**
   * Recorded sources that produced at least one ingested document (copied, or
   * skipped because the bytes were already identical).
   */
  ingestedSources: string[];
  /** Recorded sources that were skipped, with the reason. */
  skippedSources: KbSyncSkip[];
}

/**
 * Ingest failure codes that do not abort a batch or a re-sync.
 */
const IGNORABLE_INGEST_CODES: ReadonlySet<KbIngestErrorCode> = new Set<KbIngestErrorCode>([
  'UNSUPPORTED_TYPE',
  'NO_SUPPORTED_DOCS',
  'RESERVED_FILE',
]);

/**
 * Ingest failure codes a re-sync skips per source instead of failing: a
 * missing source is an expected outcome of re-syncing from stale paths.
 */
const SYNC_IGNORABLE_INGEST_CODES: ReadonlySet<KbIngestErrorCode> = new Set<KbIngestErrorCode>([
  ...IGNORABLE_INGEST_CODES,
  'SOURCE_NOT_FOUND',
]);

function isIgnorableIngestCode(code: KbIngestErrorCode): boolean {
  return IGNORABLE_INGEST_CODES.has(code);
}

function isSyncIgnorableIngestCode(code: KbIngestErrorCode): boolean {
  return SYNC_IGNORABLE_INGEST_CODES.has(code);
}

function isNotFoundError(err: unknown): boolean {
  return err instanceof Error && (err as NodeJS.ErrnoException).code === 'ENOENT';
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function isSupportedDocument(path: string): boolean {
  return CV_EXTENSIONS.includes(extname(path).toLowerCase());
}

function makeIngestFailure(
  name: string,
  code: KbIngestErrorCode,
  message: string,
): KbIngestFailure {
  return { name, code, message };
}

/**
 * List the knowledge-base doc relative paths currently present in the
 * campaign's `knowledge-base/` folder. Excludes the tool-owned `github/`
 * subfolder, any `*.json` caches, and the personal `my-voice.md` guide.
 * Returns an empty array when the folder is absent.
 * @param campaignRoot - Absolute path to the campaign root.
 * @returns The relative doc paths (e.g. `tips.md`, `sub/notes.txt`).
 */
export async function listKnowledgeBase(campaignRoot: string): Promise<string[]> {
  const kbDir = resolveKnowledgeBaseDir(campaignRoot);
  if (!(await pathExists(kbDir))) {
    return [];
  }
  return listKbDocRelPaths(kbDir, kbDir);
}

/**
 * Outcome of merging the staged knowledge base into the real one.
 */
interface MergeOutcome {
  /** KB-relative paths written or replaced during the merge. */
  copied: string[];
  /** KB-relative root-level managed files removed during the merge. */
  removed: string[];
}

/**
 * Whether the path exists as a symlink (false when it does not exist at all).
 */
async function isSymlink(path: string): Promise<boolean> {
  try {
    return (await lstat(path)).isSymbolicLink();
  } catch (err) {
    if (isNotFoundError(err)) {
      return false;
    }
    throw err;
  }
}

/**
 * Refuse to write through a symlinked directory inside the knowledge base, so
 * a source cannot escape the KB via a symlinked parent (e.g. a symlink a user
 * created under knowledge-base/).
 */
async function assertNoSymlinkedParents(kbDir: string, rel: string): Promise<void> {
  const parts = rel.split('/');
  parts.pop(); // the file itself
  let current = kbDir;
  for (const part of parts) {
    current = join(current, part);
    if (await isSymlink(current)) {
      throw new KbError(
        `Refusing to write through symlinked path "${current}" in the knowledge base.`,
      );
    }
  }
}

/**
 * Merge a freshly ingested staging knowledge base into the real one, writing
 * only files whose bytes differ (or that are missing) and removing managed root
 * files that no source produces. Preserves my-voice.md, *.json caches,
 * subdirectories and the github/ folder, so unchanged docs are not rewritten
 * and `copied` reflects what actually changed.
 *
 * @param kbDir - The real knowledge-base directory.
 * @param stagingDir - The fully ingested staging knowledge base.
 * @returns The paths written and the root files removed this run.
 */
async function mergeStagedKnowledgeBase(
  kbDir: string,
  stagingDir: string,
  pinned: readonly string[] = [],
): Promise<MergeOutcome> {
  const staged = await listKbDocRelPaths(stagingDir, stagingDir);
  const stagedRoot = new Set(staged.filter((rel) => !rel.includes('/')));
  const pinnedRoot = new Set(pinned);
  const copied: string[] = [];
  const removed: string[] = [];

  for (const rel of staged) {
    const source = join(stagingDir, rel);
    const dest = join(kbDir, rel);
    if (rel.includes('/') && (await pathExists(dest))) {
      // Files inside a KB subdirectory are user-owned: never overwrite them.
      // Checked before the symlink guard so an existing user-owned file is
      // preserved even when its KB path resolves through a symlink (we skip
      // it rather than write through the link); a genuinely new file under a
      // symlinked directory still aborts below.
      log.warn({ path: rel }, 'kb.sync.subdir_preserved');
      continue;
    }
    // Refuse to write through a symlinked directory inside the KB, so a source
    // cannot escape the KB via a symlinked parent (e.g. a symlink a user
    // created under knowledge-base/).
    await assertNoSymlinkedParents(kbDir, rel);
    if (await pathExists(dest)) {
      const destStat = await stat(dest);
      if (destStat.isDirectory()) {
        throw new KbError(`Destination "${rel}" is a directory.`);
      }
      if (await filesEqual(source, dest)) {
        continue;
      }
    }
    // Remove first so a symlink at the destination is replaced rather than
    // written through; the staged source then wins.
    await rm(dest, { force: true });
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(source, dest);
    copied.push(rel);
  }

  const entries = await readdir(kbDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile()) {
      // Preserve user subdirectories, github/ and anything else that is not a
      // managed root file.
      continue;
    }
    if (isMyVoiceFile(entry.name)) {
      continue;
    }
    if (!CV_EXTENSIONS.includes(extname(entry.name).toLowerCase())) {
      // Preserve caches, non-CV files and anything unmanaged.
      continue;
    }
    if (stagedRoot.has(entry.name)) {
      continue;
    }
    if (pinnedRoot.has(entry.name)) {
      // Uploaded through kb_add_files and pinned: re-sync must not delete it
      // even though no recorded source produces it.
      continue;
    }
    await rm(join(kbDir, entry.name), { recursive: true, force: true });
    removed.push(entry.name);
  }

  return { copied, removed };
}

/**
 * Restore `backupKb` to `kbDir` using a staging copy and renames on the same
 * filesystem, so the KB is never absent for long. If the swap fails, the
 * partial KB is put back and the error propagates; the caller keeps the
 * backup.
 */
async function restoreKnowledgeBase(kbDir: string, backupKb: string): Promise<void> {
  const parent = dirname(kbDir);
  const staging = await mkdtemp(join(parent, '.jho-kb-restore-'));
  try {
    await cp(backupKb, staging, { recursive: true });
    const retired = join(parent, `.jho-kb-retired-${process.pid}-${Date.now()}`);
    await rename(kbDir, retired);
    try {
      await rename(staging, kbDir);
    } catch (err) {
      // Put the partial KB back before rethrowing; the backup is still intact.
      await rename(retired, kbDir);
      throw err;
    }
    await rm(retired, { recursive: true, force: true }).catch(() => {});
  } finally {
    await rm(staging, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Build the skip record for one source that produced no document.
 *
 * @param source - Absolute source path.
 * @param failure - The batch's first failure, when it has one.
 * @returns The skip record, keyed by the failure's code when it is a skip code.
 */
export function toSyncSkip(source: string, failure: KbIngestFailure | undefined): KbSyncSkip {
  const code: KbSyncSkipCode =
    failure?.code === 'SOURCE_NOT_FOUND' || failure?.code === 'RESERVED_FILE'
      ? failure.code
      : 'NO_SUPPORTED_DOCS';

  return {
    source,
    code,
    message: failure?.message ?? `No supported documents (PDF, DOCX, MD, TXT) found at ${source}.`,
  };
}

/**
 * Re-sync the knowledge base from recorded sources.
 *
 * When `sources` is non-empty, docs are re-pulled from those external paths.
 * Supported files at the knowledge-base root are replaced when the source
 * differs and removed when no source produces them, except files pinned by
 * `knowledgeBase.pinned` (uploaded through `kb_add_files`); the tool-owned
 * `github/` subfolder, `*.json` caches, the personal `my-voice.md` guide,
 * non-CV files at the root, and every file inside a subdirectory are kept.
 * When `sources` is empty, the knowledge base is re-scanned in place: docs
 * placed manually or via `jho kb add` are left untouched and reported back.
 *
 * Missing sources and sources with no supported document are reported in
 * `skippedSources` and do not fail the sync: the remaining sources still
 * apply. When no source contributes a document, the snapshot is restored and
 * the knowledge base is left exactly as it was — it is never cleared into an
 * empty result. A copy failure (for example a destination that is a directory)
 * is still fatal: the snapshot is restored and a {@link KbError} is thrown, so
 * a failed update cannot leave the KB half-repopulated.
 *
 * Before clearing, the KB is snapshotted; if any source fails to re-pull, the
 * snapshot is restored via a staging copy and rename, so a failed update cannot
 * leave the KB cleared or partially repopulated. The backup is removed after a
 * successful sync or restore; if the restore itself fails, the snapshot is kept
 * and both errors are reported with its path. The snapshot is taken inside the
 * same try, so a snapshot failure removes the partial backup, clears nothing,
 * and throws a KbError.
 * @param campaignRoot - Absolute path to the campaign root.
 * @param sources - Source paths recorded at init (may be empty).
 * @param pinned - Relative KB paths uploaded via `kb_add_files`; they are
 *   preserved when no source produces them, even though they are not re-pulled.
 * @returns The sync result: all doc paths now present, what was copied, which
 *   sources produced documents, and which sources were skipped and why.
 * @throws {KbError} If a source exists but a file cannot be copied; the KB is restored.
 */
export async function syncKnowledgeBase(
  campaignRoot: string,
  sources: string[],
  pinned: string[] = [],
): Promise<KbSyncResult> {
  const kbDir = resolveKnowledgeBaseDir(campaignRoot);

  if (sources.length === 0) {
    return {
      paths: await listKnowledgeBase(campaignRoot),
      copied: [],
      removed: [],
      ingestedSources: [],
      skippedSources: [],
    };
  }

  const existed = await pathExists(kbDir);
  let backup: string | undefined;
  let keepBackup = false;
  let snapshotComplete = false;
  let snapshotStarted = false;
  let previousPaths: string[] = [];
  let modifying = false;
  let staging: string | undefined;

  try {
    staging = await mkdtemp(join(tmpdir(), 'jho-kb-sync-stage-'));
    if (existed) {
      snapshotStarted = true;
      previousPaths = await listKnowledgeBase(campaignRoot);
      backup = await mkdtemp(join(tmpdir(), 'jho-kb-sync-backup-'));
      await cp(kbDir, join(backup, 'kb'), { recursive: true });
      snapshotComplete = true;
    }

    const result: KbSyncResult = {
      paths: [],
      copied: [],
      removed: [],
      ingestedSources: [],
      skippedSources: [],
    };

    for (const source of sources) {
      const batch = await runIngest(campaignRoot, [source], { dedupe: true }, staging);
      const hardFailures = batch.failures.filter(
        (failure) => !isSyncIgnorableIngestCode(failure.code),
      );
      if (hardFailures.length > 0) {
        throw new KbError(hardFailures.map((failure) => failure.message).join(' '));
      }
      if (batch.ingestedSources.length > 0) {
        result.ingestedSources.push(source);
      } else {
        const skip = toSyncSkip(source, batch.failures[0]);
        result.skippedSources.push(skip);
        log.warn({ source: skip.source, code: skip.code }, 'kb.sync.source_skipped');
      }
    }

    if (result.ingestedSources.length === 0) {
      // Everything was ingested into staging only, so the real KB was never
      // touched: it stays byte-identical, and an absent KB stays absent (no
      // empty directory left behind).
      result.paths = existed ? previousPaths : [];
      return result;
    }

    modifying = true;
    const merged = await mergeStagedKnowledgeBase(kbDir, staging, pinned);
    result.copied = merged.copied;
    result.removed = merged.removed;
    result.paths = await listKnowledgeBase(campaignRoot);
    return result;
  } catch (err) {
    if (staging === undefined) {
      // The staging directory itself could not be created: nothing was written,
      // so surface a KbError. Gating on the staging directory (not on the
      // snapshot flags, which are only set when the KB already existed) keeps a
      // first-run failure after staging — a source refusal or a merge abort —
      // from being mislabeled as a temp-setup failure, and keeps the
      // absent-KB cleanup below reachable so a partial KB is removed.
      throw new KbError(`Failed to prepare the knowledge-base re-sync: ${errorMessage(err)}`);
    }
    if (!snapshotComplete && snapshotStarted) {
      // The snapshot failed before any write: the KB is intact and the partial
      // backup is removed by the finally. Surface a KbError instead of letting
      // a raw cp/mkdtemp error escape.
      throw new KbError(
        `Failed to back up the knowledge base before re-sync: ${errorMessage(err)}`,
      );
    }
    if (modifying) {
      try {
        if (backup) {
          await restoreKnowledgeBase(kbDir, join(backup, 'kb'));
        } else {
          // The KB did not exist before the sync; drop the partial output.
          await rm(kbDir, { recursive: true, force: true });
        }
      } catch (restoreErr) {
        // Keep the backup: the KB may be missing or partial, and it is the only
        // recoverable copy. Surface both errors and point at the backup.
        keepBackup = true;
        log.error({ err, restoreErr, backup }, 'kb.sync.restore_failed');
        if (backup) {
          throw new KbError(
            `Failed to re-sync knowledge base: ${errorMessage(err)}. ` +
              `Restore also failed (${errorMessage(restoreErr)}); ` +
              `the previous knowledge base is backed up at ${join(backup, 'kb')}`,
          );
        }
        throw err;
      }
    }
    throw err;
  } finally {
    // Remove the staging copy and, unless it is the only recoverable copy, the
    // backup. Cleanup failures must not mask the sync result.
    await Promise.all([
      staging ? rm(staging, { recursive: true, force: true }) : Promise.resolve(),
      backup && !keepBackup ? rm(backup, { recursive: true, force: true }) : Promise.resolve(),
    ]).catch((cleanupErr) => {
      log.warn({ cleanupErr }, 'kb.sync.temp_cleanup_failed');
    });
  }
}

async function listKbDocRelPaths(root: string, dir: string): Promise<string[]> {
  const out: string[] = [];
  const items = await readdir(dir, { withFileTypes: true });
  for (const item of items) {
    const abs = join(dir, item.name);
    if (item.isDirectory()) {
      if (item.name === 'github') {
        continue;
      }
      out.push(...(await listKbDocRelPaths(root, abs)));
      continue;
    }
    if (item.isFile()) {
      if (isMyVoiceFile(item.name)) {
        continue;
      }
      if (extname(item.name).toLowerCase() === '.json') {
        continue;
      }
      if (!CV_EXTENSIONS.includes(extname(item.name).toLowerCase())) {
        continue;
      }
      out.push(relative(root, abs).split('\\').join('/'));
    }
  }
  return out;
}

/** Error thrown by knowledge-base ingestion operations. */
export class KbError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KbError';
  }
}
