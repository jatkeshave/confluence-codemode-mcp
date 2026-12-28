# `confluence-codemode-mcp` Wiki

Welcome to the documentation wiki for **`confluence-codemode-mcp`** — an **unofficial**, community-maintained Confluence Cloud OpenAPI 3.0 MCP server (REST v2 & v1) powered by Cloudflare Code Mode (`@cloudflare/codemode`).

> **Disclaimer:** This is an independent open-source project. It is **not** created by, affiliated with, endorsed by, or sponsored by Atlassian or Cloudflare, and does not claim to be an official Atlassian or Cloudflare product.

## Overview

Traditional Confluence MCP servers either wrap a small subset of endpoints or register hundreds of individual tools into context upfront. `confluence-codemode-mcp` uses `openApiMcpServer()` from `@cloudflare/codemode/mcp` to expose **390 Confluence Cloud endpoints across 256 paths (401 schemas)** through two tools:

- **`search`**: Executes sandboxed JavaScript with `await codemode.spec()` to inspect paths, operations, parameters, and schemas on demand.
- **`execute`**: Executes sandboxed JavaScript with `await codemode.spec()` and `await codemode.request(...)` to run multi-step CQL searches, cursor pagination, and mutations via the host-side proxy.

## Spec Coverage (`specs/manifest.json`)

| Spec ID   | Paths   | Endpoints | Schemas | Schema Prefix  | Tag Prefix |
| --------- | ------- | --------- | ------- | -------------- | ---------- |
| `v2`      | 167     | 260       | 231     | _(unprefixed)_ | `[v2]`     |
| `v1`      | 89      | 130       | 170     | `V1_`          | `[v1]`     |
| **Total** | **256** | **390**   | **401** | —              | —          |

## Quick Links

- [Architecture and Code Mode](Architecture-and-Code-Mode) — Two-tool Code Mode loop, Vite 8 + `pnpm` v12 workspace stack, and OAS3 spec namespacing
- [Authentication Guide](Authentication-Guide) — Basic Auth, OAuth 2.0 (3LO), Bearer PAT, `/wiki` normalization, `.env` safety, and `--doctor`
- [Client Setup Guides](Client-Setup-Guides) — `npx` and `pnx` configs for Claude Desktop, Claude Code, Cursor, VS Code, Windsurf, and Antigravity
- [Cloudflare Workers Deployment](Cloudflare-Workers-Deployment) — `DynamicWorkerExecutor`, `wrangler.jsonc`, `.dev.vars`, and remote `/mcp` Streamable HTTP
- [Code Mode Recipes](Code-Mode-Recipes) — Practical `search` and `execute` snippets for CQL (`GET /wiki/rest/api/search`), cursor pagination, `storage`, ADF v1, and async conversion
- [Security and Sandboxing](Security-and-Sandboxing) — Node 22+ `--permission` isolation, SSRF origin lock, and `--read-only` allowlist
- [Contributing and Releasing](Contributing-and-Releasing) — Local dev workflow, quality gate, Release Please, and keyless OIDC CI/CD ([`docs/CI_CD.md`](https://github.com/jatkeshave/confluence-codemode-mcp/blob/main/docs/CI_CD.md))
- [Shared `atlassian-adf` Skill](https://github.com/jatkeshave/skills/tree/main/skills/atlassian-adf) — Jira `full.json` and Confluence `stage-0.json` ADF v1 schemas, Forge/Connect macro extension envelopes, and stringified `atlas_doc_format`

## Disclaimer & Trademarks

`confluence-codemode-mcp` (`@jatkeshave/confluence-codemode-mcp`) is an **unofficial, independent, community-maintained open-source project**. It is **not** created by, maintained by, affiliated with, authorized by, endorsed by, sponsored by, or officially connected to **Atlassian Pty Ltd**, **Atlassian Corporation**, or **Cloudflare, Inc.**, and does **not** claim to be an official Atlassian or Cloudflare product. All trademarks belong to their respective owners and are used solely to describe API compatibility.

This software is provided "as is" under the [MIT License](https://github.com/jatkeshave/confluence-codemode-mcp/blob/main/LICENSE). See the full [Disclaimer & Trademarks](https://github.com/jatkeshave/confluence-codemode-mcp#disclaimer--trademarks) section in the README.
