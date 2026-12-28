# Client Setup Guides

`confluence-codemode-mcp` requires **Node.js `>=22.0.0`** and runs over `stdio` (default) or local Streamable HTTP (`--transport http --port 3000`). Both `npx -y @jatkeshave/confluence-codemode-mcp` and `pnx @jatkeshave/confluence-codemode-mcp` (`pnpm` v12) work without interactive build-script prompts.

## Spec Selection & Read-Only Flags

Pass optional CLI flags inside `"args"`:

- Restrict loaded specs: `["-y", "@jatkeshave/confluence-codemode-mcp", "--specs", "v2"]`
- Enforce read-only mode: `["-y", "@jatkeshave/confluence-codemode-mcp", "--read-only"]`

---

## Claude Desktop

Config file location:

- **macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Linux**: `~/.config/Claude/claude_desktop_config.json`
- **Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

Using `npx`:

```json
{
  "mcpServers": {
    "confluence": {
      "command": "npx",
      "args": ["-y", "@jatkeshave/confluence-codemode-mcp"],
      "env": {
        "CONFLUENCE_BASE_URL": "https://your-domain.atlassian.net",
        "CONFLUENCE_EMAIL": "you@example.com",
        "CONFLUENCE_API_TOKEN": "your-atlassian-api-token",
        "CONFLUENCE_SPECS": "v2,v1",
        "CONFLUENCE_READ_ONLY": "false"
      }
    }
  }
}
```

Using `pnx`:

```json
{
  "mcpServers": {
    "confluence": {
      "command": "pnx",
      "args": ["@jatkeshave/confluence-codemode-mcp"],
      "env": {
        "CONFLUENCE_BASE_URL": "https://your-domain.atlassian.net",
        "CONFLUENCE_EMAIL": "you@example.com",
        "CONFLUENCE_API_TOKEN": "your-atlassian-api-token"
      }
    }
  }
}
```

---

## Claude Code

Register via the CLI (`npx` or `pnx`):

```bash
claude mcp add confluence \
  -e CONFLUENCE_BASE_URL="https://your-domain.atlassian.net" \
  -e CONFLUENCE_EMAIL="you@example.com" \
  -e CONFLUENCE_API_TOKEN="your-atlassian-api-token" \
  -- npx -y @jatkeshave/confluence-codemode-mcp
```

```bash
claude mcp add confluence \
  -e CONFLUENCE_BASE_URL="https://your-domain.atlassian.net" \
  -e CONFLUENCE_EMAIL="you@example.com" \
  -e CONFLUENCE_API_TOKEN="your-atlassian-api-token" \
  -- pnx @jatkeshave/confluence-codemode-mcp
```

Or commit a project `.mcp.json` (never place real tokens directly in committed files; reference environment variables or use local user scope):

```json
{
  "mcpServers": {
    "confluence": {
      "command": "npx",
      "args": ["-y", "@jatkeshave/confluence-codemode-mcp"],
      "env": {
        "CONFLUENCE_BASE_URL": "${CONFLUENCE_BASE_URL}",
        "CONFLUENCE_EMAIL": "${CONFLUENCE_EMAIL}",
        "CONFLUENCE_API_TOKEN": "${CONFLUENCE_API_TOKEN}"
      }
    }
  }
}
```

---

## Cursor

Config file: `~/.cursor/mcp.json` (global) or `.cursor/mcp.json` (project).

```json
{
  "mcpServers": {
    "confluence": {
      "command": "npx",
      "args": ["-y", "@jatkeshave/confluence-codemode-mcp", "--read-only"],
      "env": {
        "CONFLUENCE_BASE_URL": "https://your-domain.atlassian.net",
        "CONFLUENCE_EMAIL": "you@example.com",
        "CONFLUENCE_API_TOKEN": "your-atlassian-api-token"
      }
    }
  }
}
```

With `pnx`, set `"command": "pnx"` and `"args": ["@jatkeshave/confluence-codemode-mcp"]`.

---

## VS Code

Config file: `.vscode/mcp.json` (uses `"servers"` and `"type": "stdio"`):

```json
{
  "servers": {
    "confluence": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@jatkeshave/confluence-codemode-mcp"],
      "env": {
        "CONFLUENCE_BASE_URL": "https://your-domain.atlassian.net",
        "CONFLUENCE_EMAIL": "you@example.com",
        "CONFLUENCE_API_TOKEN": "your-atlassian-api-token"
      }
    }
  }
}
```

With `pnx`:

```json
{
  "servers": {
    "confluence": {
      "type": "stdio",
      "command": "pnx",
      "args": ["@jatkeshave/confluence-codemode-mcp"],
      "env": {
        "CONFLUENCE_BASE_URL": "https://your-domain.atlassian.net",
        "CONFLUENCE_EMAIL": "you@example.com",
        "CONFLUENCE_API_TOKEN": "your-atlassian-api-token"
      }
    }
  }
}
```

---

## Windsurf

Config file: `~/.codeium/windsurf/mcp_config.json`.

```json
{
  "mcpServers": {
    "confluence": {
      "command": "npx",
      "args": ["-y", "@jatkeshave/confluence-codemode-mcp"],
      "env": {
        "CONFLUENCE_BASE_URL": "https://your-domain.atlassian.net",
        "CONFLUENCE_EMAIL": "you@example.com",
        "CONFLUENCE_API_TOKEN": "your-atlassian-api-token"
      }
    }
  }
}
```

---

## Antigravity

Config file: `~/.gemini/antigravity/mcp_config.json`.

```json
{
  "mcpServers": {
    "confluence": {
      "command": "npx",
      "args": ["-y", "@jatkeshave/confluence-codemode-mcp"],
      "env": {
        "CONFLUENCE_BASE_URL": "https://your-domain.atlassian.net",
        "CONFLUENCE_EMAIL": "you@example.com",
        "CONFLUENCE_API_TOKEN": "your-atlassian-api-token",
        "CONFLUENCE_SPECS": "v2,v1",
        "CONFLUENCE_READ_ONLY": "false"
      }
    }
  }
}
```

---

## Recommended Companion Skill (`confluence-codemode-content`)

Pair your MCP client configuration with the progressive [`confluence-codemode-content`](Content-Formats-and-Skill) skill so agents validate Confluence `storage` XHTML, `atlas_doc_format` (ADF v1 including Confluence `stage-0` nodes), and CQL search queries without bloating MCP tool schemas.

### Install via `npx` or `pnx`

```bash
# Install for the current project
npx skills add jatkeshave/confluence-codemode-mcp
pnx skills add jatkeshave/confluence-codemode-mcp

# Target only confluence-codemode-content, or install globally (-g)
npx skills add jatkeshave/confluence-codemode-mcp@confluence-codemode-content
npx skills add jatkeshave/confluence-codemode-mcp@confluence-codemode-content -g
pnx skills add jatkeshave/confluence-codemode-mcp@confluence-codemode-content -g
```

---

## Local Streamable HTTP Mode

If a client prefers HTTP over `stdio`, launch `confluence-codemode-mcp` as a local HTTP server bound to `127.0.0.1`:

```bash
npx -y @jatkeshave/confluence-codemode-mcp --transport http --port 3000
```

The MCP endpoint is served at `http://127.0.0.1:3000/mcp`.
