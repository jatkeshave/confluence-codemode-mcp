/**
 * Concise Code Mode instructions embedded in the MCP `execute` tool description.
 */
export const CONFLUENCE_CODEMODE_INSTRUCTIONS = [
  "Confluence Cloud REST API Guidelines:",
  "- Namespaces: REST v2 is primary (`/wiki/api/v2/...`, tag `[v2]`); REST v1 covers CQL search and legacy gaps (`/wiki/rest/api/...`, tag `[v1]`). Prefer v2 endpoints and avoid deprecated operations (`op.deprecated === true` in `codemode.spec()`).",
  "- CQL Search: Use `GET /wiki/rest/api/search` with `cql` query parameter (e.g., `type=page AND space=ENG`), `limit`, and `cursor`. Always narrow queries and project returned fields to stay within response budgets.",
  '- Body Formats: Confluence pages use `representation`: `"storage"` (XHTML), `"atlas_doc_format"` (ADF v1 JSON stringified in v2 `body.value`), or `"wiki"` markup. Unlike Jira v3, Confluence ADF accepts Confluence-only `stage-0` nodes such as `layoutSection`, `bodiedExtension`, and `syncBlock`.',
  "- Pagination: v2 endpoints use cursor pagination (`limit`, `cursor`, follow `_links.next`). v1 endpoints use `start`/`limit` or `cursor` depending on the endpoint.",
  "- Paths & Safety: Pass relative `/wiki/...` paths only (never duplicate `/wiki/wiki/...`). Read-only mode blocks mutating requests while allowing `GET`, `HEAD`, and verified safe read-only `POST` endpoints (e.g., `/wiki/api/v2/content/convert-ids-to-types`, `/wiki/api/v2/users-bulk`, `/wiki/rest/api/contentbody/convert/async/{to}` — sync `/convert/{to}` is removed). Chain multi-step calls in one `execute` script and summarize results.",
].join("\n");
