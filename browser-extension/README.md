# JHO browser extension

Browser extension for [job-hunting-organizer](../README.md): track applications
from LinkedIn, Seek and Indeed, and review campaign status from the popup.

This is the scaffold adopted by issue #112, at the location decided in
[`docs/ROADMAP.md`](../docs/ROADMAP.md) → _Browser extension — code location_
(option A: a project folder in this repo, no workspace, no shared package).

## Stack

| Surface   | Choice                                                                |
| --------- | --------------------------------------------------------------------- |
| Tooling   | [WXT](https://wxt.dev) 0.21.x — Vite-based, file-based entrypoints    |
| Popup     | React 19 + `@wxt-dev/module-react` + shadcn/ui (Radix) + Tailwind v4  |
| Content   | **Not React** — WXT `createShadowRootUi` + a few kB of vanilla TS/CSS |
| Utilities | `cva` + `tailwind-merge` (`cn()`), `clsx`, `lucide-react`             |

The content script is framework-free on purpose: a shadow root keeps the job
board's CSS out, and it avoids shipping React into every job page.

## Bootstrap

```sh
npm install
npm run dev          # HMR dev server + extension pre-rendered
```

## Load unpacked

```sh
npm run build        # -> .output/chrome-mv3/
```

Then in Chrome/Edge: `chrome://extensions` → enable _Developer mode_ →
**Load unpacked** → select `.output/chrome-mv3/`.

Firefox:

```sh
npm run build:firefox   # -> .output/firefox-mv2/
```

## Scripts

| Script                  | Purpose                             |
| ----------------------- | ----------------------------------- |
| `npm run dev`           | Dev server with HMR                 |
| `npm run build`         | Production build (chrome-mv3)       |
| `npm run build:firefox` | Production build (firefox-mv2)      |
| `npm run zip`           | Zip the built extension             |
| `npm run zip:firefox`   | Zip the Firefox build               |
| `npm run compile`       | `tsc --noEmit`                      |
| `npm test`              | Vitest unit tests (protocol/client) |

## Architecture

```
entrypoints/
├── popup/        # React popup (shadcn/ui + Tailwind)
├── background.ts # service worker: owns the MCP session
└── content.ts    # framework-free shadow-DOM content script
src/
├── bridge/       # popup <-> background message contract + settings
├── components/   # app components + ui/ (shadcn/ui primitives)
├── hooks/        # useBridge() popup state
├── lib/          # cn(), status -> badge variant
└── mcp/          # minimal Streamable HTTP MCP client + protocol helpers
```

The popup and content script never touch the campaign filesystem. They message
the background worker, which holds the MCP session and calls jho tools — so the
CLI/MCP writers (locks, toolhash, atomic writes) stay the single source of
truth.

## MCP bridge dependency

The extension calls `jho mcp --http` over MCP **Streamable HTTP** at
`http://127.0.0.1:7331/mcp` (the `DEFAULT_HTTP_PORT` documented in
[`docs/mcp-http-transport.md`](../docs/mcp-http-transport.md)). The bridge
address is stored in the extension's settings page, not in the popup.

### Settings page

Open it from the popup with **Settings**, or from `chrome://extensions` → **JHO** → **Details** →
**Extension options**. The page is tabbed; the **Bridge** tab holds the bridge
settings and the **Sources** tab holds the campaign's CV path and LinkedIn URL.
Tabs use the Radix Tabs primitive (`components/ui/tabs`), not a hand-rolled
implementation. The page explains in plain language that:

- the bridge is the local helper program that connects the extension to your
  JHO campaigns, and the extension does not start it — you do;
- whether the bridge is currently reachable;
- the bridge address under **Advanced: bridge address**, with the same
  loopback-only rule (`127.0.0.1` or `localhost`, any port) and non-empty
  validation;
- the command to start the bridge, plus a link to the setup guide.

Saving an address writes the existing `bridgeUrl` storage key (no migration)
and invalidates the background worker's cached bridge client, so the new
address takes effect on the next request.

The **Sources** tab reads the active campaign's `cv.path` and `linkedin.url`
through the bridge and saves edits with `update_campaign_config`. Paths are
saved as typed — the extension does not read or check the file — and a LinkedIn
URL is validated only when non-empty, so clearing either field saves an empty
value.

`host_permissions` covers every loopback port — `http://localhost/*` and
`http://127.0.0.1/*` — because an MV3 match pattern matches all ports unless
one is given. Pinning `:7331` would block `jho mcp --http --port N` before the
first request, so the manifest deliberately has no port component. It is still
loopback-only: no `<all_urls>`, no non-loopback hosts. The background worker
rejects any address that is not a credential-free loopback `http://` URL
before storing it.

Start the bridge before using the extension (HTTP mode is disabled unless you
opt in, because the transport is unauthenticated):

macOS or Linux:

```sh
JHO_MCP_UNSAFE_HTTP=1 jho mcp --http            # port 7331
JHO_MCP_UNSAFE_HTTP=1 jho mcp --http --port N   # custom port
```

Windows (PowerShell):

```powershell
$env:JHO_MCP_UNSAFE_HTTP=1; jho mcp --http
```

Windows (Command Prompt):

```bat
set JHO_MCP_UNSAFE_HTTP=1 && jho mcp --http
```

This is a requirement, not a temporary setup step: the extension cannot start the bridge, and there is no auto-start for a standalone extension. The extension is a developer tool — you run the CLI/bridge yourself. If the bridge is not running, the popup shows the server-not-running state rather than data.

> The HTTP transport is intended for local development: it binds `127.0.0.1`
> by default, performs no authentication, and rejects non-loopback `Host`
> headers. `jho mcp --http` additionally refuses to start unless
> `JHO_MCP_UNSAFE_HTTP=1` is set. Do not expose it to untrusted networks. The
> extension's `host_permissions` are scoped to loopback.

## Repo constraints

The extension is deliberately **outside** the CLI's toolchain — see the
`browser-extension isolation` test in `src/lib/tests/`:

- root `tsconfig.json` `include` does not cover `browser-extension/**`
- root `vitest.config.ts` `include` stays `src/**`
- root `package.json` `files` and `workspaces` exclude it
- root eslint and prettier ignore it

## Tests

```sh
npm test
```

Tests live in a `tests/` folder beside the source (`src/<area>/tests/`); entry-point tests stay directly under `src/`. `npm test` enforces the layout.

Unit tests cover the Streamable HTTP protocol helpers and the MCP client
(session-id propagation, JSON and SSE response decoding, error handling).

## End-to-end verification

The popup never reads the filesystem: it calls `list_campaigns` over the MCP
bridge, so the full path is CLI → MCP HTTP → extension. Verify with a disposable
data root (never the real one):

```sh
set -euo pipefail
E2E="$(mktemp -d)"
mkdir -p "$E2E/data/campaigns/demo/applied/2026-Jun-03-demo-demo" "$E2E/config"

# Campaign config uses the nested schema (profile.path, cv.path, linkedin.url,
# applied.dir, knowledgeBase.dir).
cat > "$E2E/data/campaigns/demo/config.json" <<'JSON'
{
  "version": 1,
  "profile": { "path": "profile.md" },
  "cv": { "path": "cv.md" },
  "linkedin": { "url": "" },
  "applied": { "dir": "applied" },
  "knowledgeBase": { "dir": "knowledge-base", "sources": [] }
}
JSON

# No .index.json on purpose: it is derived state, and the check below rebuilds it.
cat > "$E2E/data/campaigns/demo/applied/2026-Jun-03-demo-demo/meta.md" <<'MD'
---
slug: 2026-Jun-03-demo-demo
status: applied
appliedOn: 2026-06-03
title: Demo
company: Demo
---
MD

# Build the CLI (repo root) and the extension.
npm run build                                # dist/ for the MCP server
(cd browser-extension && npm run build)       # .output/chrome-mv3/

# Check the fixture through the same core as the MCP list_applications tool.
# Expect one application: Title Demo, Applied on 2026-06-03.
JHO_DATA="$E2E/data" JHO_CONFIG_HOME="$E2E/config" \
  node dist/cli/index.js list --campaign demo

# Bridge against the disposable data (default port 7331; --port N to override).
JHO_DATA="$E2E/data" JHO_CONFIG_HOME="$E2E/config" JHO_MCP_UNSAFE_HTTP=1 \
  node dist/cli/index.js mcp --http
```

Leave that bridge running (second terminal if you prefer), then load
`.output/chrome-mv3/` unpacked in Chrome/Edge
(`chrome://extensions` → Developer mode → **Load unpacked**) and open the popup.
It should list `demo` — the campaign name returned by `list_campaigns` — and
`list_campaigns` should report `applicationCount: 1` (the check above rebuilt
`applied/.index.json`), instead of the "local bridge isn't running" state. With a
non-default `--port`, open the extension's settings (**Advanced: bridge address**
under Local bridge) and save the matching `http://127.0.0.1:<port>/mcp` URL.

If the popup stays on the not-running state, confirm the bridge is still up
and that the address in the extension's settings (**Advanced: bridge address**
under Local bridge) is exactly the bridge endpoint (path `/mcp` optional), then
click **Refresh** in the popup. **Settings** in the popup opens the
settings page, which also links to the full setup guide.
