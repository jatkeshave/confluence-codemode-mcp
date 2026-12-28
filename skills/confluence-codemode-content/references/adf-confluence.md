# Confluence ADF v1 Guide

Confluence Cloud supports `atlas_doc_format` (ADF v1) in REST v2 page and comment bodies.
The root object requires `version: 1`, `type: "doc"`, and a `content` array.

```json
{
  "version": 1,
  "type": "doc",
  "content": [
    {
      "type": "paragraph",
      "content": [{ "type": "text", "text": "Hello Confluence." }]
    }
  ]
}
```

In Confluence REST v2 requests, send the JSON string inside `body.value`.

```json
{
  "spaceId": "10001",
  "status": "current",
  "title": "Design Spec",
  "body": {
    "representation": "atlas_doc_format",
    "value": "{\"version\":1,\"type\":\"doc\",\"content\":[]}"
  }
}
```

## Confluence vs. Jira Cloud REST v3

Confluence accepts `stage-0` ADF nodes that Jira Cloud REST v3 can reject.
Check this table before you share ADF payloads between Confluence and Jira.

| Feature                                    | Confluence Cloud                 | Jira Cloud REST v3                         |
| ------------------------------------------ | -------------------------------- | ------------------------------------------ |
| Body wrapper                               | Stringified JSON in `body.value` | Raw JSON object in `description` or `body` |
| `layoutSection` / `layoutColumn`           | Supported (`stage-0`)            | Often rejected                             |
| `bodiedExtension` / `multiBodiedExtension` | Supported (`stage-0`)            | Not supported                              |
| `extension` / `inlineExtension`            | Supported (`stage-0`)            | Not supported                              |
| `syncBlock` / `bodiedSyncBlock`            | Supported (`stage-0`)            | Not supported                              |
| `panel`, `table`, `codeBlock`, `expand`    | Supported                        | Supported                                  |
| `nestedExpand` inside table cell           | Supported                        | Supported                                  |

Run `node <skill-dir>/scripts/content-cli.mjs validate-adf payload.json --check-jira-compat` to detect Confluence-only nodes.

## Confluence-Only `stage-0` Nodes

### Multi-Column Layout (`layoutSection`)

```json
{
  "type": "layoutSection",
  "content": [
    {
      "type": "layoutColumn",
      "attrs": { "width": 50 },
      "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Left column." }] }]
    },
    {
      "type": "layoutColumn",
      "attrs": { "width": 50 },
      "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Right column." }] }]
    }
  ]
}
```

Set `width` values so that columns in one `layoutSection` sum to `100`.

### Extensions (`bodiedExtension`, `extension`, `inlineExtension`)

Use extensions for Confluence macros and Connect or Forge apps inside ADF.
Preserve existing `attrs.extensionType`, `attrs.extensionKey`, and `attrs.parameters` during updates.

```json
{
  "type": "bodiedExtension",
  "attrs": {
    "extensionType": "com.atlassian.confluence.macro.core",
    "extensionKey": "details",
    "parameters": { "macroParams": {} }
  },
  "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Macro body." }] }]
}
```

### Synced Blocks (`syncBlock`, `bodiedSyncBlock`)

Confluence uses `syncBlock` and `bodiedSyncBlock` to embed reusable content across pages.
Do not strip these nodes during read-modify-write updates unless the user requests deletion.
Do not copy `syncBlock` or `bodiedSyncBlock` into Jira issue fields.

## Core ADF v1 Rules

- Never write `text: ""`. Use an empty `{ "type": "paragraph" }` block.
- Never combine the `code` mark with `strong`, `em`, `strike`, `underline`, `subsup`, or `textColor`.
- Never put marks on `codeBlock` or on text nodes inside `codeBlock`.
- Wrap inline nodes inside `listItem`, `tableCell`, and `tableHeader` in a `paragraph`.
- Use `nestedExpand` inside `tableCell` and `tableHeader`, not `expand`.
- Set `date.attrs.timestamp` to a UTC epoch millisecond string, such as `"1797724800000"`.
- Set `status.attrs.color` to `neutral`, `purple`, `blue`, `red`, `yellow`, or `green`.
- Set `mention.attrs.id` to a real Atlassian `accountId` string.

## Converting Between Formats

Use `POST /wiki/rest/api/contentbody/convert/async/{to}` to start a conversion between `storage` and `atlas_doc_format`.
Then call `GET /wiki/rest/api/contentbody/convert/async/{id}` to read the result.
Do not use removed sync path `POST /wiki/rest/api/contentbody/convert/{to}`.
This async endpoint is safe in `CONFLUENCE_READ_ONLY=true` mode.
Check the converted output with `content-cli.mjs` before you save a page.
