# Security and Sandboxing

Running arbitrary LLM-generated JavaScript against a Confluence API server introduces three primary risks: credential exfiltration, arbitrary outbound network calls (SSRF), and unintended write mutations. `confluence-codemode-mcp` isolates all three layers.

## 1. Zero-Secret Code Execution Sandbox

### Local CLI (`NodeSandboxExecutor`)

`src/executors/node-sandbox-executor.ts` and `src/executors/sandbox-runner.ts` execute untrusted scripts in a dedicated Node.js subprocess:

- **Node.js 22+ Permission Model**: Spawned with `--permission`, minimal `--allow-fs-read` limited only to loading the runner itself, and **zero** filesystem write, child-process, or worker-thread permissions.
- **Empty Environment (`env: {}`)**: Host variables (`CONFLUENCE_API_TOKEN`, `CONFLUENCE_ACCESS_TOKEN`, `CONFLUENCE_PAT`, `HOME`, etc.) are stripped before child creation.
- **Network APIs Removed**: `globalThis.fetch` and `globalThis.WebSocket` are deleted inside the runner.
- **Isolated `vm.createContext` Compartment**: Guest code sees only standard JavaScript built-ins, captured `console` (`log`/`warn`/`error`), and IPC-proxied provider callables (`codemode.*`). `process`, `require`, `import()`, `fs`, `net`, and `http` are absent.
- **Resource & Timeout Bounds**: Enforces `--max-old-space-size` and terminates runaway loops (such as `while (true) {}`) via `SIGKILL` after `timeoutMs` (default `30_000` ms).

### Cloudflare Workers (`DynamicWorkerExecutor`)

When deployed via `src/worker.ts`, `@cloudflare/codemode`'s `DynamicWorkerExecutor` runs untrusted code in an ephemeral V8 isolate with `globalOutbound: null`, preventing direct network connections from isolate code.

## 2. SSRF Origin Locking & `/wiki` Normalization

`createConfluenceRequester` (`src/confluence/client.ts`) validates every `codemode.request({ path })` argument before invoking `fetch`:

- Rejects empty strings, ASCII control characters, `#`, backslashes (`\`), and `%5c`.
- Rejects scheme-qualified URLs (`http://`, `https://`, `file://`, etc.), protocol-relative URLs (`//`), and paths not starting with `/`.
- Percent-decodes each segment and blocks `.`, `..`, and nested `/` or `\` segments so path traversal cannot escape `resolveConfluenceOrigin(config.auth)`.
- Preserves the `/ex/confluence/<cloudId>` path prefix for OAuth 2.0 (3LO) while stripping trailing `/` and trailing `/wiki` segments from `CONFLUENCE_BASE_URL` so callers always use `/wiki/api/v2/...` and `/wiki/rest/api/...` without `/wiki/wiki/...`.

## 3. Read-Only Mode (`--read-only` / `CONFLUENCE_READ_ONLY=true`) & Deprecated-Endpoint Guard

The removed synchronous conversion endpoint `POST /wiki/rest/api/contentbody/convert/{to}` is blocked in **all** modes before network I/O with replacement guidance pointing to `POST /wiki/rest/api/contentbody/convert/async/{to}` and `GET /wiki/rest/api/contentbody/convert/async/{id}`, and stripped from the compacted OpenAPI specs returned by `search`.

When read-only mode is enabled:

- `GET` and `HEAD` requests are allowed (including CQL search via `GET /wiki/rest/api/search`).
- `PUT`, `PATCH`, `DELETE`, and mutating `POST` requests are rejected before network I/O.
- Six audited `read:*`-scoped `POST` endpoints are explicitly allowlisted via `SAFE_READ_ONLY_POST_PATHS` and `SAFE_READ_ONLY_POST_PATTERNS`:
  - `POST /wiki/api/v2/content/convert-ids-to-types`
  - `POST /wiki/api/v2/users-bulk`
  - `POST /wiki/api/v2/user/access/check-access-by-email`
  - `POST /wiki/rest/api/content/{id}/permission/check`
  - `POST /wiki/rest/api/contentbody/convert/async/{to}`
  - `POST /wiki/rest/api/contentbody/convert/async/bulk/tasks`

Write/admin `POST` endpoints (`admin-key`, `invite-by-email`, `atlassian-connect/1/app/module/dynamic`, `space-permissions/transition/combinations`) remain blocked in read-only mode.

## 4. `stdio` Transport Purity & Package Hygiene

- **Stdout Guard**: MCP `stdio` frames travel over `stdout`; all server logs and errors write exclusively to `stderr`.
- **Tarball Allowlist**: `package.json#files` (`["dist", "server.json", "README.md", "LICENSE"]`) guarantees local `.env` or `.dev.vars` files are never packed into npm releases (`scripts/smoke-pack.ts` asserts `.env` absence on every CI run).
- **Pre-Commit Hook**: `.husky/pre-commit` aborts any commit with staged `.env`, `.env.*` (other than `.env.example`), `.dev.vars`, or `.npmrc` files.
