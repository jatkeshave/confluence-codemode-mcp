# Code Mode Recipes

Use these JavaScript snippets inside the `search` and `execute` MCP tools. All Confluence paths keep the `/wiki` prefix (`/wiki/api/v2/...` for v2 and `/wiki/rest/api/...` for v1).

## 1. Search OpenAPI Endpoints (`search`)

```javascript
async () => {
  const spec = await codemode.spec();
  return Object.entries(spec.paths)
    .filter(([path]) => path.includes("/pages"))
    .map(([path, item]) => ({
      path,
      methods: Object.keys(item).filter((k) =>
        ["get", "post", "put", "patch", "delete"].includes(k),
      ),
    }));
};
```

## 2. List Spaces and Project Fields (`execute`)

```javascript
async () => {
  const res = await codemode.request({
    method: "GET",
    path: "/wiki/api/v2/spaces",
    query: { limit: 25, status: "current" },
  });
  return res.results.map((s) => ({
    id: s.id,
    key: s.key,
    name: s.name,
    type: s.type,
  }));
};
```

## 3. Search Pages with CQL (v1, Read-Only Safe)

```javascript
async () => {
  const cql =
    'type = "page" AND space = "ENG" AND lastmodified >= now("-7d") ORDER BY lastmodified DESC';
  const res = await codemode.request({
    method: "GET",
    path: "/wiki/rest/api/search",
    query: {
      cql,
      limit: 15,
      expand: "content.space,content.version",
    },
  });
  return {
    totalSize: res.totalSize,
    next: res._links?.next ?? null,
    results: res.results.map((item) => ({
      id: item.content?.id,
      title: item.title,
      spaceKey: item.content?.space?.key,
      version: item.content?.version?.number,
      url: item.url,
    })),
  };
};
```

## 4. Follow Cursor Pagination (v2)

```javascript
async () => {
  const pages = [];
  let cursor = undefined;

  for (let i = 0; i < 3; i += 1) {
    const res = await codemode.request({
      method: "GET",
      path: "/wiki/api/v2/pages",
      query: { "space-id": "10001", limit: 25, ...(cursor ? { cursor } : {}) },
    });
    for (const p of res.results) {
      pages.push({ id: p.id, title: p.title, status: p.status });
    }
    const nextLink = res._links?.next;
    if (!nextLink) break;
    const match = /[?&]cursor=([^&]+)/.exec(nextLink);
    cursor = match ? decodeURIComponent(match[1]) : undefined;
    if (!cursor) break;
  }
  return { count: pages.length, pages };
};
```

## 5. Safe Read-Modify-Write Page Update (`storage` XHTML)

```javascript
async () => {
  const pageId = "123456";
  const current = await codemode.request({
    method: "GET",
    path: `/wiki/api/v2/pages/${pageId}`,
    query: { "body-format": "storage" },
  });

  const existingBody = current.body?.storage?.value ?? "";
  const updatedBody = `${existingBody}<p>Updated via Code Mode.</p>`;

  const saved = await codemode.request({
    method: "PUT",
    path: `/wiki/api/v2/pages/${pageId}`,
    body: {
      id: pageId,
      status: current.status,
      title: current.title,
      body: {
        representation: "storage",
        value: updatedBody,
      },
      version: {
        number: current.version.number + 1,
        message: "Append status note",
      },
    },
  });

  return { id: saved.id, title: saved.title, version: saved.version.number };
};
```

## 6. Create a Page with `atlas_doc_format` (ADF v1)

Remember that Confluence REST v2 expects `body.value` to be a **JSON string**. For Confluence `stage-0` ADF nodes, Forge/Connect macro extension envelopes, and validation rules, see the shared [`atlassian-adf`](https://github.com/jatkeshave/skills/tree/main/skills/atlassian-adf) skill:

```javascript
async () => {
  const doc = {
    version: 1,
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: "Overview" }],
      },
      {
        type: "paragraph",
        content: [{ type: "text", text: "Created with Confluence Code Mode MCP." }],
      },
    ],
  };

  return codemode.request({
    method: "POST",
    path: "/wiki/api/v2/pages",
    body: {
      spaceId: "10001",
      status: "current",
      title: "Service Runbook",
      body: {
        representation: "atlas_doc_format",
        value: JSON.stringify(doc),
      },
    },
  });
};
```

## 7. Convert Between `storage` and `atlas_doc_format` (v1 Async)

Confluence removed the synchronous `POST /wiki/rest/api/contentbody/convert/{to}` path. Start an async task and poll its ID instead:

```javascript
async () => {
  const task = await codemode.request({
    method: "POST",
    path: "/wiki/rest/api/contentbody/convert/async/atlas_doc_format",
    body: {
      representation: "storage",
      value: "<p>Hello <strong>Confluence</strong>.</p>",
    },
  });

  if (!task.asyncId) return task;
  return codemode.request({
    method: "GET",
    path: `/wiki/rest/api/contentbody/convert/async/${task.asyncId}`,
  });
};
```
