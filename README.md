# `confluence-codemode-mcp`

[![CI](https://github.com/jatkeshave/confluence-codemode-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/jatkeshave/confluence-codemode-mcp/actions/workflows/ci.yml)
[![Security](https://github.com/jatkeshave/confluence-codemode-mcp/actions/workflows/security.yml/badge.svg)](https://github.com/jatkeshave/confluence-codemode-mcp/actions/workflows/security.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

**Unofficial Confluence Cloud OpenAPI 3.0 MCP server (REST v2 & v1) powered by Cloudflare Code Mode (`@cloudflare/codemode`).**

> [!IMPORTANT]
> **Unofficial Community Project:** `confluence-codemode-mcp` (`@jatkeshave/confluence-codemode-mcp`) is an independent, community-maintained open-source project. It is **not** created by, affiliated with, authorized by, endorsed by, sponsored by, or officially connected to **Atlassian** or **Cloudflare**, and does not claim to be an official Atlassian or Cloudflare product. See [Disclaimer & Trademarks](#disclaimer--trademarks) below.

Instead of flooding your LLM context window with hundreds of individual MCP tool schemas, `confluence-codemode-mcp` exposes **390 Confluence Cloud operations across 256 paths** behind just **two progressive-discovery tools** (`search` and `execute`).

---

## Why Code Mode?

| Metric               | Traditional One-Tool-Per-Endpoint MCP | `confluence-codemode-mcp` (Code Mode)                                   |
| -------------------- | ------------------------------------- | ----------------------------------------------------------------------- |
| Exposed MCP tools    | Hundreds of tool definitions          | **2 tools** (`search`, `execute`)                                       |
| Multi-step workflows | Multiple LLM round-trips per call     | **Single `execute` script** (CQL search -> fetch pages -> transform)    |
| Response projection  | Full page body and metadata bloat     | **Filter/aggregate in sandbox** before returning to model               |
| Credential exposure  | Often coupled to server runtime       | **Zero-secret sandbox** (`env: {}`, no `fetch`, SSRF-locked host proxy) |

## Complete Confluence Cloud OAS3 Coverage

Bundled, compacted, and schema-namespaced from official Atlassian OpenAPI 3.0 specs (`specs/manifest.json`):

| Spec ID   | Product                                               | Paths   | Endpoints | Schemas | Schema Prefix  | Tag Prefix |
| --------- | ----------------------------------------------------- | ------- | --------- | ------- | -------------- | ---------- |
| `v2`      | Confluence Cloud REST API v2 (`/wiki/api/v2`)         | 167     | 260       | 231     | _(unprefixed)_ | `[v2]`     |
| `v1`      | Confluence Cloud REST API v1 (`/wiki/rest/api` + CQL) | 89      | 130       | 170     | `V1_`          | `[v1]`     |
| **Total** | **Both specs (`v2,v1`)**                              | **256** | **390**   | **401** | —              | —          |

- All 167 v2 paths are normalized to `/wiki/api/v2/...`.
- All 89 v1 paths start with `/wiki/` (88 `/wiki/rest/api/...` and 1 `/wiki/rest/atlassian-connect/1/app/module/dynamic`).
- Nine colliding schema names (`ContentProperty`, `Icon`, `Label`, `SpaceDescription`, `SpacePermission`, `SpaceProperty`, `Task`, `User`, `Version`) are isolated with the `V1_` prefix in component definitions and internal `#/components/...` `$ref` pointers.

---

## Quick Start (`npx` & `pnx`)

Requires **Node.js `>=22.0.0`** (for Node.js `--permission` sandbox isolation and native `.env` loading). Runtime `dependencies` contain zero native C++ build scripts, so `npx` and `pnx` run without prompts.

```bash
# Run with npx
npx -y @jatkeshave/confluence-codemode-mcp --help

# Run with pnpm v12 pnx (or pnpm dlx)
pnx @jatkeshave/confluence-codemode-mcp --help
```

### Verify Confluence Connectivity (`--doctor`)

Run `--doctor` with your Confluence credentials to probe connectivity, inspect enabled endpoint counts, and print client configuration snippets:

```bash
CONFLUENCE_BASE_URL="https://your-domain.atlassian.net" \
CONFLUENCE_EMAIL="you@example.com" \
CONFLUENCE_API_TOKEN="your-atlassian-api-token" \
npx -y @jatkeshave/confluence-codemode-mcp --doctor
```

With `pnx`:

```bash
CONFLUENCE_BASE_URL="https://your-domain.atlassian.net" \
CONFLUENCE_EMAIL="you@example.com" \
CONFLUENCE_API_TOKEN="your-atlassian-api-token" \
pnx @jatkeshave/confluence-codemode-mcp --doctor
```

---

## CLI Flags & Environment Variables

### CLI Flags

| Flag                 | Default | Description                                                                                        |
| -------------------- | ------- | -------------------------------------------------------------------------------------------------- |
| `--transport <mode>` | `stdio` | Transport mode: `stdio` or `http` (`StreamableHTTPServerTransport` on `127.0.0.1:<port>/mcp`)      |
| `--port <number>`    | `3000`  | HTTP server port when `--transport http` is active                                                 |
| `--specs <list>`     | `v2,v1` | Comma-separated Confluence OpenAPI specs to load (`v2`, `v1`)                                      |
| `--read-only`        | `false` | Block mutating HTTP methods while allowing `GET`, `HEAD`, and verified safe read-only `POST` paths |
| `--env-file <path>`  | `.env`  | Load environment variables from a file if present (never throws if absent)                         |
| `--doctor`           | `false` | Validate auth against Confluence Cloud, report loaded spec stats, and exit                         |
| `--version`, `-v`    | —       | Print package version and exit                                                                     |
| `--help`, `-h`       | —       | Print CLI usage help and exit                                                                      |

### Environment Variables

| Variable                  | Required    | Default | Description                                                                                                 |
| ------------------------- | ----------- | ------- | ----------------------------------------------------------------------------------------------------------- |
| `CONFLUENCE_BASE_URL`     | Basic / PAT | —       | Confluence site URL (e.g., `https://your-domain.atlassian.net`; trailing `/wiki` is stripped automatically) |
| `CONFLUENCE_EMAIL`        | Basic       | —       | Atlassian account email for Basic authentication                                                            |
| `CONFLUENCE_API_TOKEN`    | Basic       | —       | Atlassian API token for Basic authentication                                                                |
| `CONFLUENCE_CLOUD_ID`     | OAuth       | —       | Atlassian Cloud ID for OAuth 2.0 (3LO) (`https://api.atlassian.com/ex/confluence/<cloudId>`)                |
| `CONFLUENCE_ACCESS_TOKEN` | OAuth       | —       | OAuth 2.0 (3LO) Bearer access token                                                                         |
| `CONFLUENCE_PAT`          | PAT         | —       | Bearer Personal Access Token (PAT)                                                                          |
| `CONFLUENCE_SPECS`        | No          | `v2,v1` | Comma-separated specs to expose                                                                             |
| `CONFLUENCE_READ_ONLY`    | No          | `false` | Set `true` or `1` to enforce read-only mode                                                                 |
| `CONFLUENCE_TIMEOUT_MS`   | No          | `30000` | Outbound Confluence HTTP timeout in milliseconds                                                            |
| `CONFLUENCE_MAX_RETRIES`  | No          | `2`     | Max retry attempts on HTTP `429` / `503` honoring `Retry-After`                                             |

---

## MCP Client Configuration

All clients can launch `confluence-codemode-mcp` via `npx` or `pnx`. Pass `--read-only` or `--specs v2` inside `args` whenever you want to restrict surface area.

<details>
<summary><strong>Claude Desktop</strong> (<code>claude_desktop_config.json</code>)</summary>

```json
{
  "mcpServers": {
    "confluence": {
      "command": "npx",
      "args": ["-y", "@jatkeshave/confluence-codemode-mcp"],
      "env": {
        "CONFLUENCE_BASE_URL": "https://your-domain.atlassian.net",
        "CONFLUENCE_EMAIL": "you@example.com",
        "CONFLUENCE_API_TOKEN": "your-atlassian-api-token",
        "CONFLUENCE_SPECS": "v2,v1",
        "CONFLUENCE_READ_ONLY": "false"
      }
    }
  }
}
```

Or using `pnx` (`pnpm` v12):

```json
{
  "mcpServers": {
    "confluence": {
      "command": "pnx",
      "args": ["@jatkeshave/confluence-codemode-mcp"],
      "env": {
        "CONFLUENCE_BASE_URL": "https://your-domain.atlassian.net",
        "CONFLUENCE_EMAIL": "you@example.com",
        "CONFLUENCE_API_TOKEN": "your-atlassian-api-token"
      }
    }
  }
}
```

</details>

<details>
<summary><strong>Claude Code</strong> (<code>claude mcp add</code> or <code>.mcp.json</code>)</summary>

```bash
claude mcp add confluence \
  -e CONFLUENCE_BASE_URL="https://your-domain.atlassian.net" \
  -e CONFLUENCE_EMAIL="you@example.com" \
  -e CONFLUENCE_API_TOKEN="your-atlassian-api-token" \
  -- npx -y @jatkeshave/confluence-codemode-mcp
```

With `pnx`:

```bash
claude mcp add confluence \
  -e CONFLUENCE_BASE_URL="https://your-domain.atlassian.net" \
  -e CONFLUENCE_EMAIL="you@example.com" \
  -e CONFLUENCE_API_TOKEN="your-atlassian-api-token" \
  -- pnx @jatkeshave/confluence-codemode-mcp
```

</details>

<details>
<summary><strong>Cursor</strong> (<code>~/.cursor/mcp.json</code> or <code>.cursor/mcp.json</code>)</summary>

```json
{
  "mcpServers": {
    "confluence": {
      "command": "npx",
      "args": ["-y", "@jatkeshave/confluence-codemode-mcp", "--read-only"],
      "env": {
        "CONFLUENCE_BASE_URL": "https://your-domain.atlassian.net",
        "CONFLUENCE_EMAIL": "you@example.com",
        "CONFLUENCE_API_TOKEN": "your-atlassian-api-token"
      }
    }
  }
}
```

</details>

<details>
<summary><strong>VS Code</strong> (<code>.vscode/mcp.json</code>)</summary>

```json
{
  "servers": {
    "confluence": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@jatkeshave/confluence-codemode-mcp"],
      "env": {
        "CONFLUENCE_BASE_URL": "https://your-domain.atlassian.net",
        "CONFLUENCE_EMAIL": "you@example.com",
        "CONFLUENCE_API_TOKEN": "your-atlassian-api-token"
      }
    }
  }
}
```

</details>

<details>
<summary><strong>Windsurf</strong> (<code>~/.codeium/windsurf/mcp_config.json</code>)</summary>

```json
{
  "mcpServers": {
    "confluence": {
      "command": "npx",
      "args": ["-y", "@jatkeshave/confluence-codemode-mcp"],
      "env": {
        "CONFLUENCE_BASE_URL": "https://your-domain.atlassian.net",
        "CONFLUENCE_EMAIL": "you@example.com",
        "CONFLUENCE_API_TOKEN": "your-atlassian-api-token"
      }
    }
  }
}
```

</details>

<details>
<summary><strong>Antigravity</strong> (<code>~/.gemini/antigravity/mcp_config.json</code>)</summary>

```json
{
  "mcpServers": {
    "confluence": {
      "command": "npx",
      "args": ["-y", "@jatkeshave/confluence-codemode-mcp"],
      "env": {
        "CONFLUENCE_BASE_URL": "https://your-domain.atlassian.net",
        "CONFLUENCE_EMAIL": "you@example.com",
        "CONFLUENCE_API_TOKEN": "your-atlassian-api-token",
        "CONFLUENCE_SPECS": "v2,v1"
      }
    }
  }
}
```

</details>

---

## Companion Agent Skill (`atlassian-adf`)

Confluence Cloud OpenAPI 3.0 leaves page body payloads (`storage` XHTML and `atlas_doc_format` ADF v1) untyped inside `body.value`. Embedding verbose XHTML macro and ADF rules directly inside MCP tool definitions would bloat upfront context.

Use the shared public [`atlassian-adf`](https://github.com/jatkeshave/skills/tree/main/skills/atlassian-adf) skill for **progressive, on-demand disclosure**: it covers both Jira `full.json` and Confluence `stage-0.json` ADF v1 schemas, Forge/Connect macro extension envelopes (`bodiedExtension`, `multiBodiedExtension`, `extension`, `inlineExtension`), `layoutSection` / `syncBlock` rules, and stringified `atlas_doc_format` payloads inside `body.value`.

```bash
# Install the shared skill with npx or pnx
npx skills add jatkeshave/skills@atlassian-adf
pnx skills add jatkeshave/skills@atlassian-adf
```

For `storage` XHTML pages, always close non-void tags, escape `&` as `&amp;` (or wrap code inside `<![CDATA[...]]>`), include `ac:name` on `<ac:structured-macro>` and `<ac:parameter>`, and increment `version.number` on `PUT`.

---

## Local Development Workflow

This repository uses **Vite 8 (`build.rolldownOptions` + `vite-plugin-dts`)** and **`pnpm` v12** with centralized `catalog:` pins in [`pnpm-workspace.yaml`](./pnpm-workspace.yaml).

```bash
# 1. Install dependencies with pnpm v12 (never use npm or yarn)
pnpm install

# 2. Copy the committed template into an untracked local .env file
cp .env.example .env

# 3. Fill in your Confluence credentials in .env, then verify connectivity
pnpm run doctor
```

> **Secret Hygiene:** `.env`, `.env.*` (except `.env.example`), `.dev.vars`, and `.npmrc` are ignored by `.gitignore`, rejected by `.husky/pre-commit`, checked by `pnpm run check:secrets`, and excluded from published npm packages. Never commit secret files.

### Scripts

```bash
pnpm run lint          # Biome check
pnpm run typecheck     # Strict TypeScript (tsc --noEmit)
pnpm test              # Vitest unit + MCP InMemoryTransport integration suite
pnpm run build         # Vite 8 Rolldown multi-entry build + dts + specs copy
pnpm run sync:spec     # Download and compact official Confluence Cloud v2 & v1 specs
pnpm run test:pack     # Pack .tgz, assert no .env inside, smoke-test npx & pnx
pnpm run validate:mcp  # Validate server.json against Official MCP Registry
pnpm run check:ste100  # Check AGENTS.md and skills/**/*.md against Strict ASD-STE100
pnpm run check:secrets # Verify zero tracked secret files
```

### Releasing & Publishing

Releases are automated by [`.github/workflows/release.yml`](./.github/workflows/release.yml) using Release Please, a Linux pre-publish smoke gate (`ubuntu-latest` on Node 22 and Node 24), and keyless OIDC publishing inside the `release` environment. See [`docs/CI_CD.md`](./docs/CI_CD.md) for pipeline diagrams, local `act` testing, `workflow_dispatch` re-publishing, and the manual `pnpm run release` fallback.

---

## Distribution & Publishing Channels

| Channel                   | Identifier / Config                                                             | Status / How Used                                                            |
| ------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **npm (`npx` / `pnx`)**   | `@jatkeshave/confluence-codemode-mcp` ([`package.json`](./package.json))        | Automated via `release.yml` OIDC Trusted Publishing (`--provenance`)         |
| **Official MCP Registry** | `io.github.jatkeshave/confluence-codemode-mcp` ([`server.json`](./server.json)) | Automated via `release.yml` GitHub OIDC (`mcp-registry.ts`)                  |
| **Smithery**              | [`smithery.yaml`](./smithery.yaml)                                              | Hosted/local `npx` `stdio` config schema for Smithery discovery              |
| **Glama**                 | [`glama.json`](./glama.json)                                                    | Repository ownership metadata for Glama MCP directory                        |
| **Docker**                | [`Dockerfile`](./Dockerfile)                                                    | Digest-pinned multi-stage `node:22-slim` image built and Trivy-scanned in CI |
| **Cloudflare Workers**    | [`wrangler.jsonc`](./wrangler.jsonc) / `src/worker.ts`                          | Remote Streamable HTTP (`/mcp`) with `DynamicWorkerExecutor`                 |

---

## Cloudflare Workers Deployment

Deploy `confluence-codemode-mcp` remotely over Streamable HTTP (`/mcp`) using `src/worker.ts`, `wrangler.jsonc`, and `DynamicWorkerExecutor`:

```bash
# Local dev secrets (gitignored, never committed)
cat <<'EOF' > .dev.vars
CONFLUENCE_BASE_URL=https://your-domain.atlassian.net
CONFLUENCE_EMAIL=you@example.com
CONFLUENCE_API_TOKEN=your-atlassian-api-token
EOF

pnpm exec wrangler dev

# Production deploy + Worker secrets
pnpm exec wrangler secret put CONFLUENCE_BASE_URL
pnpm exec wrangler secret put CONFLUENCE_EMAIL
pnpm exec wrangler secret put CONFLUENCE_API_TOKEN
pnpm exec wrangler deploy
```

See the [Cloudflare Workers Deployment wiki page](https://github.com/jatkeshave/confluence-codemode-mcp/wiki/Cloudflare-Workers-Deployment) for OAuth/PAT configuration and Workers Paid plan requirements.

---

## Security & Architecture Highlights

- **Node 22+ `--permission` Sandbox (`NodeSandboxExecutor`)**: Untrusted Code Mode scripts execute in a child process with `env: {}`, restricted read-only FS scope, zero write/child-process/worker permissions, heap cap, `fetch`/`WebSocket` removed, and a fresh `vm.createContext` compartment killed via `SIGKILL` on timeout.
- **SSRF Origin Locking & `/wiki` Normalization**: `createConfluenceRequester` locks requests to the configured origin (including `/ex/confluence/<cloudId>` for OAuth 3LO) and rejects absolute URLs, `//`, backslashes, control characters, and `..` traversal. Trailing `/wiki` segments are stripped from `CONFLUENCE_BASE_URL` so callers always pass `/wiki/api/v2/...` or `/wiki/rest/api/...` without `/wiki/wiki/...`.
- **Safe Read-Only Mode (`--read-only` / `CONFLUENCE_READ_ONLY=true`)**: Blocks all mutating methods (`PUT`, `PATCH`, `DELETE`, mutating `POST`) while allowing `GET`, `HEAD`, and verified `read:*`-scoped `POST` endpoints (`convert-ids-to-types`, `users-bulk`, `check-access-by-email`, `content/{id}/permission/check`, and async `contentbody/convert` endpoints).
- **Removed-Endpoint Enforcement**: Blocks the removed synchronous `POST /wiki/rest/api/contentbody/convert/{to}` path before network I/O with replacement guidance pointing to `POST /wiki/rest/api/contentbody/convert/async/{to}` and `GET /wiki/rest/api/contentbody/convert/async/{id}`.
- **MCP `stdio` Purity**: All server diagnostics write strictly to `stderr` so JSON-RPC frames on `stdout` stay uncorrupted.

---

## Documentation Wiki

Full guides live in [`wiki/`](./wiki) and mirror automatically to the [GitHub Wiki](https://github.com/jatkeshave/confluence-codemode-mcp/wiki):

- [Architecture and Code Mode](https://github.com/jatkeshave/confluence-codemode-mcp/wiki/Architecture-and-Code-Mode)
- [Authentication Guide](https://github.com/jatkeshave/confluence-codemode-mcp/wiki/Authentication-Guide)
- [Client Setup Guides](https://github.com/jatkeshave/confluence-codemode-mcp/wiki/Client-Setup-Guides)
- [Cloudflare Workers Deployment](https://github.com/jatkeshave/confluence-codemode-mcp/wiki/Cloudflare-Workers-Deployment)
- [Code Mode Recipes](https://github.com/jatkeshave/confluence-codemode-mcp/wiki/Code-Mode-Recipes)
- [Security and Sandboxing](https://github.com/jatkeshave/confluence-codemode-mcp/wiki/Security-and-Sandboxing)
- [Contributing and Releasing](https://github.com/jatkeshave/confluence-codemode-mcp/wiki/Contributing-and-Releasing)
- [Shared `atlassian-adf` Skill](https://github.com/jatkeshave/skills/tree/main/skills/atlassian-adf)

## Disclaimer & Trademarks

- **No Affiliation or Endorsement:** `confluence-codemode-mcp` (`@jatkeshave/confluence-codemode-mcp`) is an **unofficial, independent, community-maintained open-source project**. It is **not** created by, maintained by, affiliated with, associated with, authorized by, endorsed by, sponsored by, or in any way officially connected with **Atlassian Pty Ltd**, **Atlassian Corporation**, **Cloudflare, Inc.**, or any of their subsidiaries or affiliates. This project does **not** claim to be an official Atlassian or Cloudflare product or service.
- **Trademarks:** "Atlassian", "Confluence", "Confluence Cloud", and "Atlassian Document Format (ADF)" are trademarks or registered trademarks of Atlassian Pty Ltd / Atlassian Corporation. "Cloudflare" and "Cloudflare Workers" are trademarks or registered trademarks of Cloudflare, Inc. All product names, trademarks, and registered trademarks are the property of their respective owners and are used solely for nominative identification to describe API compatibility and interoperability.
- **Public APIs, OpenAPI Specifications & Schemas:** This server interoperates strictly with publicly documented Confluence Cloud REST APIs using credentials supplied directly by the user. All rights in upstream Atlassian OpenAPI specifications remain with their respective owners, and Atlassian makes no representation regarding the accuracy, completeness, or currency of bundled derivatives.
- **User Responsibility & Terms of Service:** You are solely responsible for safeguarding your own Atlassian credentials (API tokens, OAuth tokens, PATs), configuring appropriate permissions (including `--read-only` / `CONFLUENCE_READ_ONLY=true` where needed), respecting API rate limits, and ensuring your usage complies with Atlassian's Cloud Terms of Service, Developer Terms, and Acceptable Use Policy.
- **No Warranty:** This software is provided "as is", without warranty of any kind, express or implied, under the [MIT License](./LICENSE). The maintainers are not liable for any data modification, loss, service disruption, or third-party account actions resulting from its use.

## License

[MIT](./LICENSE) © 2026 `jatkeshave`

---

> **Disclaimer:** `confluence-codemode-mcp` is an unofficial, independent open-source project and is **not** affiliated with, endorsed by, sponsored by, or an official product of Atlassian or Cloudflare. All trademarks belong to their respective owners.
