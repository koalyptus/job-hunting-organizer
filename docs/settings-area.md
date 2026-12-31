# Settings area — plan and scope boundaries

Status: validation and secret/empty/offline enablers landed (#155, #157); the Settings tabs and M2 work are still pending. Tracks [#154]–[#174]; this document is [#175].
Milestones: [#2 "Settings area - configuration"] and [#3 "Settings area - files and MD editing"].

## Purpose

The browser extension's options page is the intended long-term settings surface: every step and config value of the CLI `jho init` wizard represented in one place, with a first-run wizard in the extension as a separate workstream later. Today settings are edited via the CLI; the extension cannot start the MCP server on its own (manual `jho mcp --http`, see [#146]) and all values may be empty.

The extension talks to the local MCP server over Streamable HTTP; the MCP tool set is the contract, and the extension never touches the filesystem. Settings writes are targeted patches to global/campaign config, never a re-run of `init`.

## Proposed tabs

M1 — configuration only (no MD/file editing, no Profile tab):

- **Bridge** — bridge status, address, Save/Refresh. Loopback-only and non-empty address validation; no auto-start ([#146] is separate).
- **Sources** — LinkedIn URL and CV path. Config only; no KB file add/ingest/re-sync yet (M2).
- **LLM** — manage the LLM list: per-entry `baseUrl`, `apiKey`, `model`, `timeoutMs`, plus add/remove. Empty allowed.
- **GitHub** — user, token, repos. Token redacted in the UI; empty means unset.
- **Campaign** — campaign selector, editable name (with confirmation). The applied folder and profile stay at fixed paths inside the campaign; they are not config keys. Renaming is bridge-backed (#189).
- **Knowledge base** — `maxChars` (config only; not edited in the UI), sources (config only; no file UI in M1); `knowledgeBase.dir` remains in the config for compatibility/read.
- **General** — logging level/file, fetch timeout, data root.

M2 — files and MD editing:

- **Profile** — `profile.md` MD editor (CodeMirror 6), target roles, rebuild ([#171]).
- **Documents** — picker/list of generated MD documents, editor/preview ([#170], [#172]).
- **Knowledge base** — add-files UI and re-sync ([#173]); backend endpoints in [#169].

The M1 tab set is deliberately incomplete: it is the configuration surface, not the editing surface.

## Issue map

M1 — milestone [#2], configuration only:

- [#154] Add `update_campaign_config` MCP tool (enabler)
- [#155] Settings validation: empty allowed, format-only
- [#156] Add campaign selector to Settings
- [#157] Shared secret, empty and offline state for Settings
- [#158] Settings Sources tab: LinkedIn URL and CV path
- [#159] Settings LLM tab: manage the LLM list
- [#160] Fix single-object LLM writes to emit the array (defect)
- [#161] Settings GitHub tab: user, token, repos
- [#162] Settings Campaign tab: applied dir, name, profile path
- [#163] Settings General tab: logging, fetch timeout, data root
- [#164] Settings Knowledge base tab: config only
- [#165] Docs and M1 acceptance: Settings configuration

M2 — milestone [#3], files and MD editing:

- [#166] MCP endpoints to read/write/list generated documents
- [#167] MCP tool to rebuild `profile.md`
- [#168] MCP tool to edit target roles in `profile.md`
- [#169] MCP endpoints for KB file add/ingest/re-sync/sources
- [#170] CodeMirror 6 MD editor and preview component
- [#171] Settings Profile tab: MD editor, target roles, rebuild
- [#172] Document picker/list for generated MD documents
- [#173] Settings Knowledge base: add files UI and re-sync
- [#174] M2 integration, e2e and docs

### Extension bridge messages

The options page talks to the background worker, which translates messages into
MCP tool calls so the CLI/MCP writers stay the single source of truth. [#189]
adds `bridge/renameCampaign` with `{ from, to }`. [#191] adds
`bridge/createCampaign` with `{ campaign }` (backed by the `create_campaign`
MCP tool). [#193] types the new name, requires an explicit confirmation, calls
the bridge, and reloads the campaign list/config on success; the backend keeps
final authority on the name. [#196] adds `bridge/removeCampaign` with
`{ campaign }` (backed by the `remove_campaign` MCP tool).

## Decisions recorded

- **The extension's active campaign is authoritative for renames.** `bridge/renameCampaign` carries `{ from, to }`, but the background handler refuses when `from` differs from the stored active campaign: the MCP self-rename guard only inspects the server process cwd. On success the handler stores the new name and refreshes the campaign list (returned in the response); a failed list refresh still reports success because the rename itself already landed.

- **All campaign lifecycle mutations share one lock.** create/init/rename/remove take the campaigns parent lock first, then the campaign lock, so a create cannot interleave with an `init` reinitializing the same name. The parent lock is taken first everywhere so nesting order is consistent. A failed create removes the partial campaign directory before rethrowing.
- **Creating a campaign uses a dedicated MCP tool, not `init`.** `init` writes the global config (creating it with localhost defaults when absent) and reinitializes an existing campaign — overwriting its profile after a backup — so it cannot express "create, fail if present". `create_campaign` writes only the campaign-side half of `jho init --yes` (directories, voice-guide template, `config.json`, skeleton `profile.md`) and refuses a duplicate. Both paths share `runLockedInitSteps` via an explicit `skipGlobalConfig` flag.
- **Creating a campaign does not switch the active campaign.** The bridge returns the created name plus a refreshed list; the UI opts in with `setCampaign`/refresh. Renaming must switch because the campaign's identity changed; creating a new one must not silently move what the extension is showing.
- **Removing a campaign requires the UI's explicit confirmation and never removes the active campaign.** `bridge/removeCampaign` refuses when the target is the stored active campaign (switch first). The last-campaign rule is enforced by the backend under the campaign lifecycle lock (`remove_campaign` with `preventLastCampaign: true`), so an external CLI/MCP removal cannot make the target the last campaign between a bridge-side check and the delete; the backend re-checks existence and the campaign count under the same lock and refuses with a typed error. The bridge passes `confirm: true` to `remove_campaign`, and the MCP tool now requires that explicit flag instead of skipping its prompt when the argument is omitted. The last campaign therefore cannot be deleted through the bridge; a separate reset/start-over flow would be needed, and deletion is permanent with no undo.

- **All values may be empty, with one exception.** Settings must not require a valid or complete setup; most values are format-only, and init keeps its stricter validation. The Bridge address is the exception: it must be non-empty and loopback-only, mirroring the bridge validation.
- **The LLM list is an array.** The schema temporarily accepts a single object, but writes must emit the array; [#160] fixes the write path. A single object in storage is legacy input, not the canonical shape.
- **Configurable paths are limited to sources.** `cv.path`, `linkedin.url` and `knowledgeBase.*` are editable. `applied.dir` and `profile.path` were removed as unused keys: applied and profile live at fixed paths inside the campaign. Changing settings never moves existing data.
- **No MD/file editing in M1.** No Profile tab and no editor in M1; profile.md content, target roles and rebuild, KB file operations and generated-document editing are M2 only.
- **No profile.md import in M1.** Rebuild and target-role editing are M2 ([#167], [#168], [#171]); importing an existing profile.md is an open question below.
- **Settings edits are patches, not init.** `init` remains the CLI first-run path; the extension never re-runs it. A first-run wizard in the extension is a separate workstream.
- **Secrets are never displayed in plaintext.** API keys and GitHub tokens are read/written through the bridge/MCP and shown redacted; logs never contain user content.
- **No data relocation.** Settings change paths; it does not move existing applications or knowledge-base files.
- **KB binary transfer is base64 contents over the MCP bridge.** The extension sends `{ name, dataBase64 }` files; the path form is CLI/local-only and is not exposed over HTTP. `kb_add_files` (base64) is registered on both transports; the path-based `kb_add` and `kb_sources` (which returns local source paths) are stdio/CLI only, so a bridge client cannot name local paths. `kb_update` re-syncs on both. Limits (5 MiB/file, 10 MiB/batch, 20 files), name sanitization, and per-file error codes are in [kb-transfer-contract.md](kb-transfer-contract.md); ingest and the MCP tool landed in #210/#212.

## Open questions

1. **LLM list at runtime.** With multiple entries, which one is primary/active for generation, or is there routing/round-robin? The M1 list UI must be useful before this is resolved.
2. **Path fields: applied/profile are not editable.** They are fixed internal paths; only CV/LinkedIn/knowledge-base settings are configurable. If external data locations are ever required, that is a separate feature with explicit migration.
3. **profile.md import.** M2 has rebuild and target-role editing; is importing an existing profile.md (like `init --profile`) in M2 scope or later?
4. **KB binary transfer — resolved by #209/#212.** Base64 contents over the existing
   MCP bridge; the path form stays CLI/local-only and is not exposed over HTTP.
   `kb_add_files` (base64) is available on both transports, while `kb_add`
   (path sources) and `kb_sources` (which returns local source paths) are
   stdio/CLI only, so a bridge client cannot name local paths. `kb_update`
   re-syncs on both. See [#209]; this affects [#169] and [#173].
5. **Document scope.** Which generated MD documents appear in the Documents list (profile.md, cover-letter, prepare, retro, qa, and whether application-specific docs are shown), and is the list campaign-level or per-application?

## Non-goals

- Re-running `init` from settings, migrating or relocating existing data, starting the MCP server automatically ([#146] separate), replacing the CLI, or a server inside the browser.

## Next steps

M1: enablers first ([#154]–[#157]), then the tabs ([#158]–[#164]), then [#165] docs and acceptance.

M2 execution order: profile.md rebuild and target-role endpoints first ([#167], [#168]), then generated-document read/write/list endpoints ([#166]), then KB file/ingest/re-sync/sources endpoints ([#169]); then the matching frontend ([#170]–[#173]) and integration/docs ([#174]).

[#154]: https://github.com/koalyptus/job-hunting-organizer/issues/154
[#155]: https://github.com/koalyptus/job-hunting-organizer/issues/155
[#156]: https://github.com/koalyptus/job-hunting-organizer/issues/156
[#157]: https://github.com/koalyptus/job-hunting-organizer/issues/157
[#158]: https://github.com/koalyptus/job-hunting-organizer/issues/158
[#159]: https://github.com/koalyptus/job-hunting-organizer/issues/159
[#160]: https://github.com/koalyptus/job-hunting-organizer/issues/160
[#161]: https://github.com/koalyptus/job-hunting-organizer/issues/161
[#162]: https://github.com/koalyptus/job-hunting-organizer/issues/162
[#163]: https://github.com/koalyptus/job-hunting-organizer/issues/163
[#164]: https://github.com/koalyptus/job-hunting-organizer/issues/164
[#165]: https://github.com/koalyptus/job-hunting-organizer/issues/165
[#166]: https://github.com/koalyptus/job-hunting-organizer/issues/166
[#167]: https://github.com/koalyptus/job-hunting-organizer/issues/167
[#168]: https://github.com/koalyptus/job-hunting-organizer/issues/168
[#169]: https://github.com/koalyptus/job-hunting-organizer/issues/169
[#170]: https://github.com/koalyptus/job-hunting-organizer/issues/170
[#171]: https://github.com/koalyptus/job-hunting-organizer/issues/171
[#172]: https://github.com/koalyptus/job-hunting-organizer/issues/172
[#173]: https://github.com/koalyptus/job-hunting-organizer/issues/173
[#174]: https://github.com/koalyptus/job-hunting-organizer/issues/174
[#175]: https://github.com/koalyptus/job-hunting-organizer/issues/175
[#146]: https://github.com/koalyptus/job-hunting-organizer/issues/146
[#2]: https://github.com/koalyptus/job-hunting-organizer/milestone/2
[#3]: https://github.com/koalyptus/job-hunting-organizer/milestone/3
