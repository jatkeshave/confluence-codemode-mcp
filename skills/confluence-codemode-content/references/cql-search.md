# CQL Search Guide

Confluence Query Language (CQL) runs through the v1 search endpoint `GET /wiki/rest/api/search`.
This endpoint uses HTTP `GET`, so it works when `CONFLUENCE_READ_ONLY=true`.

## Endpoint and Parameters

```text
GET /wiki/rest/api/search?cql=<encoded-query>&limit=25
```

| Parameter | Description                                             |
| --------- | ------------------------------------------------------- |
| `cql`     | CQL expression string                                   |
| `limit`   | Maximum results per page                                |
| `start`   | Offset index for start-based paging                     |
| `cursor`  | Cursor token from `_links.next`                         |
| `expand`  | Optional fields such as `content.space,content.version` |

## Common Fields

| Field          | Example                       | Meaning                                                   |
| -------------- | ----------------------------- | --------------------------------------------------------- |
| `type`         | `type = "page"`               | Content type: `page`, `blogpost`, `comment`, `attachment` |
| `space`        | `space = "ENG"`               | Space key                                                 |
| `title`        | `title ~ "Runbook"`           | Partial title match                                       |
| `text`         | `text ~ "timeout"`            | Full-text search                                          |
| `label`        | `label = "incident"`          | Content label                                             |
| `creator`      | `creator = currentUser()`     | Original creator                                          |
| `contributor`  | `contributor = currentUser()` | Any editor                                                |
| `ancestor`     | `ancestor = 123456`           | Descendants of page ID `123456`                           |
| `parent`       | `parent = 123456`             | Direct children of page ID `123456`                       |
| `lastmodified` | `lastmodified >= now("-7d")`  | Recently changed items                                    |
| `created`      | `created >= "2026-01-01"`     | Creation date filter                                      |

## Operators and Functions

- Exact match: `=`, `!=`
- Text match: `~`, `!~`
- Lists: `in ("ENG", "OPS")`, `not in ("ARCHIVE")`
- Logic: `AND`, `OR`, `NOT` with parentheses
- Dates: `>=`, `<=`, `>`, `<`
- Functions: `currentUser()`, `now("-7d")`, `startOfDay()`, `endOfWeek()`

## Example Queries

Pages in space `ENG` updated in the last 7 days:

```text
type = "page" AND space = "ENG" AND lastmodified >= now("-7d") ORDER BY lastmodified DESC
```

Active runbooks matching `oauth` with label `backend`:

```text
type = "page" AND label = "backend" AND text ~ "oauth"
```

Direct child pages under a parent page ID:

```text
type = "page" AND parent = 123456
```

## Quoting and Escaping

- Put double quotes around text values, keys, and dates.
- Escape internal double quotes as `\"`.
- Do not put quotes around numeric page IDs such as `parent = 123456`.
- URL-encode the entire `cql` query string inside `codemode.request({ query: { cql } })`.

## Pagination

Read `_links.next` in the JSON response.
If `_links.next` exists, extract the `cursor` query parameter or request the next page path directly.
Do not use `codemode.request()` with a full absolute URL because the client locks requests to the configured origin.

## Code Mode Tip

Filter and project search results inside `execute` before you return data to the model.
Return only `id`, `title`, `spaceKey`, `lastModified`, and `url` fields when you scan many pages.
