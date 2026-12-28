import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it, vi } from "vitest";
import type { ConfluenceConfig } from "../../src/confluence/config.js";
import { NodeSandboxExecutor } from "../../src/executors/node-sandbox-executor.js";
import { PACKAGE_NAME } from "../../src/identity.js";
import { createConfluenceMcpServer } from "../../src/server/create-server.js";
import { CONFLUENCE_CODEMODE_INSTRUCTIONS } from "../../src/server/instructions.js";
import type { OpenApiDocument } from "../../src/spec/spec-compactor.js";

function createTestConfig(overrides: Partial<ConfluenceConfig> = {}): ConfluenceConfig {
  return {
    auth: {
      mode: "basic",
      baseUrl: "https://acme.atlassian.net",
      email: "ada@acme.com",
      apiToken: "test-token",
    },
    specs: ["v2", "v1"],
    readOnly: false,
    timeoutMs: 5_000,
    maxRetries: 0,
    version: "0.1.0",
    ...overrides,
  };
}

const MINI_SPEC: OpenApiDocument = {
  openapi: "3.0.3",
  info: { title: "Mini Confluence Spec", version: "1.0.0" },
  paths: {
    "/wiki/api/v2/pages": {
      get: {
        summary: "List pages",
        tags: ["[v2] Page"],
        responses: { "200": { description: "OK" } },
      },
    },
    "/wiki/rest/api/search": {
      get: {
        summary: "Search content by CQL",
        tags: ["[v1] Search"],
        parameters: [{ name: "cql", in: "query", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "OK" } },
      },
    },
  },
  components: { schemas: {} },
};

describe("CONFLUENCE_CODEMODE_INSTRUCTIONS", () => {
  it("documents v2/v1 namespaces, CQL search, body formats, pagination, and read-only safety", () => {
    expect(CONFLUENCE_CODEMODE_INSTRUCTIONS).toContain("/wiki/api/v2/...");
    expect(CONFLUENCE_CODEMODE_INSTRUCTIONS).toContain("/wiki/rest/api/...");
    expect(CONFLUENCE_CODEMODE_INSTRUCTIONS).toContain("GET /wiki/rest/api/search");
    expect(CONFLUENCE_CODEMODE_INSTRUCTIONS).toContain("storage");
    expect(CONFLUENCE_CODEMODE_INSTRUCTIONS).toContain("atlas_doc_format");
    expect(CONFLUENCE_CODEMODE_INSTRUCTIONS).toContain("layoutSection");
    expect(CONFLUENCE_CODEMODE_INSTRUCTIONS).toContain("bodiedExtension");
    expect(CONFLUENCE_CODEMODE_INSTRUCTIONS).toContain("syncBlock");
    expect(CONFLUENCE_CODEMODE_INSTRUCTIONS).toContain("cursor");
    expect(CONFLUENCE_CODEMODE_INSTRUCTIONS).toContain("/wiki/wiki/");
    expect(CONFLUENCE_CODEMODE_INSTRUCTIONS).toContain("/wiki/rest/api/contentbody/convert/async/");
  });
});

describe("createConfluenceMcpServer", () => {
  it("exposes search and execute tools and dispatches search and execute against Confluence", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input));
      expect(url.origin).toBe("https://acme.atlassian.net");
      expect(init?.headers).toBeDefined();

      if (url.pathname === "/wiki/api/v2/pages") {
        return new Response(
          JSON.stringify({
            results: [{ id: "101", title: "Architecture" }],
            _links: { next: "/wiki/api/v2/pages?cursor=abc" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.pathname === "/wiki/rest/api/search") {
        return new Response(
          JSON.stringify({
            results: [{ title: "Runbook", content: { id: "202" } }],
            size: 1,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response("Not Found", { status: 404 });
    });

    const executor = new NodeSandboxExecutor({ timeoutMs: 5_000 });
    const server = createConfluenceMcpServer(createTestConfig(), executor, fetchMock, MINI_SPEC);
    const client = new Client({ name: "server-test-client", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    try {
      const info = client.getServerVersion();
      expect(info?.name).toBe(PACKAGE_NAME);
      expect(info?.version).toBe("0.1.0");

      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name)).toEqual(["search", "execute"]);
      expect(tools[1]?.description).toContain("Confluence Cloud REST API Guidelines:");

      const searchResult = await client.callTool({
        name: "search",
        arguments: {
          code: `async () => {
            const spec = await codemode.spec();
            return Object.keys(spec.paths).sort();
          }`,
        },
      });
      expect(searchResult.isError).not.toBe(true);
      const searchText = (searchResult.content as Array<{ type: string; text?: string }>)[0]?.text;
      expect(JSON.parse(searchText ?? "[]")).toEqual([
        "/wiki/api/v2/pages",
        "/wiki/rest/api/search",
      ]);

      const execResult = await client.callTool({
        name: "execute",
        arguments: {
          code: `async () => {
            const pages = await codemode.request({ method: "GET", path: "/wiki/api/v2/pages" });
            const cql = await codemode.request({
              method: "GET",
              path: "/wiki/rest/api/search",
              query: { cql: "type=page" },
            });
            return { pageTitle: pages.results[0].title, cqlTitle: cql.results[0].title };
          }`,
        },
      });
      expect(execResult.isError).not.toBe(true);
      const execText = (execResult.content as Array<{ type: string; text?: string }>)[0]?.text;
      expect(JSON.parse(execText ?? "{}")).toEqual({
        pageTitle: "Architecture",
        cqlTitle: "Runbook",
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("enforces read-only mode when executing mutating requests", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      throw new Error("fetch should not be called in read-only mode for POST write");
    });

    const executor = new NodeSandboxExecutor({ timeoutMs: 5_000 });
    const server = createConfluenceMcpServer(
      createTestConfig({ readOnly: true }),
      executor,
      fetchMock,
      MINI_SPEC,
    );
    const client = new Client({ name: "readonly-test-client", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    try {
      const execResult = await client.callTool({
        name: "execute",
        arguments: {
          code: `async () => codemode.request({ method: "POST", path: "/wiki/api/v2/pages", body: { title: "Blocked" } })`,
        },
      });
      expect(execResult.isError).toBe(true);
      const text = (execResult.content as Array<{ type: string; text?: string }>)[0]?.text ?? "";
      expect(text).toMatch(/read-only/i);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      await client.close();
      await server.close();
    }
  });
});
