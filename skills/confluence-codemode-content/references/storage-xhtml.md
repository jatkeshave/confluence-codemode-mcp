# Confluence Storage XHTML Guide

Confluence `storage` format uses strict XHTML with Atlassian `ac:` and `ri:` namespaces.
Confluence rejects malformed XML with HTTP `400`.

## XML Rules

- Close every non-void tag, such as `<p>...</p>` and `<div>...</div>`.
- Self-close empty XML tags, such as `<br />`, `<hr />`, and `<ac:parameter ac:name="key" />`.
- Escape `&` as `&amp;`, `<` as `&lt;`, and `>` as `&gt;` in normal text.
- Escape `"` as `&quot;` inside double-quoted attributes.
- Put literal code text inside `<![CDATA[...]]>`.
- Do not use `<script>` tags or inline event attributes such as `onclick`.

## Namespaces

| Prefix | Purpose                                          | Example                                  |
| ------ | ------------------------------------------------ | ---------------------------------------- |
| `ac:`  | Atlassian content macros and layout              | `<ac:structured-macro ac:name="code">`   |
| `ri:`  | Resource identifiers for pages, users, and files | `<ri:page ri:content-title="Runbook" />` |

## Common Macros

### Code Block

```xml
<ac:structured-macro ac:name="code">
  <ac:parameter ac:name="language">typescript</ac:parameter>
  <ac:parameter ac:name="title">Example</ac:parameter>
  <ac:plain-text-body><![CDATA[const ok = a > 0 && b < 10;]]></ac:plain-text-body>
</ac:structured-macro>
```

Keep `<ac:plain-text-body>` for code text.
Do not use HTML entities inside `<![CDATA[...]]>`.

### Info, Note, Warning, and Tip Panels

```xml
<ac:structured-macro ac:name="info">
  <ac:rich-text-body>
    <p>Run this command in staging first.</p>
  </ac:rich-text-body>
</ac:structured-macro>
```

Replace `info` with `note`, `warning`, or `tip` as needed.

### Expand

```xml
<ac:structured-macro ac:name="expand">
  <ac:parameter ac:name="title">Details</ac:parameter>
  <ac:rich-text-body>
    <p>Hidden details go here.</p>
  </ac:rich-text-body>
</ac:structured-macro>
```

### Status Lozenge

```xml
<ac:structured-macro ac:name="status">
  <ac:parameter ac:name="title">DONE</ac:parameter>
  <ac:parameter ac:name="colour">Green</ac:parameter>
</ac:structured-macro>
```

Use the British spelling `colour` in the `status` macro parameter.

### Table of Contents

```xml
<ac:structured-macro ac:name="toc">
  <ac:parameter ac:name="maxLevel">3</ac:parameter>
</ac:structured-macro>
```

### Page Link and User Mention

```xml
<ac:link>
  <ri:page ri:space-key="ENG" ri:content-title="Architecture" />
  <ac:plain-text-link-body><![CDATA[Architecture Overview]]></ac:plain-text-link-body>
</ac:link>

<ac:link>
  <ri:user ri:account-id="5b10a2844c20165700ede21g" />
</ac:link>
```

Get the real `account-id` from Confluence before you write a mention.

## Safe Page Update Sequence

1. Call `GET /wiki/api/v2/pages/{id}?body-format=storage`.
2. Read `title`, `status`, `version.number`, and `body.storage.value`.
3. Modify the XHTML string.
4. Run `node <skill-dir>/scripts/content-cli.mjs validate-storage page.html --json`.
5. Call `PUT /wiki/api/v2/pages/{id}` with `version.number + 1`.

```json
{
  "id": "123456",
  "status": "current",
  "title": "Runbook",
  "body": {
    "representation": "storage",
    "value": "<p>Updated text.</p>"
  },
  "version": {
    "number": 4,
    "message": "Update runbook steps"
  }
}
```
