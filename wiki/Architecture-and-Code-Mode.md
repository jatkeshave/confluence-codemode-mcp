# Architecture and Code Mode

`confluence-codemode-mcp` bridges Model Context Protocol clients with the Confluence Cloud REST v2 and v1 APIs while keeping upfront tool definitions compact.

## Request & Sandbox Flow

```mermaid
flowchart LR
    Client["MCP Client (Claude, Cursor, VS Code, Windsurf, Antigravity)"]
    Transport["Transport (stdio / Streamable HTTP / Workers /mcp)"]
    MCP["@cloudflare/codemode/mcp (search + execute)"]
    Sandbox["Zero-Secret Sandbox (Node --permission VM or DynamicWorkerExecutor)"]
    HostProxy["Host Confluence Proxy (Auth, SSRF Origin Lock, Read-Only Guard, 429 Retry)"]
    Confluence["Confluence Cloud APIs (/wiki/api/v2, /wiki/rest/api)"]

    Client <-->|"2 tools"| Transport
    Transport --> MCP
    MCP -->|"search / execute"| Sandbox
    Sandbox -->|"codemode.request(opts)"| HostProxy
    HostProxy --> Confluence
```

## Progressive Discovery (`search` + `execute`)

Instead of registering 390 individual JSON tool schemas into the system prompt, `openApiMcpServer()` registers two tools:

1. **`search({ code })`**
   Runs an async JavaScript arrow function where `await codemode.spec()` exposes the merged OpenAPI 3.0 document with local `#/components/...` `$ref` pointers resolved on demand (circular references stay safe without crashing resolution).
2. **`execute({ code })`**
   Runs an async JavaScript arrow function with both `await codemode.spec()` and `await codemode.request({ method, path, query, body, contentType, rawBody })`. The sandbox holds no credentials; `codemode.request()` crosses IPC or Workers RPC to the trusted host requester.

### Progressive Companion Skill for Untyped Body Fields

Confluence Cloud OpenAPI 3.0 leaves page and comment bodies untyped inside `body.value`. The companion skill [`confluence-codemode-content`](Content-Formats-and-Skill) (`skills/confluence-codemode-content/SKILL.md`) provides on-demand rules for `storage` XHTML, `atlas_doc_format` (ADF v1 including Confluence `stage-0` nodes), and CQL queries alongside a zero-dependency validator CLI (`node <skill-dir>/scripts/content-cli.mjs`).

## Multi-Spec OAS3 Compaction & Namespacing

`scripts/sync-spec.ts` downloads both official Confluence Cloud OpenAPI 3.0 specifications, normalizes paths to `/wiki/api/v2/...` and `/wiki/rest/api/...`, compacts them via `compactAndNamespaceSpec`, and writes them to `specs/` (copied into `dist/specs/` during `vite build`):

| Spec ID | Endpoints | Paths   | Schemas | Compacted Size  | Schema Prefix | Tag Prefix |
| ------- | --------- | ------- | ------- | --------------- | ------------- | ---------- |
| `v2`    | 260       | 167     | 231     | 675,447 B       | _(none)_      | `[v2]`     |
| `v1`    | 130       | 89      | 170     | 338,892 B       | `V1_`         | `[v1]`     |
| **All** | **390**   | **256** | **401** | **1,014,339 B** | —             | —          |

### Why Namespacing Matters

Both v2 and v1 define nine component schemas with identical names: `ContentProperty`, `Icon`, `Label`, `SpaceDescription`, `SpacePermission`, `SpaceProperty`, `Task`, `User`, and `Version`. `compactAndNamespaceSpec` prefixes v1 component definitions and internal `#/components/...` `$ref` targets with `V1_` before `mergeConfluenceSpecs` combines both documents, yielding zero path collisions and zero schema collisions.

It also strips `x-atlassian-*`, `x-experimental`, and `webhooks` metadata and truncates descriptions over 400 characters at word boundaries while preserving circular `$ref` pointers.

## Build & Workspace Stack

- **Bundler**: **Vite 8** (`build.lib` + `build.rolldownOptions` + `vite-plugin-dts`) emitting `dist/index.js`, `dist/cli.js`, `dist/sandbox-runner.js`, `.d.ts` declarations, and `dist/specs/*.json`.
- **Skill CLI Bundle**: **Vite 8** (`vite.skill.config.ts`) compiling `scripts/content/content-cli.ts` into `skills/confluence-codemode-content/scripts/content-cli.mjs` with zero external runtime dependencies.
- **Package Manager**: **`pnpm` v12** configured in `pnpm-workspace.yaml` using camelCase keys and `catalog:` version pinning.
- **Runtime Dependencies**: `@cfworker/json-schema`, `@cloudflare/codemode`, `@modelcontextprotocol/sdk`, and `zod` — zero native C++ addons or postinstall build scripts, so `npx` and `pnx` execute cleanly without prompts.
