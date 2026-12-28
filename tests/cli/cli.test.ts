import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  formatHelpText,
  parseCliArgs,
  resolvePackageVersion,
  runCli,
  startHttpMcpServer,
} from "../../src/cli.js";
import type { ConfluenceConfig } from "../../src/confluence/config.js";

const PACKAGE_VERSION = (
  JSON.parse(readFileSync(resolve("package.json"), "utf8")) as {
    version: string;
  }
).version;

describe("parseCliArgs", () => {
  it("returns defaults when no flags are provided", () => {
    expect(parseCliArgs([])).toEqual({
      transport: "stdio",
      port: 3000,
      readOnly: false,
      doctor: false,
      version: false,
      help: false,
    });
  });

  it("parses all supported flags including equals syntax", () => {
    expect(
      parseCliArgs([
        "--transport=http",
        "--port",
        "8080",
        "--specs=v2,v1,v2",
        "--env-file",
        ".env.local",
        "--read-only",
        "--doctor",
      ]),
    ).toEqual({
      transport: "http",
      port: 8080,
      specs: ["v2", "v1"],
      envFile: ".env.local",
      readOnly: true,
      doctor: true,
      version: false,
      help: false,
    });
  });

  it("supports short version and help flags", () => {
    expect(parseCliArgs(["-v"]).version).toBe(true);
    expect(parseCliArgs(["-h"]).help).toBe(true);
  });

  it("rejects invalid flags and values", () => {
    expect(() => parseCliArgs(["--unknown"])).toThrow(/Unknown CLI flag/);
    expect(() => parseCliArgs(["--transport", "sse"])).toThrow(/Invalid --transport/);
    expect(() => parseCliArgs(["--port", "70000"])).toThrow(/Invalid --port/);
    expect(() => parseCliArgs(["--port", "abc"])).toThrow(/Invalid --port/);
    expect(() => parseCliArgs(["--specs", "v3"])).toThrow(/Unknown Confluence spec/);
    expect(() => parseCliArgs(["--specs", "  "])).toThrow(/Invalid --specs/);
    expect(() => parseCliArgs(["--env-file"])).toThrow(/Missing value for --env-file/);
  });
});

describe("formatHelpText & resolvePackageVersion", () => {
  it("includes unofficial description, CLI name, and supported flags", () => {
    const help = formatHelpText();
    expect(help).toContain("@jatkeshave/confluence-codemode-mcp");
    expect(help).toContain("Unofficial Confluence Cloud");
    expect(help).toContain("--doctor");
    expect(help).toContain("--read-only");
    expect(help).toContain("--specs <list>");
    expect(help).toContain("v2,v1");
  });

  it("resolves version from package.json", () => {
    expect(resolvePackageVersion()).toBe(PACKAGE_VERSION);
  });
});

describe("runCli", () => {
  it("prints help and version to stdout without touching stderr", async () => {
    const out: string[] = [];
    const err: string[] = [];

    const helpCode = await runCli(["--help"], {
      stdout: (text) => out.push(text),
      stderr: (text) => err.push(text),
    });
    expect(helpCode).toBe(0);
    expect(out.join("")).toContain("Usage:");
    expect(err).toHaveLength(0);

    out.length = 0;
    const versionCode = await runCli(["--version"], {
      stdout: (text) => out.push(text),
      stderr: (text) => err.push(text),
    });
    expect(versionCode).toBe(0);
    expect(out.join("").trim()).toBe(PACKAGE_VERSION);
    expect(err).toHaveLength(0);
  });

  it("writes parse and config errors to stderr with exit code 1", async () => {
    const err: string[] = [];
    const parseCode = await runCli(["--bogus"], {
      stdout: () => {},
      stderr: (text) => err.push(text),
    });
    expect(parseCode).toBe(1);
    expect(err.join("")).toContain("Unknown CLI flag");

    err.length = 0;
    const cfgCode = await runCli([], {
      env: {},
      loadEnv: () => false,
      stdout: () => {},
      stderr: (text) => err.push(text),
    });
    expect(cfgCode).toBe(1);
    expect(err.join("")).toContain("Configuration error:");
  });

  it("runs doctor mode and writes formatted report to stdout", async () => {
    const out: string[] = [];
    const err: string[] = [];
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/wiki/api/v2/spaces") {
        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.pathname === "/wiki/rest/api/user/current") {
        return new Response(JSON.stringify({ accountId: "u-1", displayName: "Ada" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    const code = await runCli(["--doctor", "--read-only", "--specs", "v2,v1"], {
      env: {
        CONFLUENCE_BASE_URL: "https://acme.atlassian.net",
        CONFLUENCE_EMAIL: "ada@acme.com",
        CONFLUENCE_API_TOKEN: "secret-cli-token",
      },
      loadEnv: () => false,
      fetchImpl: fetchMock,
      stdout: (text) => out.push(text),
      stderr: (text) => err.push(text),
    });

    expect(code).toBe(0);
    expect(err).toHaveLength(0);
    expect(out.join("")).toContain("Confluence Code Mode MCP Doctor");
    expect(out.join("")).not.toContain("secret-cli-token");
  });

  it("delegates to stdio runner with parsed config overrides", async () => {
    const runStdioServer = vi.fn(async () => {});
    const code = await runCli(["--read-only", "--specs", "v2"], {
      env: {
        CONFLUENCE_BASE_URL: "https://acme.atlassian.net",
        CONFLUENCE_PAT: "pat-token",
      },
      loadEnv: () => false,
      runStdioServer,
      stdout: () => {},
      stderr: () => {},
    });

    expect(code).toBe(0);
    expect(runStdioServer).toHaveBeenCalledTimes(1);
    const firstArg = (
      runStdioServer.mock.calls[0] as unknown[] | undefined
    )?.[0] as ConfluenceConfig;
    expect(firstArg.readOnly).toBe(true);
    expect(firstArg.specs).toEqual(["v2"]);
  });

  it("serves /health and rejects missing session IDs on /mcp in HTTP mode", async () => {
    const config: ConfluenceConfig = {
      auth: {
        mode: "basic",
        baseUrl: "https://acme.atlassian.net",
        email: "ada@acme.com",
        apiToken: "token",
      },
      specs: ["v2"],
      readOnly: true,
      timeoutMs: 5_000,
      maxRetries: 0,
      version: "0.1.0",
    };

    const logs: string[] = [];
    const handle = await startHttpMcpServer(config, 0, {
      logStderr: (msg) => logs.push(msg),
    });

    try {
      const healthRes = await fetch(`http://127.0.0.1:${handle.port}/health`);
      expect(healthRes.status).toBe(200);
      expect(await healthRes.json()).toEqual({
        ok: true,
        name: "@jatkeshave/confluence-codemode-mcp",
        version: "0.1.0",
        readOnly: true,
        specs: ["v2"],
      });

      const missingSessionRes = await fetch(`http://127.0.0.1:${handle.port}/mcp`, {
        method: "GET",
      });
      expect(missingSessionRes.status).toBe(400);

      const unknownPathRes = await fetch(`http://127.0.0.1:${handle.port}/nope`);
      expect(unknownPathRes.status).toBe(404);
      expect(logs[0]).toContain(`http://127.0.0.1:${handle.port}/mcp`);
    } finally {
      await handle.close();
    }
  });
});
