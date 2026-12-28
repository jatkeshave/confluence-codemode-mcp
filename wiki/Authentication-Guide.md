# Authentication Guide

`confluence-codemode-mcp` supports three authentication modes for Confluence Cloud and keeps credentials strictly on the host side of the sandbox boundary.

## Precedence Order

`parseConfluenceConfig()` in `src/confluence/config.ts` selects authentication in this order:

1. **Basic Auth** (selected when `CONFLUENCE_EMAIL` or `CONFLUENCE_API_TOKEN` is set)
2. **OAuth 2.0 (3LO)** (selected when `CONFLUENCE_CLOUD_ID` is set)
3. **Bearer Personal Access Token (PAT)** (selected when `CONFLUENCE_PAT` or `CONFLUENCE_ACCESS_TOKEN` is set without `CONFLUENCE_CLOUD_ID`)

## Mode 1: Confluence Cloud API Token (Basic Auth, Recommended)

Generate an Atlassian API token at <https://id.atlassian.com/manage-profile/security/api-tokens>.

```env
CONFLUENCE_BASE_URL=https://your-domain.atlassian.net
CONFLUENCE_EMAIL=you@example.com
CONFLUENCE_API_TOKEN=ATATT3x...
```

Header sent on host requests: `Authorization: Basic base64("<email>:<apiToken>")`.

## Mode 2: Atlassian OAuth 2.0 (3LO)

Use OAuth 2.0 when authenticating with an Atlassian Cloud ID and scoped Bearer access token:

```env
CONFLUENCE_CLOUD_ID=11111111-2222-3333-4444-555555555555
CONFLUENCE_ACCESS_TOKEN=eyJhbGciOi...
```

- Resolves the locked origin to `https://api.atlassian.com/ex/confluence/<CONFLUENCE_CLOUD_ID>`.
- Sends `Authorization: Bearer <CONFLUENCE_ACCESS_TOKEN>`.
- `CONFLUENCE_CLOUD_ID` is validated to contain only `[A-Za-z0-9._-]` with no `..` segments.
- Requests keep the `/wiki` prefix on OAuth 3LO too (`.../wiki/api/v2/...` and `.../wiki/rest/api/...`).

## Mode 3: Bearer Personal Access Token (PAT)

```env
CONFLUENCE_BASE_URL=https://your-domain.atlassian.net
CONFLUENCE_PAT=your-personal-access-token
```

Header sent on host requests: `Authorization: Bearer <CONFLUENCE_PAT>`.

## URL Validation & `/wiki` Normalization

`CONFLUENCE_BASE_URL` is validated via Zod and normalized before requests execute:

- Must use `https://` (`http://` is permitted **only** for `localhost` or `127.0.0.1` local test mocks).
- Must not include query parameters (`?`), hash fragments (`#`), or embedded `username:password@` credentials.
- Trailing slashes and trailing `/wiki` segments are stripped automatically so callers using `/wiki/api/v2/...` or `/wiki/rest/api/...` never produce `/wiki/wiki/...`.
- Secret values (`CONFLUENCE_EMAIL`, `CONFLUENCE_API_TOKEN`, `CONFLUENCE_ACCESS_TOKEN`, `CONFLUENCE_PAT`) must not contain newline characters (`\r` or `\n`).

## Local `.env` Development & Safe Fallback

For local development inside this repository:

```bash
cp .env.example .env
```

- `loadEnvIfPresent()` checks `existsSync(targetPath)` before calling Node's native `process.loadEnvFile(targetPath)`.
- When invoked via `npx` or `pnx` from any directory without a `.env` file, `loadEnvIfPresent()` returns `false` cleanly without throwing `ENOENT`.
- Existing `process.env` variables (such as MCP client `env` blocks) always take precedence over `.env`.
- `.env`, `.env.*` (except `.env.example`), and `.dev.vars` are gitignored, blocked by `.husky/pre-commit`, and omitted from npm tarballs.

## Verifying Credentials with `--doctor`

Run `--doctor` to test connectivity, verify resolved origin routing, and inspect enabled spec counts:

```bash
pnpm run doctor
# or without cloning:
CONFLUENCE_BASE_URL="https://your-domain.atlassian.net" \
CONFLUENCE_EMAIL="you@example.com" \
CONFLUENCE_API_TOKEN="ATATT3x..." \
npx -y @jatkeshave/confluence-codemode-mcp --doctor
```
