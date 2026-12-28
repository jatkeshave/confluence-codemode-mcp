---
name: confluence-codemode-content
description: "Use when writing Confluence Cloud storage XHTML or ADF v1 payloads, fixing 400 content errors, using stage-0 nodes, or building CQL queries."
metadata:
  version: "0.1.0"
  adf_format_version: "1"
  representations: "storage,atlas_doc_format"
---

# Confluence Code Mode Content

Confluence Cloud pages accept two primary body formats: `storage` XHTML and `atlas_doc_format` (ADF v1).

Read the current page before you send a `PUT` update.
Check every payload with `content-cli.mjs` before you send it to Confluence.

## CLI

Run [content-cli.mjs](./scripts/content-cli.mjs) with Node.js to check ADF JSON or storage XHTML locally.

```bash
node <skill-dir>/scripts/content-cli.mjs validate-adf payload.json --json
node <skill-dir>/scripts/content-cli.mjs validate-adf payload.json --check-jira-compat
node <skill-dir>/scripts/content-cli.mjs validate-storage page.html --json
```

Use `--check-jira-compat` to flag Confluence-only `stage-0` ADF nodes before reuse in Jira Cloud REST v3.

## Representation Choice

| Format | REST API Field | Best Use |
|---|---|---|
| `storage` | `representation: "storage"` | Macros (`ac:structured-macro`), `ri:*` links, legacy pages |
| `atlas_doc_format` | `representation: "atlas_doc_format"` | Structured JSON documents, modern editor layouts |

In REST v2, send `body.value` as a string for both formats.
For `atlas_doc_format`, serialize the ADF object with `JSON.stringify(doc)`.

## Key Endpoints

| Surface | Method and Path | Notes |
|---|---|---|
| Get page | `GET /wiki/api/v2/pages/{id}` | Add `?body-format=storage` or `atlas_doc_format` |
| Create page | `POST /wiki/api/v2/pages` | Send `spaceId`, `title`, and `body` |
| Update page | `PUT /wiki/api/v2/pages/{id}` | Increment `version.number` by 1 |
| CQL search | `GET /wiki/rest/api/search` | Pass `cql` query string and `limit` |
| Convert body | `POST /wiki/rest/api/contentbody/convert/async/{to}` | Start async conversion, then poll `{id}` |

## Top Traps

- Never send an update without `version.number + 1`.
- Never send unescaped `&` outside XML entities or `<![CDATA[...]]>` in `storage` XHTML.
- Never omit `ac:name` on `<ac:structured-macro>` or `<ac:parameter>`.
- Never write empty `text: ""` in ADF v1.
- Never combine `code` mark with `strong`, `em`, `strike`, `underline`, `subsup`, or `textColor`.
- Never put marks inside `codeBlock`.
- Put `nestedExpand` inside table cells, not `expand`.
- Do not send Confluence `stage-0` nodes (`layoutSection`, `bodiedExtension`, `syncBlock`) to Jira Cloud REST v3.
- Do not guess `accountId` values for mentions.

## Checks Before Write

1. Get the existing page and read `version.number`.
2. Build the new `storage` XHTML string or ADF v1 JSON object.
3. Run `content-cli.mjs` on the payload.
4. Fix every reported error.
5. Send `PUT /wiki/api/v2/pages/{id}` with the incremented `version.number`.

## References

- [Storage XHTML Guide](./references/storage-xhtml.md): XML rules, macros, `ri:*` links, CDATA, and safe updates.
- [Confluence ADF v1 Guide](./references/adf-confluence.md): ADF traps, `stage-0` nodes, and Jira v3 differences.
- [CQL Search Guide](./references/cql-search.md): Fields, operators, functions, quoting, and cursor pagination.
