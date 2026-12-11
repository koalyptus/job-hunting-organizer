# Roadmap

11 phases (0–10+). Each phase ends with the user committing manually.

## Status

- [x] **Phase 0** — Planning artifacts
- [x] **Phase 1** — Skeleton & toolchain
- [x] **Phase 2** — Core infra (paths, config, logger, slug, frontmatter, markers)
- [x] **Phase 3** — LLM client & profile building
  - [x] 3a — LLM client
  - [x] 3b — CV parser + GitHub client
  - [x] 3c — Target roles
  - [x] 3d — Profile builder
  - [x] 3e — Knowledge base caching & evals
- [x] **Phase 4** — CLI scaffolding & `init` wizard
  - [x] 4a — CLI framework & command module structure
  - [x] 4b — Real commands (rename-campaign, campaign inference)
  - [x] 4c — Init wizard
  - [x] 4d — Tests & polish
- [x] **Phase 5** — JD extraction & `track`
  - [x] 5a — Data schemas & applications core
  - [x] 5b — JD fetch & extraction
  - [x] 5c — Target role suggestion
  - [x] 5d — jho track CLI
    - [x] 5d1 — CLI logging integration (incl. `disableFileLogging` config flag)
    - [x] 5d2 — `jho track <slug> --refresh` (re-fetch JD for existing application)
    - [x] 5d3 — `--verbose` CLI flag (enables terminal output for a single run)
  - [x] 5e — jho list
  - [x] 5f — core/stats & jho stats
  - [x] 5g — Tests, docs & polish
- [x] **Phase 6** — Cover letter & Q&A
  - [x] 6a — Cover letter core
  - [x] 6b — Q&A core
  - [x] 6c — CLI commands (cover-letter + answer)
  - [x] 6d — Tests, docs & polish
  - [x] 6e — Steer: custom LLM instructions per command
- [x] **Phase 7** — Tracker depth (interviews, doctor, repair, ownership, retro, show)
  - [x] 7a — Core: Interviews module
  - [x] 7b — Core: Retro module (LLM-backed learning plan)
  - [x] 7c — Core: Prep module (LLM-backed pre-interview plan)
  - [x] 7d — Core: Doctor & Repair (toolhash utility, diagnostics, auto-repair)
  - [x] 7d1 — Toolhash sidecar wiring (integrate writeToolhash into existing modules)
  - [x] 7e — CLI: Show command with ownership footer
  - [x] 7f — CLI: Interview, retro, prepare, doctor, repair commands
  - [x] 7f1 — Interactive campaign picker
  - [x] 7g — Tests, evals & documentation
  - [x] 7h — CLI: Markdown-formatted show commands
  - [x] 7i — Core: Employment type in application meta
  - [x] 7j — CLI: Natural-language command interface
  - [x] 7k — CLI: Interviewer column + env vars in help
  - [x] 7l — Retro enhancements (markup strip, status field, true append, MCP logger coverage)
        [x] 7m — Remove email providers
        [x] 7n — CLI: General-purpose text filter for list command
- [x] **Phase 8** — MCP server
  - [x] 8a — Server scaffold, campaign resolver, error handler
  - [x] 8b — Read-only tools (13 registered; 5 CLI read commands missing — see gap analysis)
  - [x] 8c — Write + CRUD tools
  - [x] 8d — LLM-backed tools
  - [x] 8e — Resources + prompts
  - [x] 8f — bin/jho-mcp + package config
  - [x] 8f1 — MCP feature parity with CLI (tools, options, logging)
  - [x] 8f2 — Metadata cleanup on remove + JSDoc coverage
  - [x] 8g — Integration tests
  - [x] 8h — Docs + polish
  - [x] 8i — Upgrade to `@modelcontextprotocol/server` + `@modelcontextprotocol/client` v2
  - [x] 8l — ICS Outlook.com compatibility
  - [x] 8m — detect-local-agents integration in init wizard
  - [x] 8n — Interview status funnel consistency (stats showed 0 interviews)
  - [x] 8o — Humanize LLM prose (cover-letter + Q&A): deterministic `humanize()` post-processor + shared `prompts/humanize-voice.md` voice block
  - [x] 8p — Misc fixes: copy-paste-friendly `answer` output (plain qa.md storage) + init wizard step refactor
- [ ] **Phase 9** — Storage port & adapter
  - [x] 9a — Storage port, adapter, bootstrap & guards
  - [x] 9b — Storage module JSDoc & comment hygiene
  - [x] 9b1 — Disposable real-data smoke-run gate
  - [x] 9c — Migrate remaining `core/fs.ts` consumers onto the port
  - [x] 9d — Complete error-class coverage & contract tests
  - [x] 9e — In-memory `FileStore` for tests
  - [ ] 9f — Campaign-scoped store routing (abandoned)
  - [x] 9g — Move `init` workflow to `src/workflow/init/`
  - [x] 9h — Move `campaign` workflow to `src/workflow/campaign/`
  - [x] 9i — Move `applications` workflow to `src/workflow/applications/`
  - [x] 9j — Extract infrastructure utilities to `src/lib/`
  - [x] 9k — Validate pure core, remove deprecated barrels
- [x] **Phase 10** — Polish & public readiness
  - [x] 10a — Relocate toolhash sidecars into a `.sidecars/` folder (no folder pollution) + migration path
  - [x] 10b — Reach 100% test coverage across the suite
  - [x] 10c — Refine all documentation (README, AGENTS.md, PLAN.md, help text)
  - [x] 10d — Release pipeline & npm publication

---

## Phase 0 — Planning artifacts

**Scope**: `docs/PLAN.md` and this roadmap file. No code.

**Commit**: `docs: initial plan and roadmap`

---

## Phase 1 — Skeleton & toolchain

**Scope**: Empty but compilable project.

- `package.json` (name, scripts, deps stub, `bin`, `mcp` placeholder, `license`)
- `tsconfig.json` (strict, ESM, NodeNext)
- `eslint.config.js` + `.prettierrc`
- `vitest.config.ts`
- `.gitignore` (final, minimal)
- `.env.example`
- `glama.json` (placeholder `maintainers: ["todo"]`)
- `LICENSE` (MIT placeholder)
- `bin/jho` and `bin/jho-mcp` shebang stubs that print `--version`
- `README.md` and `AGENTS.md` skeletons
- `.github/workflows/ci.yml` — lint, typecheck, test, build

**Deliverable**: `npm install && npm run build && npm test` passes. `./bin/jho --version` prints `0.1.0`.

**Commit**: `chore: project skeleton with toolchain and CI`

---

## Phase 2 — Core infrastructure (no LLM, no network)

**Scope** (split into 2a/2b for incremental delivery — see below):

- `core/paths.ts` — resolves `$JHO_CONFIG_HOME` and `$JHO_DATA`, finds global `config.json`, resolves campaign root, `findSlugFromCwd` and `findCampaignFromCwd`
- `core/config.ts` — zod schemas (global + per-campaign), read/write both, redact secrets, `updateConfig(partial)` merge
- `core/config.schema.ts` — Zod schemas split out (single-responsibility: validation rules in their own module)
- `core/logger.ts` — pino factory, redaction paths, TTY vs JSON, child loggers
- `core/debug.ts` — `debug` wrapper, namespace `jho:*`
- `core/fs.ts` — `atomicWrite(path, content)`, `withBackup(path, fn)`
- `core/locks.ts` — `acquireLock(target, fn)` via `proper-lockfile` (5 retries, 50–500ms backoff, stale-lock detection). Lock granularity: app folder for per-app ops, profile for rebuild, campaign root for global ops. See PLAN §7 "Concurrency / file locks".
- `core/parser/slug.ts` — slug algorithm, `applied/.counters.json` management, jobId extraction, `SLUG_PATTERN`, `validateSlug(slug)`
- `core/parser/frontmatter.ts` — `readFrontmatter(path)`, `writeFrontmatter(path, fm, body)` preserving custom fields
- `core/parser/markers.ts` — parse/write `<!-- jho:* -->` markers, identify ownership regions
- Tests for each module (~80% coverage on these)

### Phase 2a — Foundation (delivered in PR #2)

Sub-phase covering the lowest-risk modules first. Smaller, easier to review, unblocks Phase 2c (CLI surface) without waiting on the more opinionated modules (frontmatter, markers, slug).

**Delivered**:

- `core/paths.ts` — `$JHO_CONFIG_HOME` and `$JHO_DATA`, config home + data root, campaign root, slug & campaign cwd inference
- `core/config.ts` + `core/config.schema.ts` — zod schemas, global + per-campaign config load/merge/update
- `core/logger.ts` — pino factory, redaction, TTY/JSON output, file output
- `core/debug.ts` — `jho:*` namespace helper
- `core/fs.ts` — `atomicWrite` (writeFile → rename), `pathExists`, `withBackup`
- `core/locks.ts` — proper-lockfile wrapper
- `core/package.ts` — package version / root resolution
- `src/cli/index.ts` — `jho --version`, `jho --help`, `jho config [show|path]`, `jho campaign config [show|path]`, `jho ownership`
- Tests: 63/63 passing, ~88% line coverage on `core/`

**Deliverable**: `jho config show` and `jho campaign config show` print the global and campaign configs respectively. `jho --help` works. Two-level config is loaded with disjoint global / campaign key sets.

**Commit**: `feat(core): paths, config, logger, locks, package, root command`

### Phase 2b — Schema-driven IO (delivered)

Picks up the more opinionated modules that build on 2a. Unblocks Phase 5 (JD extraction) and Phase 6 (cover letter / Q&A).

**Scope**:

- `core/parser/slug.ts` — slug algorithm, `applied/.counters.json` management, jobId extraction, `SLUG_PATTERN`, `validateSlug(slug)`
- `core/parser/frontmatter.ts` — `readFrontmatter(path)`, `writeFrontmatter(path, fm, body)` preserving custom fields
- `core/parser/markers.ts` — parse/write `<!-- jho:* -->` markers, identify ownership regions
- `jho config show` — prints redacted merged config for the inferred campaign
- `jho ownership` — prints the per-file ownership table

**Deliverable**: Phase 5+ can build on top of these. `jho track` writes frontmatter and uses markers for the JD region. `jho cover-letter` writes a `<!-- jho:cover-letter -->`-marked file.

**Commit**: `feat(core): slug, frontmatter, markers, config show, ownership`

---

## Phase 3 — LLM client & profile building

Split into sub-phases for incremental delivery.

#### 3a — LLM client (delivered)

`core/llm.ts` — OpenAI-compatible client (`chatComplete`, `defaultLlmConfig`, `parseJsonResult`). 22 tests.

**Commit**: `feat(llm): OpenAI-compatible chat client`

#### 3b — CV parser + GitHub client (delivered)

`core/cv.ts` — PDF (pdf-parse), DOCX (mammoth), MD/TXT readers. `core/github.ts` — REST API client for user + repos. Types in `types.ts` (`CvFormat`, `CvContent`, `GithubUser`, `GithubRepo`). 23 tests.

**Commit**: `feat(profile): CV parser and GitHub API client`

#### 3c — Target roles

`core/target-roles.ts` — parse/validate/update the `## Target roles` section in `profile.md`. H3-per-role format with slug, title, priority, level, domain, stack, work style, comp floor, notes. Tests.

**Commit**: `feat(profile): target roles parser and validator`

#### 3d — Profile builder

`core/profile.ts` — orchestrates CV + GitHub → LLM → `profile.md` (including the `## Target roles` section). `prompts/profile-build.md` — must include a "generate 2-4 target roles" section with priority, level, domain, stack, comp floor, notes. Tests with nock + msw.

**Deliverable**: `buildProfile({ cvPath, githubUser })` returns generated `profile.md` content (including `## Target roles`). CLI not yet wired.

**Commit**: `feat(profile): LLM-backed profile builder with prompt template`

#### 3e — Knowledge base caching & evals

`knowledge-base/local/{cv,github}/` for raw text caching. `evals/profile-build/{target-roles-cases.ts, expected-target-roles/}` — golden fixtures for the target-roles output. Evals use vitest for structural checks. `--judge` (LLM-as-judge, planned for later phases) will use [`openevals`](https://github.com/langchain-ai/openevals).

**Commit**: `feat(profile): knowledge base caching and eval fixtures`

---

## Phase 4 — CLI scaffolding & `init` wizard

Split into sub-phases for incremental delivery.

#### 4a — CLI framework & command module structure

- Install `commander`, `@clack/prompts`, `ora` as production dependencies
- Create `src/cli/commands/` directory with one file per command
- `src/cli/spinner.ts` — ora wrapper (TTY-only, auto-disabled on non-TTY, replaced by single info line)
- `src/cli/options.ts` — shared global option parser (`--campaign`, `--verbose`, `--quiet`, `--yes`, `--no-color`, `--log-file`)
- Refactor `src/cli/index.ts` from hand-rolled argv parser to commander setup
- Register all commands (real + stubs) with hand-written `--help` for each
- Stub commands: `track`, `list`, `show`, `cover-letter`, `answer`, `interview`, `retro`, `prepare`, `doctor`, `repair`, `stats`, `mcp` — each errors with `"not implemented yet (planned: phase X)"`
- Real commands wired: `config`, `campaign config`, `ownership`, `profile show`
- Remove `ParsedArgs` from `core/types.ts` (commander replaces it)

**Deliverable**: `jho --help` shows all commands with full docs. `jho config show`, `jho campaign config show`, `jho ownership`, `jho profile show` work. All other commands show "not implemented yet" with the correct phase number. Commander handles arg parsing, help generation, and `--version`.

**Commit**: `feat(cli): commander setup with command modules, global options, spinner`

#### 4b — Real commands (rename-campaign, campaign inference)

- `src/cli/commands/rename-campaign.ts` — validates `<new>` (no empty, no `/`, no `\`, no `..`, no `.`, no leading `-`, no whitespace); refuses if cwd is inside the campaign being renamed; takes `proper-lockfile` lock on campaign root; atomic `fs.rename`; logs move with correlation id; `jho rename-campaign <new> [--from <old>]` with cwd-infer old when `--from` is omitted
- Wire `--campaign` flag on all commands that need it (config, ownership, profile, rename-campaign, stubs)
- `src/cli/commands/profile.ts` — add `rebuild` subcommand (calls `buildProfile` from Phase 3)

**Deliverable**: `jho rename-campaign new-name` works. `jho --campaign freelance config show` works. All commands respect `--campaign`.

**Commit**: `feat(cli): rename-campaign with validation and lock, --campaign flag on all commands`

#### 4c — Init wizard

- `src/cli/commands/init.ts` — full `jho init [<name>]` wizard using `@clack/prompts`:
  1. Prompt for campaign name (default: `default`); skip if arg provided
  2. Prompt for LinkedIn URL (optional; pre-filled from existing config); `--linkedin <url>` skips prompt; `JHO_LINKEDIN_URL` env var pre-fills
  3. Prompt for CV path (optional; empty = skip profile build)
  4. Prompt for GitHub username (+ optional token, masked); optional
  5. Prompt for LLM baseUrl, apiKey, model (pre-filled from env vars or existing global config); optional
  6. Prompt for calendar provider: ICS / Outlook / **None** (skip; user can enable later via re-init or config edit)
  7. Create campaign directory structure (`applied/`, `knowledge-base/local/cv/`, `knowledge-base/local/github/`)
  8. **Profile build decision**: if `--profile <path>` → copy file; elif CV + LLM → `buildProfile()` with spinner; else → create skeleton `profile.md` with full structure and placeholder text, warn user
  9. If profile built: parse `## Target roles` via `parseTargetRoles()`
  10. **Review loop** (if roles exist and not `--yes`): show roles in a table, user can accept all / edit one / add / delete
  11. Write `profile.md` to campaign root
  12. Write global `config.json` (always merge via `updateGlobalConfig`)
  13. Write per-campaign `config.json`
  14. Print success summary with next steps
- Individual `@clack/prompts` calls (`text`, `select`, `password`, `confirm`) for each step; pre-fill all fields from existing config on re-init
- `--yes` flag: skip all prompts, use flags + env vars + defaults; no flags required — missing CV/LLM → skeleton profile
- Re-init: if campaign exists, warn and confirm (skip in `--yes` mode); backup existing `profile.md` to `backups/profile.YYYY-MM-DD_HH-mm-ss.md.bak`; always write global config (shallow merge preserves untouched fields)
- **Calendar skip**: "None" sets `defaultProvider: 'none'` in config; not permanent — user can re-init or edit config to enable later; calendar commands check provider and show helpful message if `'none'`
- **Profile graceful degradation**: if CV or LLM missing, create skeleton `profile.md` with `<!-- jho:target-roles -->` marker; user can edit manually or re-run `jho init --cv ./cv.pdf` with LLM configured
- **`--profile <path>`**: copies existing `profile.md` into campaign, skips build; useful for migration
- Tests: mock `@clack/prompts`, mock `buildProfile`, test happy path / `--yes` / re-init / skeleton / `--profile` / error cases

**Deliverable**: `jho init` works end-to-end on a fresh machine. User has a profile with a reviewed list of target roles (or a skeleton to fill in). Both config files are written. Calendar can be skipped.

**Commit**: `feat(cli): init wizard with profile build, target-roles review, config write`

#### 4d — Tests & polish

- `src/cli/tests/` — command tests for config, ownership, init (mocked prompts), rename-campaign, spinner, options
- Snapshot tests for `--help` output of every command (prevents help drift)
- Update `AGENTS.md` and `docs/ROADMAP.md` Phase 4 status to checked

**Deliverable**: All tests pass. Help output is snapshot-tested. Phase 4 complete.

**Commit**: `test(cli): command tests, help snapshots, init wizard tests`

---

## Phase 5 — JD extraction & `track`

Split into sub-phases for incremental delivery.

#### 5a — Data schemas & applications core

- `src/core/meta-schema.ts` — Zod schema for `meta.md` frontmatter: `slug`, `status` enum (`applied | interview | offer | rejected | withdrawn | abandoned | ghosted | accepted`), `appliedOn`, `title`, `company`, `location`, `site`, `link`, `salary`, `tags[]`, `targetRole`
- `src/core/applications.ts` — `createApplication(opts)` (builds slug, creates folder + `meta.md` + `jd.md` with markers, updates index), `updateApplication(slug, patch)` (reads + merges + writes frontmatter), `readApplication(appliedDir, slug)`, `listApplications(appliedDir, filters?)`
- `src/core/index-builder.ts` — build/update `applied/.index.json` from folder listing; schema: `{slug, status, title, company, site, targetRole, appliedOn, tags[]}[]`
- `src/core/types.ts` — add `MetaFrontmatter`, `ApplicationStatus`, `ApplicationEntry`, `CreateApplicationInput`, `UpdateApplicationInput`
- Tests: create app happy path, collision suffix, update status, update multiple fields, index builder round-trip, list with filters

**Deliverable**: `createApplication` creates a folder with `meta.md` + `jd.md`. `updateApplication` patches frontmatter. `.index.json` stays in sync.

**Commit**: `feat(applications): meta schema, application CRUD, index builder`

#### 5b — JD fetch & extraction (single LLM call)

- `src/core/jobs.ts` — `fetchWithFallback(url, log?)` (fetch with user-agent, 15s timeout, redirect follow), `extractJdFromUrl(url, llmConfig, log?)`, `extractJdFromText(text, llmConfig, log?)`
- `prompts/jd-extract.md` — Tier 1 prompt (temperature 0.1, `response_format: json_object`, 2 retries, 20k char cap); extracts title, company, location, salary, tags, description, requirements in a single call
- `src/core/types.ts` — add `ExtractedJd`, `FetchResult`
- `package.json` — add `clipboardy` production dependency (for `--paste`)
- Tests: fetch mock success/failure, extract from URL/text mock, paste fallback, stdin read, validation retry

**Deliverable**: `jho track --paste` reads clipboard, `jho track --stdin` reads pipe, both extract structured JD via LLM.

**Commit**: `feat(jobs): URL fetch, single-call JD extraction, paste/stdin support`

#### 5c — Target role suggestion

- `src/core/jobs.ts` — add `suggestTargetRole(jd, targetRoles, llmConfig, log?)`
- `prompts/suggest-role.md` — Tier 1 prompt; input: JD + target roles list; output: `{roleSlug, confidence, reasoning}` zod-validated
- `src/core/types.ts` — add `RoleSuggestion`
- Tests: matching role, no match, no roles, skip when `--target-role` flag provided

**Deliverable**: `jho track` suggests a target role from the profile. Skipped when `--target-role` flag is given.

**Commit**: `feat(jobs): LLM-backed target role suggestion from profile`

#### 5d — `jho track` CLI (create + update)

- `src/cli/commands/track.ts` — replace stub with full implementation
- `src/cli/commands/track/prompts.ts` — interactive: confirm tracking, prompt job ID, confirm update
- Create flow: fetch → extract → suggest role → show summary → confirm → create app
- Update flow: `jho track <slug> [--status X] [--salary X] [--tags X] [--note X] [--target-role X]` → read existing → merge patch → write
- `--paste` flow: read clipboard → extract from text → same as create
- `--stdin` flow: read pipe → extract from text → same as create
- `--yes` mode: skip all prompts, use flags + defaults
- No-arg: cwd-infer slug for update, error with hint if not in app folder
- Tests: create from URL, create from paste, create with --yes, update status, update multiple fields, no-arg cwd inference, error on missing slug, jobId prompt

**Deliverable**: `jho track <url>` creates app with JD + suggested role. `jho track <slug> --status interview` updates existing app.

**Commit**: `feat(cli): wire jho track with full pipeline and interactive prompts`

#### 5d1 — CLI logging integration

- Wire pino logger to CLI entry point (`src/cli/index.ts`): initialize root logger, set `JHO_LOG_FILE`
- Pass logger to core functions: `runTrack({ log })`, `runInit({ log })`, `buildProfile({ log })`
- Add `log.error()` in CLI catch blocks before `process.stderr.write()` for: `TrackError`, `InitError`, `ProfileReadError`, `RenameError`
- Replace `console.warn` in `src/core/config.ts` (lines 96, 132) with pino logger
- Add `log.debug()` to silent catches: profile read failure (track.ts:130), campaign config load (wizard.ts:74)
- Log cancellation events at `debug` level: `TrackCancelled`, `InitCancelled`

**Deliverable**: All errors appear in `<configHome>/jho.log`. CLI commands pass logger to core.

**Commit**: `feat(cli): wire pino logger to CLI commands for error logging`

#### 5d2 — `jho track <slug> --refresh` (re-fetch JD)

- `src/core/track/track.ts` — add `refresh?: boolean` to `TrackOptions`; add `runTrackRefresh` function; wire in `runTrack` dispatch
- `runTrackRefresh`: read existing app's `link` from `meta.md` frontmatter; call `extractJdFromUrl` (or `extractJdFromText` if `--paste`/`--stdin` is provided); update `jd.md` `fetched-jd` region via `replaceRegion`; write back via `atomicWrite`
- `src/cli/commands/track.ts` — add `--refresh` option; pass `refresh` to `runTrack`; update `hasTrackUpdateFlags` to include `refresh`
- Edge cases: no link in meta.md → `TrackError`; fetch failure → error includes paste hint; user notes below `<!-- jho:start:fetched-jd -->` preserved
- Tests: re-fetch from URL, with `--paste`, with `--stdin`, no link stored, fetch failure, CLI option + help snapshot

**Deliverable**: `jho track <slug> --refresh` re-fetches JD from stored URL. `--paste`/`--stdin` override source.

**Commit**: `feat(track): --refresh flag to re-fetch JD for existing applications`

#### 5e — `jho list` implementation

- `src/cli/commands/list.ts` — replace stub with real implementation
- Reads `.index.json`; default: pretty table via `cli-table3` (Slug, Title, Company, Status, Role, Date)
- `--json`: machine-readable; `--status`, `--role`, `--tags` filters (AND-combined)
- Tests: list all, filter by status/role/tag, JSON output, empty result

**Deliverable**: `jho list --role senior-backend-engineer` filters applications.

**Commit**: `feat(cli): implement jho list with filters and JSON output`

#### 5f — `core/stats.ts` & `jho stats`

- `src/core/stats.ts` — `computeStats(appliedDir, options?)`: reads `.index.json` + `meta.md` bodies for `accepted` heuristic
- `src/cli/commands/stats.ts` — replace stub; pretty table: by status, by role, by site, funnel, this-month delta
- `src/core/types.ts` — add `CampaignStats`, `StatsOptions`
- `accepted` count: `offer` apps with `meta.md` body matching `/accepted|joining/i`
- `--role`, `--since` (ISO or `7d/30d/90d`), `--json` flags
- Tests: counts, funnel, accepted heuristic, this-month delta, filters, empty campaign, JSON

**Deliverable**: `jho stats` prints campaign snapshot. `jho stats --role X --since 30d` filters.

**Commit**: `feat(stats): campaign snapshot with counts, funnel, and this-month delta`

#### 5g — Tests, docs & polish

- CLI tests: `track.test.ts`, `list.test.ts`, `stats.test.ts`
- Core tests: `applications.test.ts`, `jobs.test.ts`, `stats.test.ts`, `index-builder.test.ts`, `meta-schema.test.ts`
- Snapshot tests for `--help` output of track, list, stats
- Update `docs/ROADMAP.md` Phase 5 status to checked
- Update `AGENTS.md` — new modules, updated commands, updated MCP tools list

**Deliverable**: All tests pass (~75 new). Phase 5 complete.

**Commit**: `test: Phase 5 tests, help snapshots, docs update`

---

## Phase 6 — Cover letter & Q&A generation

Split into sub-phases for incremental delivery.

#### 6a — Cover letter core

- `src/core/types.ts` — add `CoverLetterInput`, `CoverLetterResult` interfaces
- `prompts/cover-letter.md` — Tier 2 prompt (temperature 0.6, refusal detection, 200–600 words)
- `src/core/cover-letter.ts` — `generateCoverLetter(opts)` orchestrator: reads app + profile + JD, calls LLM, writes `cover-letter.md` with marker-aware `replaceRegion`
- Tests: happy path, target role matching, missing application, LLM failure, user notes preservation

**Commit**: `feat(cover-letter): core orchestrator with LLM generation and marker-aware write`

#### 6b — Q&A core

- `src/core/types.ts` — add `QaInput`, `QaResult` interfaces
- `prompts/application-qa.md` — Tier 2 prompt (temperature 0.6, refusal detection, 50–400 words)
- `src/core/application-qa.ts` — `answerQuestion(opts)` orchestrator: reads app + profile + JD, supports multimodal (images), appends to `qa.md` (append-only H2 sections)
- Tests: happy path, image question, append to existing, missing application, LLM failure

**Commit**: `feat(qa): core orchestrator with LLM generation and append-only qa.md writer`

#### 6c — CLI commands

- `src/cli/commands/cover-letter.ts` — replace stub: slug, default stdout + save, `--no-save`
- `src/cli/commands/answer.ts` — replace stub: slug + question, default stdout + append, `--no-save`, `--stdin`, `--image`
- CLI tests, help snapshots updated

**Commit**: `feat(cli): wire jho cover-letter and jho answer commands`

#### 6d — Tests & polish

- Core tests: `cover-letter.test.ts`, `application-qa.test.ts`
- CLI tests: stub tests updated, option tests updated
- Help snapshots updated
- `docs/ROADMAP.md` Phase 6 status checked
- `AGENTS.md` updated

**Commit**: `test: Phase 6 tests, docs update`

**Deliverable**: `jho cover-letter` generates tailored cover letters. `jho answer` tailors answers to application questions. Both print to stdout and save to the application folder by default.

**Commit**: `feat(generation): cover letter and application Q&A`

#### 6e — Steer: custom LLM instructions per command

- `src/core/types.ts` — add `steer?: string` to `CoverLetterOptions`, `AnswerOptions`
- `src/core/parser/markers.ts` — add `extractSteer()` and `replaceSteer()` helpers for `<!-- jho:steer: -->` markers
- `src/core/track/track.ts` — add `steer?: string` to `TrackOptions`, `ConfirmAndCreateOptions`; write steer to `jd.md` marker
- `src/core/applications/cover-letter.ts` — read steer from `cover-letter.md`, combine with CLI steer, append `## Additional instructions` to user message, write back
- `src/core/applications/application-qa.ts` — use steer in user message, write `- Steer:` line to `qa.md` entry
- `src/cli/commands/track.ts` — add `--steer <text>` option
- `src/cli/commands/cover-letter.ts` — add `--steer <text>` option
- `src/cli/commands/answer.ts` — add `--steer <text>` option
- `prompts/cover-letter.md` — add rule: follow additional instructions when present
- `prompts/application-qa.md` — add rule: follow additional instructions when present
- Tests: steer marker extraction/replacement, steer in user message, steer in qa.md entry, CLI option parsing

**Commit**: `feat(steer): custom LLM instructions per command`

**Deliverable**: `jho track --steer` stores JD instructions in `jd.md`. `jho cover-letter --steer` customizes cover letter generation. `jho answer --steer` customizes per-question answers.

---

## Phase 7 — Tracker depth

Split into sub-phases for incremental delivery.

#### 7a — Core: Interviews module (no LLM)

- `src/core/interviews/` — types, interviews.ts, index.ts
- `addInterview(appliedDir, slug, opts)` — appends new H2 section to `interviews.md` with timestamp, type, interviewers, location, status, topics, notes
- `listInterviews(appliedDir, slug)` — parses H2 sections into structured `InterviewEntry[]`
- `markInterviewStatus(appliedDir, slug, index, status)` — regex-replaces `Status:` line in section `n` only
- `appendInterviewNotes(appliedDir, slug, index, notes)` — appends each note as its own `- ` bullet under the `Notes` heading in section `n`
- Error classes: `InterviewError`, `InterviewNotFoundError`
- Tests: append, list, mark status, append notes, invalid index, missing file

**Deliverable**: `jho interview add/list/mark/notes` backend. `interviews.md` append-only writer with section-aware status updates.

**Commit**: `feat(interviews): H2-based append-only interviews module`

#### 7b — Core: Retro module (LLM-backed, Tier 2)

- `src/core/retro/` — types, retro.ts, aggregate.ts, index.ts
- `startRetro(opts)` — reads app + profile + JD, calls LLM with weak topics → generates learning plan → appends new H2 to `retro.md` (follows same `read→LLM→write` pattern as `cover-letter.ts`)
- `appendRetro(opts)` — adds more weak topics and regenerates learning plan for an existing retro section
- `showRetro(campaign, slug)` — reads `retro.md` (no LLM)
- `aggregateRetros(appliedDir, options?)` — scans all `applied/*/retro.md`, extracts weak topics from H2 sections, counts frequency, returns ranked `AggregateResult[]` (pure text analysis, no LLM)
  - `--role <slug>` filters aggregate to a single target role
  - `--include-abandoned` includes abandoned apps in aggregation
- `prompts/learning-plan.md` — Tier 2 prompt (temperature 0.6, refusal detection, 200–600 word plan per topic); same frontmatter format as `cover-letter.md`
- Tests: retro generation, append, show, aggregate with filters, LLM failure, missing app

**Deliverable**: `retro.md` appendable. Learning plan generation from weak topics. Cross-app weak topic aggregation.

**Commit**: `feat(retro): LLM-backed post-mortem with learning plans and cross-app aggregation`

#### 7c — Core: Prep module (LLM-backed, Tier 2, toolhash)

- `src/core/prepare/` — types, prepare.ts, index.ts
- `generatePrep(opts)` — reads app + profile + JD + target role + days, calls LLM → returns zod-validated structured `PrepPlan` (topics with depth/why/resources/timeline, behavioural questions, strengths, concerns, materials)
- Ad-hoc mode: `generatePrepFromUrl(url, ...)` and `generatePrepFromText(text, ...)` — extract JD, generate plan, return to stdout (no file I/O)
- `writePrep(campaign, slug, plan)` — writes `prepare.md` with `<!-- jho:prepare -->` section marker via `atomicWrite`; `.toolhash` sidecar for conflict detection (same mechanism as `cover-letter.md`)
- `readPrep(campaign, slug)` — reads existing prepare.md
- `appendTopic(campaign, slug, topic)` — appends user-added H3 under a preserved "User-added topics" section
- Cross-seeds weak topics from `retro.md` of the same app + `aggregateRetros()` output for the same target role (read-only seed; v1 does not write back)
- `prompts/prepare.md` — Tier 2 prompt (temperature 0.6); cross-references retro weak topics; validates depth distribution (≥1 of each), materials are real URLs, timeline sums to ±20% of `days`
- Tests: generate, ad-hoc mode (URL/text), write/read round-trip, append topic, toolhash conflict, cross-referencing retro, LLM failure

**Deliverable**: `jho prepare` generates structured pre-interview plans. `prepare.md` with toolhash conflict detection. Ad-hoc mode for untracked jobs.

**Commit**: `feat(prepare): LLM-backed pre-interview prepare plans with toolhash`

#### 7d — Core: Doctor & Repair (no LLM, pure file I/O)

- `src/core/doctor/` — types, doctor.ts, index.ts
- `diagnoseCampaign(campaignRoot)` checks: campaign root exists, `config.json` valid, `profile.md` present, `applied/` directory, `.index.json` consistency
- `diagnoseApp(appliedDir, slug)` checks: folder exists, `meta.md` has valid marker + frontmatter, `jd.md` has `fetched-jd` region, toolhash mismatches per file
- Returns typed `DiagnoseIssue[]` with severity (`error|warn|info`), category, message, remediation hint
- `src/core/repair/` — types, repair.ts, index.ts
- `repairApp(appliedDir, slug, log?)` — rebuilds frontmatter from sibling files, regenerates toolhash, re-adds index entry
- `repairAll(appliedDir, log?)` — rebuilds `.index.json`, `.counters.json`, walks all app folders running `repairApp` on each
- Uses `core/fs.ts`, `core/parser/frontmatter.ts`, `core/parser/markers.ts`, `core/parser/slug.ts`, `core/index-builder.ts`
- Tests: doctor finds known issues (missing file, bad marker, toolhash mismatch), repair fixes them, no-op on clean state, all flag

**Deliverable**: `jho doctor` diagnoses issues. `jho repair` fixes them. Campaign can be recovered from common corruptions.

**Commit**: `feat(doctor,repair): campaign diagnostics and auto-repair`

#### 7d1 — Toolhash sidecar wiring (mechanical follow-up)

Wires `writeToolhash()` calls into every existing module that writes tool-managed files, so `.toolhash` sidecars are created/updated alongside each write. Without this sub-phase, the toolhash integrity checks in `diagnoseApp()` detect mismatches but no tool-owned file ever has a sidecar.

**Scope**:

- `src/core/applications/applications.ts` — add `writeToolhash(metaPath, hash)` after `writeFrontmatter(metaPath, ...)` in `createApplication` and `updateApplication`
- `src/core/track/track.ts` — add `writeToolhash(jdPath, hash)` after `replaceRegion` / `atomicWrite` in `runTrackCreate` and `runTrackRefresh`
- `src/core/applications/cover-letter.ts` — add `writeToolhash(clPath, hash)` after `atomicWrite` in `generateCoverLetter`
- `src/core/prepare/prepare.ts` — add `writeToolhash(preparePath, hash)` after `atomicWrite` in `writePrep`
- `src/core/interviews/interviews.ts` — add `writeToolhash(interviewsPath, hash)` after `atomicWrite` in `addInterview`, `markInterviewStatus`, and `appendInterviewNotes` (interviews.md has in-place status updates, unlike purely append-only files)
- `src/core/retro/retro.ts` — add `writeToolhash(retroPath, hash)` after `atomicWrite` in `startRetro` and `appendRetro`

**Not needed** — qa.md (append-only, never overwrites) and user-owned files (notes.md).

**Tests**: one integration test per module ensuring the sidecar is created with the correct hash after a write operation.

**Deliverable**: Every tool-managed write creates or updates its `.toolhash` sidecar. `jho doctor`/`jho repair` can meaningfully detect user edits.

**Commit**: `feat(toolhash): wire sidecar writes into all tool-writing modules`

#### 7e — CLI: Show command with ownership footer

- `src/cli/commands/show.ts` — replace stub with full implementation
- Summary view: title, company, status, location, site, salary, tags, target role
- Safe slug inference (cwd or explicit); error with hint when missing
- File-ownership footer: renders a compact per-entry ownership table listing every file in the application folder with its `jho:` marker rules
- Tests: show summary, show with filename flags, slug inference, missing slug error, help snapshot

**Deliverable**: `jho show` displays applications with ownership footer.

**Commit**: `feat(cli): jho show with summary view and file-ownership footer`

#### 7f — CLI: Interview, retro, prepare, doctor, repair commands

- `src/cli/commands/interview.ts` — wire subcommands to core interviews module:
  - `jho interview add --when <datetime> --type <type> --duration <min> [--interviewer] [--location]`
  - `jho interview list`
  - `jho interview mark <n> --status <status>`
  - `jho interview notes <n> --append <text>`
  - All subcommands support slug inference from cwd
- `src/cli/commands/retro.ts` — wire to core retro module:
  - `jho retro [<slug>]` — interactive (prompt for weak topics, generate plan, write to retro.md)
  - `jho retro show [<slug>]` — display existing retro
  - `jho retro append [<slug>] --weak-topics <topics>` — add weak topics to existing retro
  - `jho retro aggregate [--role <slug>] [--include-abandoned]` — cross-app aggregation
- `src/cli/commands/prepare.ts` — wire to core prepare module:
  - `jho prepare [<slug>]` — generate/show prepare plan
  - `jho prepare <slug>` — regenerate from current JD + profile
  - `jho prepare <slug> --add "<topic>"` — append a manual topic
  - `jho prepare <url>` — ad-hoc from URL
  - `jho prepare --text "..."` — ad-hoc from pasted text
  - `--days <n>` (default 7), `--json`
- `src/cli/commands/doctor.ts` — wire to core doctor module:
  - `jho doctor [<slug>]` — diagnose single app or campaign
  - `jho doctor --all` — run all checks
- `src/cli/commands/repair.ts` — wire to core repair module:
  - `jho repair [<slug>]` — repair single app or campaign
  - `jho repair --all` — attempt all repairs
- Each command: error handling via custom error classes, help text with examples, `--campaign` flag, slug inference
- CLI tests, help snapshots updated

**Deliverable**: All Phase 7 commands wired end-to-end. Campaign is fully usable from CLI only.

**Commit**: `feat(cli): wire interview, retro, prepare, doctor, repair commands`

#### 7f1 — Interactive campaign picker

- `src/core/paths.ts` — new async helpers:
  - `pickCampaign(dataRoot, opts?)` — list campaigns via `listCampaigns`, prompt user with `@clack/prompts select` if 2+, auto-select if 1, error if 0
  - `resolveCampaignNameOrPick(explicitName, opts?)` — async fallback chain: explicit → cwd-inferred → `pickCampaign()`
  - Respects `--yes` flag: skips prompt, falls back to `'default'`
- Updated commands (9 files, 15 actions) — switch from `resolveCampaignName` to `await resolveCampaignNameOrPick`:
  - `track`, `show`, `cover-letter` (generate, show), `answer` (generate, show)
  - `interview` (add, list, mark, notes), `retro` (generate, show, append, aggregate)
  - `prepare` (generate, show), `doctor`, `repair`
- Unchanged: `list`, `stats` (keep "show all" default), `init`, `profile`, `campaign`, `config`
- Tests: `pickCampaign` unit tests (0/1/many campaigns, cancel, `--yes`), CLI tests mock `@clack/prompts select`

**Deliverable**: Users with multiple campaigns are prompted to pick one instead of silently defaulting.

**Commit**: `feat(cli): interactive campaign picker when multiple campaigns exist`

#### 7g — Tests, evals & documentation

- Core tests: `src/core/tests/interviews.test.ts`, `retro.test.ts`, `prepare.test.ts`, `doctor.test.ts`, `repair.test.ts`
- CLI tests: `show.test.ts`, `interview.test.ts`, `retro.test.ts`, `prepare.test.ts`, `doctor.test.ts`, `repair.test.ts` — captured output, flag parsing, error messages, help snapshots
- Eval fixtures:
  - `evals/learning-plan/{cases.ts, expected/, rubric.md}` — qualitative eval for learning plan generation: depth distribution, materials are real URLs, strengths/concerns reference profile
  - `evals/prepare/{cases.ts, expected/<jd-slug>/expected.json, rubric.md}` — checks depth distribution (≥1 of each level), materials are real URLs, timeline sums to ±20% of `days`, strengths/concerns correctly reference profile
- Update `docs/ROADMAP.md` Phase 7 status to checked
- Update `AGENTS.md` — new modules, updated CLI commands, updated MCP tools list, updated prompt table
- Help snapshots regenerated

**Deliverable**: All tests pass. Phase 7g complete.

**Commit**: `test: Phase 7 tests, evals, docs update`

#### 7h — CLI: Markdown-formatted show commands

Renders markdown content in all `show` commands with styled terminal output using `marked` + `marked-terminal`.

- `src/cli/markdown.ts` — shared markdown renderer: `renderMarkdown(content: string): string`
  - Configures `marked` with `TerminalRenderer` (headings: bold cyan, bullets: green, code spans: yellow, links: blue)
  - Respects `NO_COLOR` env var via existing `initColors()` integration
  - `tab: 4` for consistent indentation
  - `showSectionPrefix: false` to avoid duplicate heading markers
- `package.json` — add `marked` + `marked-terminal` production dependencies
- Updated show commands (6 files):
  - `src/cli/commands/profile.ts` — `userOutput(renderMarkdown(content))`
  - `src/cli/commands/cover-letter.ts` — render after marker stripping
  - `src/cli/commands/answer.ts` — render after marker stripping
  - `src/cli/commands/retro.ts` — render retro content
  - `src/cli/commands/prepare.ts` — render after marker stripping
  - `src/cli/commands/show.ts` — render JD content when `--jd` flag used
- `--json` output keeps raw markdown (machine consumption)
- Ownership table in `jho show` stays as `cli-table3` (already well-formatted)
- Tests: `src/cli/tests/markdown.test.ts` — heading rendering, list rendering, code block rendering, NO_COLOR respect
- Update existing command tests to match rendered output format
- Update help snapshots

**Deliverable**: All `show` commands render markdown with styled headings, lists, code blocks, and links.

**Commit**: `feat(cli): render markdown content in show commands with marked-terminal`

---

#### 7i — Core: Employment type in application meta

Add `employmentType` field (permanent, temp, contract, casual, part-time) to application metadata.

- `src/core/applications/meta-schema.ts` — add `employmentType` field with enum: `permanent | temp | contract | casual | part-time | ''`
- `src/core/applications/types.ts` — add `EmploymentType` type and update `ApplicationFrontmatter`, `ApplicationEntry`, `CreateApplicationInput`, `UpdateApplicationInput`
- `src/core/applications/applications.ts` — wire in `createApplication`, `buildUpdates`, `entryFromFrontmatter`, `listApplications` filter
- `src/core/applications/index-builder.ts` — wire into `entryFromFolder`
- `src/core/track/track.ts` — pass `jd.employmentType` from `ExtractedJd` into create flow via normalization helper
- `src/core/applications/normalize.ts` — new normalization helper mapping LLM freeform text to constrained enum
- `src/cli/commands/show.ts` — add to summary view labels
- `src/cli/commands/list.ts` — add `--employment-type <type>` filter option
- `src/cli/commands/stats.ts` — add `--employment-type <type>` filter option, display "by type" grouping
- `prompts/jd-extract.md` — update v6 to output constrained enum values directly
- Tests: meta-schema validation, create/update with type, list filter, stats by type, normalization helper

**Deliverable**: `employmentType` persisted in `meta.md` frontmatter, indexed in `.index.json`, filterable in `jho list --employment-type`, shown in `jho show`, available in `jho stats --employment-type`.

**Commit**: `feat(applications): add employment type to application metadata`

---

#### 7j — CLI: Natural-language command interface

Let users invoke any command in plain English. Detection, LLM parsing, and dispatch reuse all existing command logic — no business logic is duplicated.

- `prompts/nl-command.md` — v1 prompt enumerating all 22 commands + globals + few-shot examples for LLM→`ParsedCommand` mapping.
- `src/core/parser/prompt-parser.ts`:
  - `looksLikeNaturalLanguage(argv)` — heuristic: first arg has a space AND is not a known command AND doesn't start with `-`.
  - `extractPromptAndGlobals(argv)` — peel `--campaign/--verbose/--quiet/--yes/--no-color/--log-file` out as globals, return the remaining prompt tokens.
  - `parseNaturalLanguage(prompt, globals, log)` — LLM call (json mode, temp 0.1, 30s) → `ParsedCommand { command, subcommand?, args, options, confidence }`. Globals are merged over LLM output so explicit flags always win. Throws `PromptParseError` on invalid/unknown command or non-JSON.
  - `VALID_COMMANDS`, `COMMANDS_WITH_SUBCOMMANDS` — gate-keep the LLM's `command` field against the real CLI surface.
- `src/cli/nl-dispatch.ts`:
  - `dispatchNaturalLanguage(parsed, globals, program, log)` — builds a synthetic argv via `buildArgv` and re-parses it through the existing fully-configured Commander `program` (`program.parseAsync(argv, { from: 'user' })`). 100% reuse of command logic.
  - `buildArgv(parsed, globals)` — globals first, then command, subcommand, positional args, then kebab-cased options (booleans as flags, arrays expanded to repeated flags). Global option keys are skipped (already applied).
- `src/cli/index.ts`:
  - Set `program.exitOverride()` before the synthetic re-parse so parse errors surface as user-facing text.
  - On NL detection: parse, then confidence gate — ≥0.8 auto-run; 0.5–0.8 confirm via `@clack/prompts` (skip with `--yes`); <0.5 error with a rephrase hint.
  - On `PromptParseError`: friendly message pointing at LLM config / `jho help`.
- `src/core/tests/parser/prompt-parser.test.ts` — 20 unit tests (mocked chat/parse): heuristics, happy path, subcommands, globals, arrays, confidence, validation errors.
- `evals/nl-command/` — `cases.ts` (33 cases covering all 22 commands + synonyms + ambiguous), `nl-command.test.ts` (rubric-scored against LLM), `rubric.md`.
- `src/cli/tests/commands/prompt.test.ts` — 14 integration tests: heuristics, `extractPromptAndGlobals`, full `dispatchNaturalLanguage` re-parse through a Commander program (globals, options, repeated flags, subcommands).
- Docs: `README.md` "Natural language" section; `src/cli/commands/help.ts` after-text; this file (7j checked).

**Confidence thresholds**: ≥0.8 auto, 0.5–0.8 confirm, <0.5 error. Globals from explicit flags always override LLM-parsed globals.

**Deliverable**: `jho "list all applications for <campaign> campaign"`, `jho "create cover letter for <slug>"`, etc. all resolve to the identical command behaviour; `--yes` for non-interactive use.

**Commit**: `feat(cli): natural-language command interface`

---

#### 7k — CLI: Interviewer column + env vars in help

Two deliverables:

1. **Interviewer column** in `jho interview list` table — the `InterviewEntry` type already has `interviewers: string` but it was not displayed. Added `Interviewer` header and row cell between Duration and Status.

2. **Full env var documentation** in `jho --help` — expanded from 2 env vars to 15+, grouped into Data locations, LLM configuration, Logging, Init wizard pre-fills, and Advanced sections. Secrets (GITHUB_TOKEN, MS_GRAPH_CLIENT_SECRET) remain documented only in `docs/configuration.md`.

**Deliverable**: `jho interview list` shows interviewer names. `jho --help` documents all env vars.

**Commit**: `feat(cli): interviewer column in list table and env vars in help`

#### 7l — Retro enhancements (markup strip, status field, true append, MCP logger coverage)

Four small fixes/enhancements to the retro surface, plus a coverage gap close:

1. **`jho retro show` was leaking the `<!-- jho:retro — … -->` comment into terminal output.** The CLI used `renderMarkdown` (which passes raw markdown through). Switched to `stripAndRender` so the comment is stripped first, then the remaining markdown is rendered.
2. **Status field on the retro H2 was ungoverned.** Added `status?: string` plumbing through `StartRetroInput` and `AppendRetroOptions`. New `resolveStatus()` helper sources the default: linked interview's `Status` field, else the application's `meta.md` `status`, else `'unknown'`. `--status <value>` overrides. Renamed the H1 from `Post-mortem` to `Retro` and rewrote `RETRO_MARKER` to a neutral comment that no longer claims "never overwrites prior retros" (no longer accurate after the append change below).
3. **`jho retro append` was a full regeneration.** It delegated to `startRetro`, which called the LLM with the full JD + profile + KB + the _combined_ weak topics, regenerating the entire learning plan body from scratch. The new `appendRetro` is its own direct path: it reads the prior section, computes a combined weak-topics list (carried forward + new), calls `generateLearningPlan` with **only the new weak topics**, and appends a new H2 with the combined list in metadata but a focused LLM output. The spinner message was updated from `Regenerating learning plan...` to `Adding weak topics and regenerating section...`. `--no-carry-over` continues to suppress carry-forward.
4. **`mcp/logger.ts` branch coverage was 50%.** The ternary `config.redactPaths.length > 0 ? [...config.redactPaths] : [...DEFAULT_REDACT_PATHS]` only ever exercised one arm under the live config. Refactored `mcp/logger.ts` to export `createMcpLogger(config?)` so the test file (`src/mcp/tests/logger.test.ts`) can drive both branches with a static import. Coverage: 100% statements, 100% branches, 100% functions, 100% lines.

**Deliverable**: `jho retro show` shows clean output. `jho retro --status <value>` (and per-subcommand on `append`) sets a real status. `jho retro append` adds a new H2 with focused LLM output instead of regenerating the full plan. `mcp/logger.ts` at 100% branch coverage.

**Commit**: `feat(retro): strip marker in show, status field, true append, mcp logger coverage`

---

#### 7m — Remove old Phase 9 (Calendar providers) and email/calendar integration

The former Phase 9 (calendar providers) was never implemented and is being removed from the roadmap. All calendar/email provider references are stripped from the codebase:

- `CalendarProvider` type removed from `src/core/types.ts`
- `calendar` config section removed from `GlobalConfig` and Zod schema
- Calendar prompt removed from `jho init` wizard
- `src/core/init/calendar.ts` deleted
- Outlook redaction paths removed from Zod schema's secret list
- All test fixtures updated

**Deliverable**: Calendar providers completely removed; Phase 10 (Polish & public readiness) is now the final unchecked phase.

**Commit**: `chore: remove Phase 9 calendar providers and email/calendar integration`

---

#### 7n — CLI: General-purpose text filter for list command

Add `--filter <term>` flag to `jho list` for case-insensitive text matching across application fields (title, company, location, tags, slug, role, site).

**Scope**:

- `src/core/list/list.ts` — add `filter?: string` to `ListApplicationsOptions`
- `src/core/applications/applications.ts` — implement text matching in `listApplications()`
- `src/cli/commands/list.ts` — add `--filter` option, update help text
- `src/mcp/schemas.ts` — add `filter` field to `ListApplicationsInput`
- `src/mcp/tools/list-applications.ts` — pass `filter` to core
- Tests: core, applications, CLI

**Deliverable**: `jho list --campaign default --filter "Acme"` shows only Acme Corp applications. Filter combines with existing structured filters (AND logic).

**Commit**: `feat(list): add --filter flag for general-purpose text search`

---

## Phase 8 — MCP server

Split into sub-phases for incremental delivery.

#### 8a — Server scaffold, campaign resolver, error handler (delivered)

- `src/mcp/server.ts` — `McpServer` + `StdioServerTransport` from `@modelcontextprotocol/sdk`
- `src/mcp/logger.ts` — stderr-only pino logger
- `src/mcp/schemas.ts` — Zod input schemas for all planned tools
- `src/mcp/error-handler.ts` — maps 13 core error classes to MCP `isError` responses
- `bin/jho-mcp` — shebang entry, imports `startServer()`
- `src/cli/commands/mcp.ts` — `jho mcp` wired to `startServer()`
- Tests: server creation, version resolution, error handler, schemas

**Commit**: `feat(mcp): server scaffold, error handler, and input schemas`

#### 8b — Read-only tools (delivered)

Register 13 read-only tools (11 from original plan + 2 additional):

- `list_applications` — list/filter applications from `.index.json`
- `show_application` — read `meta.md` + `jd.md` for a single app
- `list_interviews` — parse `interviews.md` into structured entries
- `read_profile` — read `profile.md` content
- `get_stats` — compute campaign statistics
- `get_root` — resolve campaign root path
- `get_campaign` — campaign metadata
- `list_campaigns` — list all campaigns
- `ownership` — file ownership table
- `doctor` — run diagnostics
- `repair` — auto-repair issues
- `read_cover_letter` — read existing cover letter (added alongside `cover_letter` write tool)
- `aggregate_retros` — cross-app weak topic aggregation (added alongside `post_mortem`/`append_retro`)
- `extract_jd` — extract structured JD from URL/text (added as LLM-backed read tool)

Each tool: Zod input validation, calls `core/` function directly, returns JSON content.

**Gap analysis**: 5 CLI read commands have no MCP equivalent — see `.lavish/mcp-read-gap-analysis.html` for implementation plan:
`read_config` (`jho config show`), `read_logs` (`jho logs`), `read_retro` (`jho retro show`), `read_prep` (`jho prepare show`), `read_qa` (`jho answer show`). All reuse existing core utilities — no duplication.

**Commit**: `feat(mcp): register read-only tools`

#### 8c — Write + CRUD tools

Register 8 write tools:

- `track_application` — create/update application (calls `runTrack`)
- `add_interview` — append interview entry
- `mark_interview` — update interview status
- `update_profile` — write `profile.md`
- `update_config` — merge config patch
- `init` — initialize campaign
- `post_mortem` — generate retro learning plan
- `append_retro` — add weak topics to existing retro

All write tools follow the read-only tool registration pattern. `track_application` and `init` pass `yes: true` to skip interactive prompts. `post_mortem` and `append_retro` call LLM internally through `startRetro`/`appendRetro` (owned by Phase 8d's LLM-backed tool contract).

**Commit**: `feat(mcp): register write and CRUD tools`

#### 8d — LLM-backed tools

Register 5 tools that call LLM via `core/`:

- `cover_letter` — generate tailored cover letter
- `answer_question` — answer application question
- `extract_jd` — extract structured JD from URL/text
- `prepare` — generate pre-interview plan
- `aggregate_retros` — cross-app weak topic aggregation

**Commit**: `feat(mcp): register LLM-backed tools`

#### 8e — Resources + prompts

Register 6 resources and 3 prompts:

- Resources: `campaign://root`, `campaign://applied`, `campaign://profile`, `campaign://config`, `campaign://stats`, `global://config`
- Prompts: `cover-letter`, `interview-prep`, `retro`

**Commit**: `feat(mcp): register resources and prompts`

#### 8f — bin/jho-mcp + package config

- Finalize `bin/jho-mcp` shebang
- Update `package.json` `mcp` field with tool list
- Update `glama.json` `maintainers` to real GitHub user
- Verify `npm pack` includes correct files

**Commit**: `feat(mcp): finalize bin entry and package metadata`

#### 8f1 — MCP feature parity with CLI

Extends the MCP server with feature parity to the CLI, adds logging
foundation, and fills gaps in the tool surface.

**New MCP Tools**:

- `remove_application` — permanently delete an application folder
- `rename_application` — rename an application folder
- `remove_campaign` — permanently delete a campaign folder
- `rename_campaign` — rename a campaign folder
- `read_campaign_config` — read campaign-level configuration (redacted)
- `kb_add` — copy knowledge-base docs into the campaign
- `kb_update` — re-sync knowledge base from recorded sources

**New options on existing tools**:

- `track_application` — `refresh`: re-fetch JD from stored URL
- `cover_letter` — `noSave`: do not save to file (returns content only)
- `answer_question` — `noSave`: do not save to file (returns content only)
- `answer_question` — `imagePath`: path to image file for multimodal input
- `prepare` — `topics`: topic names to brush up on

**Logging foundation**:

- Tool execution errors are logged through `mcpLogger.error()`
- Tool completion events are logged (`tool.<name>.done`)
- Global `uncaughtException` and `unhandledRejection` handlers log through MCP logger
- `read_logs` tool now combines both CLI and MCP log files

**Commit**: `feat(mcp): feature parity tools, options, and logging`

#### 8f2 — Metadata cleanup on remove + JSDoc coverage

Ensures remove operations clean all associated metadata and adds JSDoc
documentation to every undocumented MCP function.

**Metadata cleanup**:

- `src/core/applications/counters.ts` — add `removeCounterEntry(appliedDir, key)` helper
- `src/core/applications/applications.ts` — wire counter cleanup into `deleteApplication`
- `src/mcp/tools/remove-application.ts` — update tool description to mention metadata cleanup

**Stale index pruning**:

- `src/core/applications/applications.ts` — `listApplications` now filters index entries against disk existence; rewrites index atomically when stale entries are found

**Sonic-boom crash fix**:

- `src/core/logger/logger.ts` — silent logger uses `pino.destination({ sync: true })` so `autoEnd` handler is never registered
- `src/mcp/logger.ts` — MCP logger destination uses `sync: true` for consistency

**JSDoc coverage**:

- `src/mcp/tools/*.ts` — add JSDoc to all 34 undocumented `register*` functions
- `src/mcp/server.ts` — add JSDoc to `safeLogFatal`, `createServer`, `startServer`
- `src/mcp/logger.ts` — add JSDoc to `ensureMcpLogDir`, `createMcpLogger`, `getMcpLogPath`

**Tests**:

- `src/core/tests/applications/counters.test.ts` — `removeCounterEntry` tests (happy path, no-op, preserves other entries, missing file, last entry)
- `src/core/tests/applications/applications.test.ts` — metadata cleanup tests (toolhash removal, counter cleanup, gitkeep preservation, stale index pruning)
- `src/core/tests/stats/stats.test.ts` — `writeIndex` helper creates folders matching entries to survive stale-index pruning

**Commit**: `feat(mcp): metadata cleanup on remove, JSDoc coverage`

#### 8g — Integration tests

- In-memory MCP client tests using `InMemoryTransport`
- Test each tool end-to-end with temp campaign data
- Test error handling paths
- Test resource reads and prompt generation

**Commit**: `test(mcp): introduce integration tests`

#### 8h — Docs + polish

- Update `README.md` — MCP Client Setup section with 6 client configs
- Update `AGENTS.md` — reconcile tool/resource lists, remove "(planned)"
- Update `glama.json` — maintainers to real GitHub user
- Add missing test coverage for branch coverage gaps

**Commit**: `docs(mcp): client examples, README, and AGENTS.md update`

#### 8i — Upgrade to `@modelcontextprotocol/server` + `@modelcontextprotocol/client` v2

Replace the monolithic `@modelcontextprotocol/sdk` (v1) with the split v2 packages
(`@modelcontextprotocol/server` + `@modelcontextprotocol/client`).
This enables `InMemoryTransport` for proper integration testing and adopts the 2026-07-28 protocol revision.

**Trigger**: landed when `@modelcontextprotocol/server` + `@modelcontextprotocol/client` ship stable (expected July 28 2026).

**Migration**:

- Run codemod: `npx @modelcontextprotocol/codemod@beta v1-to-v2 .` — handles import path rewrites (61 sites across ~40 files), `package.json` dependency swap, `.tool()` → `.registerTool()`, `.prompt()` → `.registerPrompt()`, `.resource()` → `.registerResource()`
- Fix remaining type errors from `tsc --noEmit` (manual: `StdioServerTransport` import path, `CallToolResult` type routing, server entry point adaptation)
- Upgrade `zod` v3 → v4 (`^4.2.0` required by v2 SDK)
- Rewrite test infrastructure: `fakeServer()` → `InMemoryTransport.createLinkedPair()` + `Client` for integration tests
- Rewrite `src/mcp/server.ts` — `createServer` + `StdioServerTransport` wiring for v2

**Scope summary**:

| v1 (current)                                | v2 (target)                                                                |
| ------------------------------------------- | -------------------------------------------------------------------------- |
| `@modelcontextprotocol/sdk`                 | `@modelcontextprotocol/server` + `@modelcontextprotocol/client`            |
| `@modelcontextprotocol/sdk/server/mcp.js`   | `@modelcontextprotocol/server`                                             |
| `@modelcontextprotocol/sdk/server/stdio.js` | `@modelcontextprotocol/server/stdio`                                       |
| `@modelcontextprotocol/sdk/types.js`        | `@modelcontextprotocol/server`                                             |
| `.tool(name, desc, shape, handler)`         | `.registerTool(name, { description, inputSchema }, handler)`               |
| No `InMemoryTransport`                      | `InMemoryTransport.createLinkedPair()` from `@modelcontextprotocol/client` |

**Commit**: `feat(mcp): upgrade to @modelcontextprotocol/server + client v2`

#### 8l — ICS Outlook.com compatibility

Fixes the `ics` package output so generated `.ics` files pass Outlook.com import validation. All changes are in how `createEvent()` is called — no dependency patches.

**Changes**:

- Remove `METHOD:PUBLISH` (triggers Outlook's subscription parser, not event import)
- Use explicit `DTEND` instead of `DURATION` (Outlook prefers it)
- Use floating time (`startOutputType: 'local'`) so DTSTART has no `Z` suffix
- Use domain-style UID (`interview-{n}-{slug}@jho`) instead of bare nanoid
- Use proper `PRODID:-//jho//interview//EN` format

**Files**: `src/cli/interview-ics.ts`, `src/cli/tests/interview-ics.test.ts`

**Commit**: `fix(calendar): ICS Outlook.com compatibility`

---

#### 8m — detect-local-agents integration in init wizard

Enhance `jho init` to auto-detect local OpenAI-compatible backends (Ollama, LM Studio) and pre-fill LLM config intelligently.

**Scope**:

- Add `detect-local-agents` as production dependency (`^0.2.0`)
- In `src/core/init/wizard.ts` — after GitHub prompt (step 4), before LLM config prompt (step 5):
  - Call `detectAgents()` from `detect-local-agents`
  - Filter for `ollama` and `lmstudio` with `isConfigured === true`
  - If Ollama found → pre-fill `baseUrl: http://localhost:11434/v1`, `model: llama3.1`
  - If LM Studio found → pre-fill `baseUrl: http://localhost:1234/v1`, `model: auto`
  - If neither → show suggestion: "Install Ollama (free, private) or enter API key manually"
  - Show reasoning to user: "We detected Ollama → using local model (free, private)"
- Update `src/core/init/llm.ts` `promptLlm()` to accept pre-filled defaults from detection
- Add `jho doctor --detect-agents` command:
  - Shows only Ollama/LM Studio status (the usable local backends)
  - Prints recommended LLM config for jho
- Update README with LiteLLM proxy note for Anthropic/Claude users

**Deliverable**: `jho init` auto-detects Ollama/LM Studio and pre-fills config. `jho doctor --detect-agents` diagnoses backend availability.

**Commit**: `feat(init): detect-local-agents integration for smart LLM config defaults`

---

#### 8n — Interview status funnel consistency (stats showed 0 interviews)

`jho stats` reported `interview 0` for campaigns with logged interviews (observed on `javascript-developer`: 2 hr interviews on record, funnel showed 0). Root cause: the stats funnel counts the application `status:` field in `meta.md`, but interviews are tracked in a per-application `interviews.md` and `addInterview` never advanced the application status — so no application ever reached `status: interview`. Same defect hit the per-campaign stats and `get_stats` MCP tool.

**Scope**:

- `addInterview` auto-advances `applied → interview` after appending the interview log; stronger statuses never regress, and a failed status sync logs a warn while the interview log still wins — `src/core/interviews/interviews.ts`
- `repairApp`/`repairAll` backfill: `applied` applications with ≥ 1 `interviews.md` entry are promoted to `interview` (new `status_promoted` action; opt-out via `syncInterviewStatus: false`) — `src/core/repair/repair.ts`, `src/core/repair/types.ts`
- Docs: `docs/PLAN.md` status-semantics note — interview is applied automatically, `jho repair` backfills pre-existing applications
- Tests: 8 new (3 interviews incl. status advance / no-regress / sync-failure resilience; 5 repair incl. promotion, no-interview, no-regress, opt-out, `repairAll` integration). Suite 2052 → 2060 passing; coverage up — `core/repair` branches 84 → 87.87%, statements 96.36 → 96.94%; `core/interviews` branches 98.48 → 98.56%; overall 97.95 → 97.96% stmts / 93.75 → 93.78% branches

**Deliverable**: `jho stats` funnel reflects real interview activity; existing campaigns healed by one `jho repair` run.

**Status**: Implemented, verified in the installed build, and applied to real data (2026-08-05). `test8` healed: interview 1 → 3 (2 promotions). `javascript-developer` correctly shows interview 0: both apps with interviews (Shift, Earlytrade) are `status: rejected`, and promotion applies only to `applied` — rejected apps stay out of the pipeline funnel by design.

**Follow-up decided** (captain, 2026-08-05, option (a)): the detailed snapshot (`jho stats --campaign <name>`) reports `interview entries: N` — the total interview entries across all applications, regardless of status — so interviews on `rejected` apps (e.g. the 2 hr interviews on `javascript-developer`) stay visible next to the funnel. Per the captain's scoping refinement, it is **not** shown in the global summary (`jho stats` without `--campaign`, text or JSON). Implements `src/core/types.ts` (`CampaignStats.interviewEntryCount`), `src/core/stats/stats.ts` (counts entries via `listInterviews`), `src/core/stats/format.ts` (full renderer only), `src/cli/commands/stats.ts` (global JSON strips the field).

**Commit**: `fix(interviews): auto-advance status to interview on interview log + repair backfill`

---

#### 8p — Misc fixes: `answer` output copy-paste + init wizard refactor

1. `jho answer` qa.md entries were stored as markdown blockquotes (` >` per
   line) and rendered indented by `answer show`, forcing manual cleanup when
   pasting into job-site textareas. Fix: store the answer as plain text,
   normalize legacy blockquote entries in the `answer show` render path
   (`stripBlockquoteMarkers`), and forbid blockquote lines explicitly in the
   `application-qa` prompt.
2. The 347-line `runInit` wizard was split into named step functions in
   dedicated modules: `init-inputs.ts` (LinkedIn/CV/KB prompts + CV retry),
   `init-write.ts` (locked filesystem/config/profile writes +
   `printInitSummary`), and `llm.ts` (backend detection + LLM config build).
   `wizard.ts` is now a linear orchestrator. Behavior-identical; the 32 CLI
   init tests are the safety net.

**Deliverable**: plain-text qa.md answers + a wizard that reads as a sequence
of named steps.

**Commit**: `refactor(init): misc fixes — plain-text answers + wizard decomposition`

---

**Deliverable**: `npx jho-mcp` works in Claude Desktop / Cursor. Glama submission ready.

**Design decisions** (recorded 2026-07-17, before phase start):

- **MCP tools map 1:1 to `core/` functions — no NL pipeline in the server.** Each tool (`track_application`, `list_applications`, etc.) is a thin adapter that validates input with Zod and calls the corresponding `core/` function directly. The server does **not** call `parseNaturalLanguage()`.
- **Rationale**: with MCP, the _client's_ LLM (Claude, Cursor) does the natural-language → tool-call translation using the tool schemas we expose. By the time a request reaches `jho-mcp` it is already a structured call. Calling `jho`'s own LLM parser would double-translate — extra latency/tokens, worse fidelity (client LLM is typically stronger than the local `jho` LLM), and it would hide capabilities from the client (schemas are what advertise features).
- **`parseNaturalLanguage()` stays CLI-only.** It exists because CLI free-text input (`jho "show rejected apps"`) has no client LLM to interpret it; the CLI must translate itself. Reusable core assets for any future need: `parseNaturalLanguage`, `ParsedCommand`, `PromptParseError`, `deriveKnownCommands`, `GLOBAL_FLAG_DEFS` (all in `core/parser/prompt-parser.ts`). The CLI-only, Commander-coupled dispatch (`src/cli/nl-dispatch.ts`, `looksLikeNaturalLanguage`, `extractPromptAndGlobals`) is **not** reused by MCP.
- **No `run_command(prompt)` / free-text MCP tool.** Rejected as an anti-pattern: it defeats structured tools, hides capabilities, adds non-determinism inside the request path, and is redundant given the client LLM already selects the right typed tool. If ever revisited, it would need a Commander-free `ParsedCommand` dispatcher extracted into `core/` (larger refactor, not in scope).

**Docs to update when this phase lands** (keep truthful to what actually ships):

- `README.md` — replace the "Once Phase 8 is shipped…" note with a real "For MCP Clients" setup section.
- `AGENTS.md` — drop "(planned)" from the `## MCP tools` and `## Resources` headings; reconcile the tool/resource lists with the real Zod schemas; bump "Current phase".
- `docs/ROADMAP.md` — check the Phase 8 box (`- [x]`).
- `examples/mcp-clients/{claude-desktop,cursor,continue}.json`, `glama.json` `maintainers`, `package.json` `mcp` field (already in scope above).
- `docs/help/mcp.md` + `jho help mcp` wiring are **Phase 11**, not required to close Phase 10.

**Commit**: `docs: README, help topics, examples, glama-ready`

---

## Phase 9 — Storage port & adapter

**Scope**:

Decouple core logic from the concrete filesystem behind a `FileStore` port, so the storage backend is swappable (the on-disk markdown + JSON layout stays the contract; the engine is an injected implementation detail). Introduced in PR #60.

- `src/storage/types.ts` — `FileStore` port (relative, host-native `StoragePath`; `StorageStat` mirroring the vendor's `IFileSystemStats` shape with `mtime: Date`; `ReadDirOptions`; port error classes `StorageNotFoundError` / `StorageAlreadyExistsError` / `StorageNotEmptyError` / `StorageUnsupportedError`).
- `src/storage/local/file-store.ts` — `LocalFileStore` adapter over an injected `@file-services` engine (`createNodeFs()`), anchored to an absolute `dataRoot` from config.
- `src/storage/local/path-guard.ts` — path-confinement helpers: `toAbsolute` (rejects absolute, `..`, drive letters, symlink escapes), `canonicalizeRoot` (realpath, macOS `/tmp` → `/private/tmp` and Windows 8.3 handling), `assertWithinRoot`, `forbidRootTarget` (mutations may not target the root).
- `src/storage/index.ts` — barrel re-exporting the port, adapter factory, and `resolveDataRoot` (delegates to `core/paths.ts`).
- `src/cli/index.ts` (`createStore()`) and `src/mcp/server.ts` (`createStore()`) — wire the `LocalFileStore` (data root resolved from config via `resolveDataRoot`) into the CLI and MCP server.
- Tests: `src/storage/tests/contract.test.ts` (port contract + invalid-path/symlink-escape guards) and `src/storage/tests/path-guard.test.ts` (direct unit tests of every guard vector), plus `src/storage/tests/file-store.test.ts`. Full cross-platform coverage (Linux/macOS/Windows × Node 20/22).

### 9a — Storage port, adapter, bootstrap & guards (delivered in PR #60)

The `FileStore` interface, `LocalFileStore` adapter, `path-guard` confinement helpers, the `index.ts` barrel, and the `createStore()` wiring in `cli/index.ts` + `mcp/server.ts`. Root confinement and symlink-escape guards verified against macOS symlinked temp roots and Windows 8.3 short-name spellings.

**Deliverable**: core depends only on `FileStore`/`StorageStat`; no engine types leak past the adapter. CI green on all platforms.

**Commit**: `feat(storage): FileStore port, LocalFileStore adapter, bootstrap wiring, path-confinement guards`

#### 9b — Storage module JSDoc & comment hygiene (delivered)

Standard `@param`/`@returns`/`@throws` JSDoc on the `FileStore` interface and the `path-guard` helpers (explicit `{Type}` tokens), member-level docs on `StorageStat` fields, and removal of stale/verbose comments ("POSIX" path-convention wording, the over-long `toAbsolute` prose). Done in PR #60 review.

**Deliverable**: storage public surface is documented at the port boundary; no misleading comments.

**Commit**: `docs(storage): standard JSDoc, drop POSIX wording`

#### 9b1 — Disposable real-data smoke-run gate (next PR)

The lavish plan's Phase 2 gate includes a "real-data smoke run on a disposable data copy (`JHO_DATA` to a temp dir)" — not yet added in PR #60. Add a storage integration test (or CI step) that copies a sanitized real-layout fixture into a temp dir, points the store at it, and exercises the wired `createStore()` through the CLI/MCP entry points (`list`, `read`, `stat`, `readdir`, `withLock`) end-to-end. Proves the bootstrap wiring works on real data without touching the user's actual data root.

**Deliverable**: smoke gate runs in CI alongside the standard battery; core still does not consume the store (that is Phase 3+). Fixture is sanitized (no real CVs/credentials/URLs).

**Commit**: `test(storage): disposable real-data smoke-run gate`

#### 9c — Migrate remaining `core/fs.ts` consumers onto the port

`src/cli/commands/remove-application.ts` still imports `pathExists` from `core/fs.js`, bypassing the `FileStore` port. Route it through the injected store so no CLI command touches `node:fs` / `core/fs` directly.

**Deliverable**: all CLI/MCP paths go through `FileStore`; `core/fs.ts` is retired or reduced to internal use only.

#### 9d — Complete error-class coverage & contract tests

`StorageUnsupportedError` is declared but never thrown by `LocalFileStore`; wire it where an operation is genuinely unsupported (or document it as reserved). Add contract tests for `StorageNotEmptyError` (non-recursive `rm` on a non-empty dir) and `StorageAlreadyExistsError` (write/mkdir over an existing file) paths not yet asserted.

**Deliverable**: every port error class is either exercised or explicitly reserved; contract suite covers the full error surface.

#### 9e — In-memory `FileStore` for tests

`factory.ts` is structured for adapter selection; add a `MemoryFileStore` implementing `FileStore` so CLI/MCP tools can be unit-tested without a temp directory. Selectable via `createStore` when an in-memory root is passed.

**Deliverable**: tool-level unit tests run against `MemoryFileStore`; no disk I/O in the unit tier.

#### 9f — Campaign-scoped store routing (abandoned)

`createStore()` resolves a single global data root. Campaign-scoped operations in `core/campaign/*` still compute roots via `resolveDataRoot()` + path joins directly. Expose a campaign-aware store accessor (campaign name → `FileStore` rooted at that campaign) so campaign logic routes through the port consistently.

**Deliverable**: campaign operations resolve their store through the port rather than ad-hoc path joins.

#### 9g — Move `init` workflow to `src/workflow/init/`

Pilot phase — smallest, most self-contained, used by both CLI and MCP.

**What moves:** wizard, write, inputs, github, llm, skeleton, types, constants, errors, index.

**Importers to update:**

- `src/cli/commands/init.ts` → `../../workflow/init/`
- `src/mcp/tools/init-tool.ts` → `../../workflow/init/`
- Any `core/` modules importing from `core/init/` → re-export or update

**Transition:** Keep `src/core/init/index.ts` as re-export barrel with deprecation JSDoc during 9g–9j. Remove in 9k.

**Verification:** `tsc --noEmit`, `eslint .`, `prettier --check .`, unit + integration tests.

**Deliverable:** init wizard lives under `src/workflow/init/`; zero behavioural change.

#### 9h — Move `campaign` workflow to `src/workflow/campaign/`

**What moves:** profile-writer, profile-read, voice-read, kb, kb-context, kb-ingest, directories, profile-builder, profile-build, remove-campaign, rename-campaign.

**Pure helpers to extract into core:**

- `buildProfileContent` (pure markdown generation) → `src/core/profile.ts`
- `formatKbContext` (pure text concatenation) → `src/core/kb.ts`
- `validateProfileBody` (pure validation) → `src/core/validate.ts`

**Importers:** CLI (profile, campaign, kb, remove-campaign, rename-campaign), MCP (profile, campaign, kb, remove, rename), core (init-write, applications).

**Deliverable:** campaign workflow lives under `src/workflow/campaign/`; pure helpers extracted to `core/`.

#### 9i — Move `applications` workflow to `src/workflow/applications/`

**What moves:** applications (CRUD), application-qa, cover-letter, rename, index-builder, meta-schema, types.

**Pure helpers to extract into core:**

- `buildApplicationMeta` (pure meta construction) → `src/core/applications/meta.ts`
- `extractJdStructure` (pure JD structuring) → `src/core/jobs/jd.ts`

**Importers:** CLI (track, list, show, answer, cover-letter, rename-application), MCP (track_application, list_applications, show_application, answer_question, cover_letter, rename_application, remove_application).

**Deliverable:** application workflow lives under `src/workflow/applications/`.

#### 9j — Extract infrastructure utilities to `src/lib/`

**What moves:** fs.ts (atomicWrite, backup), locks.ts (proper-lockfile wrapper), paths.ts, config/config.ts (global/campaign config read/write), logger/logger.ts, package.ts (package.json reads), date.ts, validate.ts.

**New layer:** `src/lib/` holds infrastructure that is pure (no domain logic) but touches the filesystem/environment. `core/` consumes `src/lib/` through imports.

**Deliverable:** infrastructure is isolated in `src/lib/`; `core/` imports it but never implements I/O directly.

#### 9k — Validate pure core, remove deprecated barrels

The 9g–9j moves made `src/workflow/*` the only I/O-touching layer. 9k closes the loop:

- Remove deprecated re-export barrels (`src/core/init/index.ts`, `core/logger/index.ts`, etc.)
- Update `src/core/index.ts` to export only pure domain modules
- Add CI check: grep for forbidden imports in `src/core/**/*.ts`
- Resolve **lib → core runtime value imports** (deferred from Phase 9j): `SLUG_PATTERN` (lib/paths.ts), `ALL_LOG_LEVELS` (lib/config/config.schema.ts), `DEFAULT_LOG_FILENAME` (lib/logger/logger.ts) are imported by `src/lib/*` from `core/parser/slug.js` and `core/types.js`. Move these shared constants to a neutral home (e.g. `src/lib/constants.ts` or a new `src/lib/shared.ts`) so the CI check can forbid `src/lib/*` in `core/` without breaking the build.
- Colocate lib tests: move `src/core/tests/{fs,locks,paths,toolhash,package,constants,cv}.test.ts` and subfolders (`config/`, `logger/`) to `src/lib/tests/` (or `src/lib/**/<module>.test.ts`) so tests mirror the new src layout.
- Update `AGENTS.md` — new `src/workflow/` layer, init path, repo structure
- Run full test suite + coverage

**Forbidden imports in core:** `node:fs`, `node:path`, `node:os`, `core/fs`, `core/locks`, `core/config`, `core/paths`, `src/storage/*`, `src/lib/*` (infrastructure).

**Purity scope (v1):** no direct `node:fs`/`node:path`/`node:os` builtins, enforced by ESLint `no-restricted-imports` on `src/core/**` (tests exempt). Network, env, console, and transitive workflow/lib access remain in core by design until Phase 11+.

**Deliverable**: core is pure; CI enforces it.

---

## Phase 10 — Polish & public readiness

### 10a — Relocate toolhash sidecars into `.sidecars/` (folder hygiene + migration)

Leftover cleanup from the Phase 9x work: toolhash sidecars (`<file>.toolhash`)
were written as siblings of each tool-managed file (meta.md, jd.md, …) directly
inside the application folder, so `applied/<slug>/` was cluttered with one
`.toolhash` file per managed file. This phase moves every sidecar into a single
`.sidecars/` subdirectory beside the files it guards, so the application folder
shows only user-facing tool output.

**Scope**

- `src/lib/toolhash.ts` — `toolhashPath()` now resolves `<dir>/.sidecars/<basename>.toolhash`; add `legacyToolhashPath()`, `migrateToolhashSidecar()`, `removeLegacySidecar()`, `hasLegacyToolhashSidecars()`; `readToolhash()` falls back to the legacy sibling location so existing data keeps working.
- `src/workflow/repair/repair.ts` — `repairApp` migrates any legacy sibling sidecar into `.sidecars/` and reports a `toolhash_migrated` action (run `jho repair` / `jho repair --all` once to backfill).
- `src/workflow/doctor/doctor.ts` — `diagnoseApp` flags legacy sibling sidecars with an `info`-severity `legacy_toolhash_sidecars` issue.
- All write sites (applications, track, cover-letter, prepare, interviews, retro, profile-writer) are unchanged — they call `writeToolhash()`/`readToolhash()` which now target `.sidecars/` transparently.

**Migration path for existing sidecars**: existing deployments have sibling
`.toolhash` files. After upgrade, the tool (a) reads them transparently via the
legacy fallback, and (b) migrates them on the next `jho repair` (or `jho doctor`
will surface the `legacy_toolhash_sidecars` info issue first). No manual step is
required; the migration is idempotent and safe to re-run.

**Commit**: `refactor(toolhash): relocate sidecars into .sidecars/ with migration`

### 10b — Reach 100% test coverage across the suite

Bring the full vitest + integration suite to 100% line/branch coverage. Close the
remaining gaps in `src/lib`, `src/workflow`, and `src/core` with targeted tests.
Coverage must not regress below HEAD at any point.

**Commit**: `test: reach 100% coverage`

### 10c — Refine all documentation

Polish README, AGENTS.md, PLAN.md, and CLI help text for public readiness. Update
the file-ownership model and sidecar references. Snapshot-test any help-text change.

**Still outstanding** (the checkbox stays `[ ]` until these land):

- `docs/help/` does not exist yet — the topic guides for `jho help <topic>` are
  documented in AGENTS.md but never created.
- `jho help <topic>` is not wired: `src/cli/commands/help.ts` falls through to
  `userError('No command or topic named "<x>" found.')` for every topic.
- No snapshot tests cover help output.

**Commit**: `docs: refine README, AGENTS.md, PLAN.md, and help text`

### 10d — Release pipeline & npm publication

Make the package installable from the registry (`npm i -g job-hunting-organizer`,
`npx job-hunting-organizer`, and the `npx jho-mcp` MCP entry point promised by
Phase 8). Today `package.json` sets `"private": true`, so `npm publish` refuses
outright, and there is no versioning, changelog, or release workflow.

**Decision required before starting**: the package is currently described as
local-first with a privacy posture and the README documents only a clone-and-build
install. Publishing is a product decision, not just a build step — confirm the
distribution model (public registry vs. GitHub-only) before flipping `private`.

**Scope**

- **Flip `private`** — remove `"private": true`. This is the actual gate; nothing
  publishes while it is set. Keep it until every other item below is done.
- **Fix the tarball contents.** `npm pack --dry-run` currently ships 3.0 MB
  unpacked, of which ~2.1 MB is `.js.map` sourcemaps. Decide whether to ship
  sourcemaps (drop them for a leaner install, or keep them for debuggability) and
  add an `.npmignore` or a `files`-array refinement accordingly. Also verify
  `bin/README.md` is intentional — it is tracked and ships inside the `bin` entry.
- **Add `publishConfig`** — pin `{"access": "public"}` so the scoped/unscoped
  publish cannot silently default to restricted.
- **Versioning & changelog.** The version has sat at `0.1.0` and has never been
  bumped. Strategy: manual semver bumps + GitHub auto-generated release notes
  (no `CHANGELOG.md` to maintain).
- **Release workflow** — a `.github/workflows/release.yml` triggered on tag push
  that runs the full `npm run verify` gate, builds, and publishes with provenance
  (`npm publish --provenance`, which needs `id-token: write`). Do not publish from
  a developer machine.
- **Pre-publish verification** — a scripted check that packs the tarball, installs
  it into a throwaway consumer directory, and asserts `jho --version`, an MCP
  `initialize` + `tools/list` handshake, and one prompt-loading command all work
  from the _installed_ package (not the repo). This catches packaging regressions
  such as `prompts/` or `dist/` being dropped from `files`, which would break
  `getPackageRoot()` at runtime.
- **README install section** — document the registry install path alongside the
  existing clone-and-build instructions, and the `npx jho-mcp` MCP client config.

**Verified during planning** (so the phase starts from a known-good baseline): the
current tarball _does_ install and run correctly — `jho --version` prints `0.1.0`,
`jho-mcp` completes an `initialize`/`tools/list` handshake, and `jho ownership`
resolves `prompts/` from the installed package root. The packaging is sound; the
work is the release machinery around it.

**Commit**: `chore(release): add npm publish pipeline and changelog`

---

## Phase 11+ — Optional future work (not in v1)

These items are explicitly **out of scope for v1** but the design leaves room for them. Captured here so they don't get re-litigated from scratch.

### Web client (`jho web`)

Local-only web UI bound to `127.0.0.1:7331` (the port will be added back to `config.json` when this lands). Reads and writes the same campaign root as the CLI. See PLAN §20 for the full rationale and the 4 forward-looking items (file locks are already in v1; the other three — watcher, HTTP MCP transport, job runner — are deferred).

Sketch only:

- `src/web/` — Hono (or similar) HTTP server, server-renders markdown
- `core/watcher.ts` — chokidar-based, emits `file-changed` for live UI updates
- Optional SQLite cache for fast listing (does not change on-disk format)
- Auth: out of scope for v1 web client (loopback-only)

Not started, not committed, no timeline. Pick up only if/when the CLI/MCP UX is no longer enough.

#### MCP over HTTP — implemented (spike #103, issue #111, PR #131)

Shipped on `main`: `jho-mcp --http` / `jho mcp --http` serve jho's full MCP
surface (37 tools/resources/prompts) over MCP **v2 Streamable HTTP**, callable
from a browser extension. `src/mcp/http-server.ts` provides the Node `http`
adapter, and `startServer({ transport: 'http', port })` in `src/mcp/server.ts`
shares the store/server/registration bootstrap with stdio.

**Security note:** HTTP mode requires `JHO_MCP_UNSAFE_HTTP=1`, binds `127.0.0.1`
by default (`JHO_MCP_HOST` overrides), rejects non-loopback `Host` headers, and
echoes `Access-Control-Allow-Origin` only for loopback and browser-extension
origins. There is still no authentication — do not expose it to untrusted
networks. The transport is **stateless** (no `mcp-session-id`), which is what
lets the extension's MV3 background worker re-initialize after Chrome suspends
it. See [`docs/mcp-http-transport.md`](mcp-http-transport.md) for full caveats,
the stateless rationale, and secure-default guidance.

Full evidence, spike findings, and design decisions:
[`docs/mcp-http-transport.md`](mcp-http-transport.md). Tracked by #111.

#### Browser extension — code location (decision, spike #113)

The browser-extension codebase lives in this repository at **`browser-extension/`**
(Option A: project folder, **no** `workspaces`, **no** shared `@jho/core` package).
Decided and approved 2026-10-20; full pros/cons and migration-cost analysis in
[#113](https://github.com/koalyptus/job-hunting-organizer/issues/113).

The **MCP tool set is the contract**. The extension talks to `jho mcp --http` over
Streamable HTTP and never touches the filesystem, so it does not import `src/core/`
and does not need a workspace package. The only surface it could want to share is the
status/employment-type unions (`APPLICATION_STATUSES`, `EMPLOYMENT_TYPES` in
`src/workflow/applications/types.ts`) — type-only, cheap to duplicate or vendor, and
not worth extracting a package out of the I/O-free `src/core/` for.

The Settings area plan — proposed tabs, scope boundaries between the configuration
and files/MD milestones, decisions and open questions — is documented in
[`docs/settings-area.md`](settings-area.md).

Rejected: a multi-package workspace with no shared code (plumbing, no benefit), and a
true monorepo with an extracted `@jho/core` (the shared surface is too small to pay for
it). **Revisit if `jho web` (above) is ever started** — that is the consumer that would
justify the shared package, not the extension.

Deferred, not rejected: a separate `job-hunting-organizer-browser-extension` repository. Its
real win is CI/toolchain isolation (the extension's WXT/Vite/React toolchain vs. the
CLI's Node-only install and the 6-build CI matrix). Because `browser-extension/` splits
out with a plain `git mv` + subtree split, the reversible option was chosen; split out
when the extension surface grows enough that the shared CI cost is measurable.

Scaffolding constraints that follow from this decision:

- Root `tsconfig.json` `include` must **not** gain `browser-extension/**` — the extension
  has its own WXT tsconfig, and root `tsc --noEmit` must not typecheck browser code
  against Node libs.
- `vitest.config.ts` `include` is `src/**` only; browser-extension tests run under WXT's
  own vitest unless deliberately extended.
- `package.json` `files` (`bin`, `dist`, `prompts`) and `scripts/pre-publish-check.ts`
  must keep `browser-extension/` out of the published tarball.
- `release.yml`'s tag↔version check stays on the CLI `package.json`; the extension zip
  artifact is a separate release concern.

**Status (decision, 2026-12-08):** the extension is a developer tool that requires
`jho mcp --http` to be started manually; it cannot start it and there is no auto-start.
The alternatives were rejected: an app-owned installer/desktop service (too much setup
for the user) and an in-extension server with a folder grant (out of the question). The
extension spikes (#103, #104, #105) anticipated the hard constraint but not its
user-facing consequence — their success criteria were technical, and #105 calls jho
"terminal-oriented", so lifecycle was never a scope node. See [#146](https://github.com/koalyptus/job-hunting-organizer/issues/146)
for the full rationale and the process note. The extension remains optional future work
for v1; if it becomes an end-user product, it needs an app-level component, not a
browser-extension feature.

### Other deferred items

- Multi-user / auth (local-first stays)
- Cloud / hosted web (privacy posture)
- Calendar provider for Google Calendar (only ICS + Microsoft Graph in v1)
