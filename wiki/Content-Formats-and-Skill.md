# Content Formats and Skill

Confluence Cloud REST v2 stores page and comment bodies inside `body.representation` and `body.value` (a string for both formats). Because OpenAPI 3.0 leaves these payload bodies untyped, `confluence-codemode-mcp` provides the companion skill [`confluence-codemode-content`](https://github.com/jatkeshave/confluence-codemode-mcp/blob/main/skills/confluence-codemode-content/SKILL.md) for on-demand guidance.

## Progressive Disclosure

Instead of embedding verbose XHTML macro rules and ADF v1 JSON Schema rules in upfront MCP tool definitions, agents load `confluence-codemode-content` only when authoring, validating, or converting Confluence page content or writing CQL queries.

## Companion Skill Coverage

| File                           | Contents                                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `SKILL.md`                     | Representation choice (`storage` vs. `atlas_doc_format`), key REST v2/v1 endpoints, top traps, pre-write checklist |
| `references/storage-xhtml.md`  | Strict XHTML rules, `ac:`/`ri:` namespaces, `code`/`info`/`expand`/`status`/`toc` macros, CDATA, safe update loop  |
| `references/adf-confluence.md` | ADF v1 structure, Confluence-only `stage-0` nodes vs. Jira Cloud REST v3, core ADF traps                           |
| `references/cql-search.md`     | `GET /wiki/rest/api/search`, fields, operators, functions, quoting, and cursor pagination                          |
| `scripts/content-cli.mjs`      | Zero-dependency bundled CLI built via `pnpm run build:skill` (`vite.skill.config.ts`)                              |

## Confluence ADF v1 vs. Jira Cloud REST v3

| Feature                                                 | Confluence Cloud                     | Jira Cloud REST v3                         |
| ------------------------------------------------------- | ------------------------------------ | ------------------------------------------ |
| REST API body wrapper                                   | Stringified JSON inside `body.value` | Raw JSON object in `description` or `body` |
| `layoutSection` / `layoutColumn`                        | Supported (`stage-0`)                | Often rejected                             |
| `bodiedExtension` / `multiBodiedExtension`              | Supported (`stage-0`)                | Not supported                              |
| `extension` / `inlineExtension`                         | Supported (`stage-0`)                | Not supported                              |
| `syncBlock` / `bodiedSyncBlock`                         | Supported (`stage-0`)                | Not supported                              |
| `panel`, `table`, `codeBlock`, `expand`, `nestedExpand` | Supported                            | Supported                                  |

## Standalone Validator CLI (`content-cli.mjs`)

Run the bundled CLI with Node.js `>=22.0.0` (no extra runtime packages required):

```bash
# Validate Confluence ADF v1 JSON (optional --check-jira-compat flags stage-0 nodes)
node <skill-dir>/scripts/content-cli.mjs validate-adf payload.json --json
node <skill-dir>/scripts/content-cli.mjs validate-adf payload.json --check-jira-compat

# Validate Confluence storage XHTML (balanced tags, CDATA, unescaped &, ac:name, no <script>)
node <skill-dir>/scripts/content-cli.mjs validate-storage page.html --json
```

All skill Markdown files follow Strict ASD-STE100 and are verified in CI via `pnpm run check:ste100`. Rebuild the standalone bundle after editing `scripts/content/*.ts` with `pnpm run build:skill` (CI checks `git diff --exit-code skills/confluence-codemode-content/scripts/content-cli.mjs`).
