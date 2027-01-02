# KB transfer contract (spike #209)

Part of [#169] (sub-issue 1 of 4). This document records the transport decision
and the extension -> bridge -> MCP contract for adding files to a campaign
knowledge base (KB). It is a contract; ingestion and source recording follow
in #210, re-sync in #211, and the MCP tool surface in #212 (all implemented;
see Status).

## Decision

**Base64 file contents over the existing MCP bridge.** The extension sends
files as `{ name, dataBase64 }` to the bridge, which calls the MCP tool. The
path form (`jho kb add <path>`, MCP `kb_add` with `paths`) stays available on
the CLI/local path and is registered on stdio only; #212 made registration
transport-aware so it is not exposed over HTTP (see Enforcement status below).
There is no new upload endpoint and no client-supplied destination path.

**Enforcement status (closed by #212):** registration is transport-aware.
`kb_add_files` (base64 contents) is registered on both transports;
`kb_add` (path sources) is registered on stdio/CLI only, so a bridge client
over HTTP cannot name arbitrary local paths. `kb_sources`, which returns
recorded local source paths, is stdio-only as well. `read_campaign_config`
and `read_config` are available on both transports; over HTTP they replace
absolute local paths (sources, CV/profile/applied/KB dirs, `dataRoot`,
`logging.file`, and any other absolute path string) with `[REDACTED]`, so they
cannot be used to enumerate local files. `read_logs`, which returns raw log
lines that can contain absolute paths, is stdio-only. Every campaign-taking
tool validates its name through the shared `CampaignParam` schema with
`validateName` (no separators, dots, or traversal); `create_campaign` and
`init` validate in their workflows. The KB tools additionally require the
campaign to exist. `get_root` is stdio-only because it returns the absolute
campaign root. A bridge client over HTTP sees `kb_add_files` and
`kb_update` for knowledge-base writes. Over HTTP,
`kb_update` redacts absolute source paths on success: `ingestedSources` and
`skippedSources` are empty and
`ingestedSourceCount`/`skippedSourceCount` carry the counts; on failure it
returns a generic `kb_update failed` error, and the HTTP path logs a generic
code rather than the raw message.

Rationale:

- A browser extension cannot expose a real filesystem path for a
  user-selected `File`; browser security suppresses or empties paths. A
  path-only contract would make the UI impossible.
- The bridge is already the established channel: MCP over Streamable HTTP on
  loopback, with extension-origin and DNS-rebinding protections. Reusing it
  avoids a second server, auth model, CORS policy, upload lifecycle, and
  partial-write story.
- MCP tool arguments are JSON, so base64 is the natural binary encoding. The
  cost is ~33% size overhead and a JSON string per file; KB documents are
  small, and hard limits keep a batch bounded.
- Path trust belongs to the local operator, not the browser. Letting a bridge
  client name arbitrary local paths (for example `~/.ssh/id_rsa`) would turn a
  browser-origin request into a local file read and copy. The bridge therefore
  carries contents, never paths.

Trade-offs and rejected alternatives:

- **Separate multipart upload endpoint:** faster for very large files, but it
  adds a second unauthenticated loopback surface, its own session/partial-write
  handling, and a second path-safety story. Not worth it for KB-sized documents.
- **Paths over the bridge:** rejected as above; it is the local CLI trust
  model, not a browser one.
- **Chunked/streaming transfer:** MCP tool arguments are one JSON call; chunking
  adds protocol complexity for no KB-size benefit. Revisit only if file limits
  become a real user-facing problem.
- **MCP content blocks instead of tool arguments:** content blocks are for model
  input, not a tool input schema; arguments keep the contract inspectable and
  testable.

## Wire contract

Extension (UI) -> background: `bridge/kbAddFiles` with `{ campaign, files }`,
where each file is `{ name, dataBase64 }`. The TypeScript types are added in
`browser-extension/src/bridge/messages.ts`; the MCP tool lands with #212 and
the background case and UI with #173.

Background -> MCP: `kb_add_files` takes `{ campaign, files }` with the same
per-file shape. The path-based tool keeps its current `paths` shape under the
name `kb_add` and is stdio/CLI only, so the bridge never receives it;
`kb_sources` (which returns local source paths) is stdio-only for the same
reason, as is `read_logs` (raw log lines can contain absolute paths).
`kb_update` is available on both transports; over HTTP it redacts source paths
and returns counts instead, and on failure returns a generic error while
logging a generic code rather than the raw message. `read_campaign_config` and
`read_config` are available on both transports; over HTTP absolute local paths
are replaced with `[REDACTED]`, while stdio keeps them. All campaign-taking
tools validate the campaign name through the shared `CampaignParam` schema
(`validateName`), so absolute/`..` names are rejected; `create_campaign` and
`init` validate in their workflows. The KB tools additionally require the
campaign to exist; `get_root` is stdio-only because it returns the absolute
root.

- `name`: a relative path under the campaign KB, using `/` separators. Backslashes
  from Windows clients are normalized to `/`. Absolute paths, drive letters,
  `.`/`..`/empty segments, control characters, Windows-illegal characters
  (`< > : " | ? *`), and trailing dots/spaces are rejected. Windows device
  names in any path component (`CON`, `PRN`, `AUX`, `NUL`, `CONIN$`,
  `CONOUT$`, `CLOCK$`, `COM1`-`COM9`, `LPT1`-`LPT9`, with or without an
  extension) are rejected so writes work on Windows too. Each path
  component is limited to 255 UTF-8 bytes (OS `NAME_MAX`), independent of the
  255-character whole-path limit. The server derives the destination from the
  validated name; the client never chooses a destination outside the KB.
- `dataBase64`: standard base64 (RFC 4648), padded, no `data:` prefix, no
  whitespace, and canonical (re-encoding the decoded bytes reproduces the input).
  Bytes are opaque; no charset is assumed.
- Allowed extensions: `.pdf`, `.docx`, `.md`, `.txt` (case-insensitive), matching
  the existing ingestion set.
- Reserved basename: `my-voice.md` (the tool-owned voice guide) is rejected, not
  overwritten.

## Limits

Defaults, enforced server-side (the client may precheck, but the server is
authoritative):

| Limit           | Default                        | Rationale                                                    |
| --------------- | ------------------------------ | ------------------------------------------------------------ |
| Files per batch | 20                             | Bounds picker batches and result size                        |
| Size per file   | 5 MiB                          | KB documents are small; large PDFs are the realistic ceiling |
| Total per batch | 10 MiB                         | Bounds the JSON/base64 payload and decoded memory per call   |
| Path length     | 255 characters                 | Filename/path sanity                                         |
| Component bytes | 255                            | OS `NAME_MAX` per path segment (UTF-8)                       |
| Extensions      | `.pdf`, `.docx`, `.md`, `.txt` | Matches existing ingestion                                   |
| Reserved name   | `my-voice.md`                  | Tool-owned voice guide                                       |

- An oversized file is rejected before decoding whenever its encoded length
  exceeds the budget, which bounds the decoded allocation; the encoded string
  itself is already in memory when it arrives. A padded string that fits the
  length but decodes past the limit is caught by the decoded-size check. A batch
  that exceeds the file count is rejected before processing. A file that would
  exceed the batch total is reported as that file's failure; earlier files
  remain accepted.

## Path safety

- **Bridge/HTTP:** the wire format has no path field, so traversal, absolute
  paths, and symlink sources are structurally impossible. The destination is
  always `<campaign>/knowledge-base/<validated name>`, never outside the KB.
  The server must also refuse to write through a pre-existing symlink at the
  destination (replace/unlink first or use `O_NOFOLLOW`); that write-path rule
  is carried by #210.
- **CLI/local path mode:** absolute paths and paths relative to the campaign
  root are accepted (existing behavior; relative is resolved against the
  campaign root, not the process cwd). The local operator is the trust boundary
  and a symlink source is followed; entries inside a scanned folder that are
  symlinks or other non-regular files are not followed and are reported in
  `ignored`. This mode is intended not to be exposed by the HTTP bridge, but
  registration is currently transport-agnostic; #212 must close that gap (see
  Enforcement status above).
- **If a path mode is ever added to the bridge:** resolve against an explicit
  allowlisted root, reject absolute paths and `..`, `lstat` and reject symlinks
  that resolve outside the root, reject non-regular files (devices, FIFOs,
  sockets), and cap bytes while copying so a huge source cannot exhaust memory.
  Not shipped by this spike.
- **Collisions/dedupe:** decided in #210 (see "Dedupe decision" below). This
  contract only guarantees a safe destination inside the KB.

## Dedupe decision (recorded by #210)

Re-adding content whose bytes are already at the destination is a no-op: the
path is reported in `skipped`, not `copied`, and not as a failure. If the
destination exists with different bytes at the same relative path, it is
replaced and reported in `copied`. While scanning a folder, unsupported
extensions and the tool-owned `my-voice.md` are collected in `ignored` so the
caller can show what was left out; they do not fail the batch. A missing
source, a symlinked destination, or a copy failure is a per-file entry in
`failures` and does not abort the batch.

Path-based results (`jho kb add`, path-based `kb_add`) include `skipped` and
`ignored` alongside the contract's `copied`/`failures`, plus `ingestedSources`
(the absolute source paths that produced at least one ingested document —
copied or skipped — used to update `knowledgeBase.sources`; a source whose
files all fail is not listed). The file-based tool (`kb_add_files`, #212) uses
the same result fields, with `ingestedSources` empty because it carries no
source paths. It also pins every file it copies or skips in
`knowledgeBase.pinned` (relative paths) so a later `kb_update` does not delete
it as an orphan of the recorded sources. Pinned files are never removed by a
re-sync; a source that produces the same path still replaces it. Duplicate
names in one batch (case-insensitive) are rejected before anything is written.
KB paths are case-insensitive for uploads: if an existing entry at that
relative path differs only by case, the upload replaces it and pins its
existing name; if more than one case variant exists, the batch is rejected.

Path-mode failure codes: `INVALID_REQUEST`,
`SOURCE_NOT_FOUND`, `UNSUPPORTED_TYPE`, `NO_SUPPORTED_DOCS`, `RESERVED_FILE`,
`SYMLINK_DESTINATION`, `COPY_FAILED`, `INVALID_SOURCE`.

## Error shape

Per-file failures do not fail the batch. The MCP result is JSON text:

```json
{
  "ok": true,
  "copied": ["notes/tips.md"],
  "failures": [
    {
      "name": "bad.exe",
      "code": "UNSUPPORTED_TYPE",
      "message": "Unsupported file type \".exe\" for \"bad.exe\"; allowed: .pdf, .docx, .md, .txt."
    }
  ]
}
```

`copied` paths are relative to `knowledge-base/`. A batch-level violation
(empty batch, too many files) returns an MCP error (`isError: true`) with
`{ "ok": false, "error": { "code": "TOO_MANY_FILES", "message": "..." } }`.
If every file fails per-file validation, the result is still `ok: true` with an
empty `copied` and the failures, so the UI can show each reason. Path-based
results additionally return `skipped` and `ignored` (see the dedupe decision
above).

Codes: `INVALID_REQUEST`, `TOO_MANY_FILES`, `FILE_TOO_LARGE`, `BATCH_TOO_LARGE`,
`UNSUPPORTED_TYPE`, `INVALID_FILENAME`, `RESERVED_FILE`, `WINDOWS_RESERVED_NAME`,
`INVALID_BASE64`, `EMPTY_FILE`.

## Non-goals and compatibility

- No ingest, copy, dedupe, source recording, or re-sync in this spike (#210,
  #211). The codec returns decoded bytes and normalized names for the caller.
- No MCP tool registration in this spike. The extension types are declared;
  #212 implements the tool surface (`kb_add_files`, `kb_sources`) and the
  transport-aware registration, while the extension background case and UI
  picker remain #173.
- No UI file picker (#173).
- Existing `jho kb add`, `jho kb update`, and path-based `kb_add` behavior is
  unchanged apart from the #210 ingest decisions above: identical re-adds are
  no-ops and per-file errors no longer fail the whole batch;
  `knowledgeBase.sources` semantics are unchanged (#211).

## Status

Recorded for #169. Implementation follows in #210 (add/ingest), #211 (re-sync),
and #212 (MCP tool surface). The only code in this spike is the pure codec
(`src/workflow/campaign/kb-transfer.ts`) and the extension wire types; neither
performs ingestion.

## Re-sync semantics (recorded by #211)

`jho kb update` (MCP `kb_update`) re-pulls from `knowledgeBase.sources`, the
absolute paths recorded by `jho init` or added by `jho kb add`. A re-sync:

- replaces a supported file at the knowledge-base root when the source bytes
  differ, and removes it when no recorded source produces it; files that are
  already identical are left in place and are not listed in `copied`;
- keeps the tool-owned `github/` subfolder, `*.json` caches, the personal
  `my-voice.md` guide, and non-CV files at the root; files inside a
  knowledge-base subdirectory are user-owned: a re-sync never modifies or
  removes them, and a source file that would collide with an existing KB
  subdirectory file is skipped (the KB file wins), while new files under
  subdirectories are added; cleanup only manages root-level supported files;
- skips a source that is missing or holds no supported document, reports it per
  source (`SOURCE_NOT_FOUND`, `NO_SUPPORTED_DOCS`, or `RESERVED_FILE`), and
  still applies the remaining sources;
- leaves the knowledge base untouched when no source contributes a document:
  the real tree is never written, and an absent KB stays absent (no empty
  directory is created);
- rolls back the whole sync and exits non-zero when a file cannot be copied
  (for example a destination that is a directory), restoring the snapshot.

The MCP result shape is:

```json
{
  "ok": true,
  "present": ["a.md"],
  "copied": ["a.md"],
  "removed": ["stale.md"],
  "ingestedSources": ["/abs/source"],
  "skippedSources": [
    { "source": "/abs/gone", "code": "SOURCE_NOT_FOUND", "message": "Source not found: /abs/gone" }
  ]
}
```

`present` lists every managed doc after the sync; `copied` lists only the paths
this run wrote or replaced; `removed` lists the managed root files this run
deleted (none when nothing was removed); `skippedSources` is empty when every
recorded source produced at least one document. `count` and `paths` are
deprecated aliases of `present` for clients of the pre-#211
`{ count, paths }` shape; new clients should use `present`. Path-based
`kb_add` results are unchanged apart from the #210 ingest decisions.

## Status

Recorded for #169. Add/ingest (#210), re-sync (#211), and the MCP tool surface
(#212) are implemented on top of this contract: `kb_add_files` takes
`{ campaign, files }` and writes through `ingestKnowledgeBaseFiles`, pinning
the files it places in `knowledgeBase.pinned` so `kb_update` preserves them,
`kb_update` re-syncs from recorded sources and preserves pinned uploads, and
`kb_sources` (stdio) lists them. The extension background case and UI picker (#173) remain separate. The
spike's own code is the pure codec (`src/workflow/campaign/kb-transfer.ts`) and
the extension wire types; ingestion lives in `src/workflow/campaign/kb-ingest.ts`
and performs no transport work.

[#169]: https://github.com/koalyptus/job-hunting-organizer/issues/169
