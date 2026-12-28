import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import * as deprecatedEndpoints from "../../src/confluence/deprecated-endpoints.js";
import { loadConfluenceSpec, resolveSpecsDir } from "../../src/spec/load-spec.js";
import {
  type ConfluenceSpecId,
  compactAndNamespaceSpec,
  countSpecOperations,
  mergeConfluenceSpecs,
  type OpenApiDocument,
  truncateDescription,
} from "../../src/spec/spec-compactor.js";

function createMockSpec(options: {
  title: string;
  serverUrl: string;
  path: string;
  tag: string;
  marker: string;
}): OpenApiDocument {
  return {
    openapi: "3.0.3",
    info: {
      title: options.title,
      version: "1.0.0",
      "x-atlassian-source": "internal",
    },
    servers: [{ url: options.serverUrl }],
    tags: [
      {
        name: options.tag,
        description: `${options.tag} endpoints`,
      },
    ],
    webhooks: {
      pageUpdated: {
        post: {
          summary: "Should be stripped",
        },
      },
    },
    "x-experimental": true,
    paths: {
      [options.path]: {
        get: {
          tags: [options.tag],
          summary: `Get from ${options.title}`,
          "x-atlassian-oauth2-scopes": ["read:confluence-content.all"],
          "x-experimental": true,
          security: [{ oAuthDefinitions: ["read:confluence-content.all"] }],
          parameters: [
            {
              $ref: "#/components/parameters/LimitParam",
            },
          ],
          responses: {
            "200": {
              $ref: "#/components/responses/PageResponse",
            },
            "400": {
              description: "Bad request",
              content: {
                "application/json": {
                  schema: {
                    $ref: "#/components/schemas/ErrorModel",
                  },
                },
              },
            },
          },
        },
      },
    },
    components: {
      securitySchemes: {
        oAuthDefinitions: {
          type: "oauth2",
        },
      },
      parameters: {
        LimitParam: {
          name: "limit",
          in: "query",
          schema: { type: "integer" },
        },
      },
      responses: {
        PageResponse: {
          description: "Success",
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/Label",
              },
            },
          },
        },
      },
      schemas: {
        Label: {
          type: "object",
          properties: {
            marker: { type: "string", enum: [options.marker] },
            owner: { $ref: "#/components/schemas/User" },
            nestedField: { $ref: "#/components/schemas/Label/properties/marker" },
          },
        },
        User: {
          type: "object",
          properties: {
            accountId: { type: "string" },
          },
        },
        ErrorModel: {
          type: "object",
          properties: {
            message: { type: "string" },
          },
        },
      },
    },
  };
}

describe("compactAndNamespaceSpec and mergeConfluenceSpecs", () => {
  it("normalizes v2 and v1 paths and prefixes V1_ components and $refs without colliding with v2", () => {
    const mockV2 = createMockSpec({
      title: "Confluence v2",
      serverUrl: "https://{your-domain}/wiki/api/v2",
      path: "/pages",
      tag: "Pages",
      marker: "v2",
    });
    const mockV1 = createMockSpec({
      title: "Confluence v1",
      serverUrl: "//your-domain.atlassian.net",
      path: "/wiki/rest/api/search",
      tag: "Search",
      marker: "v1",
    });

    const v2 = compactAndNamespaceSpec(mockV2, {
      specId: "v2",
      schemaPrefix: "",
      tagPrefix: "[v2]",
    });
    const v1 = compactAndNamespaceSpec(mockV1, {
      specId: "v1",
      schemaPrefix: "V1_",
      tagPrefix: "[v1]",
    });

    const merged = mergeConfluenceSpecs([v2, v1]);

    expect(merged.paths).toHaveProperty("/wiki/api/v2/pages");
    expect(merged.paths).toHaveProperty("/wiki/rest/api/search");
    expect(merged.paths).not.toHaveProperty("/pages");

    expect(Object.keys(merged.components?.schemas ?? {})).toEqual(
      expect.arrayContaining([
        "Label",
        "User",
        "ErrorModel",
        "V1_Label",
        "V1_User",
        "V1_ErrorModel",
      ]),
    );

    const components = merged.components as Record<string, Record<string, unknown>>;
    expect(Object.keys(components.parameters ?? {})).toEqual(
      expect.arrayContaining(["LimitParam", "V1_LimitParam"]),
    );
    expect(Object.keys(components.responses ?? {})).toEqual(
      expect.arrayContaining(["PageResponse", "V1_PageResponse"]),
    );
    expect(Object.keys(components.securitySchemes ?? {})).toEqual(
      expect.arrayContaining(["oAuthDefinitions", "V1_oAuthDefinitions"]),
    );

    const v1Op = (merged.paths["/wiki/rest/api/search"] as Record<string, unknown>).get as {
      tags: string[];
      security: Array<Record<string, string[]>>;
      parameters: Array<{ $ref: string }>;
      responses: Record<
        string,
        { $ref?: string; content?: Record<string, { schema: { $ref: string } }> }
      >;
    };
    expect(v1Op.tags).toEqual(["[v1] Search"]);
    expect(v1Op.security).toEqual([{ V1_oAuthDefinitions: ["read:confluence-content.all"] }]);
    expect(v1Op.parameters[0]?.$ref).toBe("#/components/parameters/V1_LimitParam");
    expect(v1Op.responses["200"]?.$ref).toBe("#/components/responses/V1_PageResponse");
    expect(v1Op.responses["400"]?.content?.["application/json"]?.schema.$ref).toBe(
      "#/components/schemas/V1_ErrorModel",
    );

    const v1LabelSchema = (merged.components?.schemas?.V1_Label ?? {}) as {
      properties: {
        marker: { enum: string[] };
        owner: { $ref: string };
        nestedField: { $ref: string };
      };
    };
    expect(v1LabelSchema.properties.marker.enum).toEqual(["v1"]);
    expect(v1LabelSchema.properties.owner.$ref).toBe("#/components/schemas/V1_User");
    expect(v1LabelSchema.properties.nestedField.$ref).toBe(
      "#/components/schemas/V1_Label/properties/marker",
    );
  });

  it("does not double-prefix paths that already start with /wiki/", () => {
    const mockSpec = createMockSpec({
      title: "Already Prefixed",
      serverUrl: "https://{your-domain}/wiki/api/v2",
      path: "/wiki/api/v2/spaces",
      tag: "Spaces",
      marker: "v2",
    });

    const compacted = compactAndNamespaceSpec(mockSpec, {
      specId: "v2",
      schemaPrefix: "",
      tagPrefix: "[v2]",
    });

    expect(compacted.paths).toHaveProperty("/wiki/api/v2/spaces");
    expect(compacted.paths).not.toHaveProperty("/wiki/api/v2/wiki/api/v2/spaces");
  });

  it("preserves circular local $ref strings while stripping x-atlassian-*, x-experimental, and top-level webhooks", () => {
    const longDescription = Array.from({ length: 60 }, (_, idx) => `word${idx}`).join(" ");
    const mockCircularSpec: OpenApiDocument = {
      openapi: "3.0.3",
      info: { title: "ADF Test", version: "1.0.0" },
      webhooks: {
        shouldBeRemoved: { post: {} },
      },
      paths: {
        "/wiki/api/v2/pages": {
          post: {
            description: longDescription,
            "x-atlassian-connect-can-connect": true,
            "x-experimental": true,
            responses: {
              "200": {
                description: "OK",
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/WebhookContainer" },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          AdfNode: {
            type: "object",
            description: longDescription,
            properties: {
              type: { type: "string" },
              content: {
                type: "array",
                items: { $ref: "#/components/schemas/AdfNode" },
              },
            },
          },
          WebhookContainer: {
            type: "object",
            properties: {
              webhooks: {
                type: "array",
                description: "Legitimate schema property named webhooks",
                items: { type: "string" },
              },
            },
          },
        },
      },
    };

    const compacted = compactAndNamespaceSpec(mockCircularSpec, {
      specId: "v2",
      schemaPrefix: "",
      tagPrefix: "[v2]",
    });

    expect(compacted).not.toHaveProperty("webhooks");
    const serialized = JSON.stringify(compacted);
    expect(serialized).toContain("#/components/schemas/AdfNode");
    expect(serialized).not.toContain("x-atlassian-");
    expect(serialized).not.toContain("x-experimental");

    const postOp = (compacted.paths["/wiki/api/v2/pages"] as Record<string, unknown>).post as {
      tags: string[];
      description: string;
    };
    expect(postOp.tags).toEqual(["[v2]"]);
    expect(postOp.description.length).toBeLessThanOrEqual(400);
    expect(postOp.description.endsWith("...")).toBe(true);
    const beforeEllipsis = postOp.description.slice(0, -3);
    expect(longDescription.startsWith(beforeEllipsis)).toBe(true);
    expect(longDescription[beforeEllipsis.length]).toBe(" ");

    const webhookSchema = compacted.components?.schemas?.WebhookContainer as {
      properties?: Record<string, unknown>;
    };
    expect(webhookSchema.properties).toHaveProperty("webhooks");
  });

  it("does not mutate input documents during compaction or merging", () => {
    const raw = createMockSpec({
      title: "Immutable",
      serverUrl: "//your-domain.atlassian.net",
      path: "/wiki/rest/api/space",
      tag: "Space",
      marker: "v1",
    });
    const snapshot = JSON.stringify(raw);

    const compacted = compactAndNamespaceSpec(raw, {
      specId: "v1",
      schemaPrefix: "V1_",
      tagPrefix: "[v1]",
    });
    mergeConfluenceSpecs([compacted]);

    expect(JSON.stringify(raw)).toBe(snapshot);
  });

  it("returns an empty valid OpenAPI document when mergeConfluenceSpecs receives an empty array", () => {
    const merged = mergeConfluenceSpecs([]);
    expect(merged.openapi).toBe("3.0.3");
    expect(merged.paths).toEqual({});
    expect(merged.components?.schemas).toEqual({});
  });

  it("strips removed endpoints and prunes empty paths while keeping active replacements", () => {
    const spy = vi
      .spyOn(deprecatedEndpoints, "isRemovedConfluenceEndpoint")
      .mockImplementation(
        (method, path) =>
          method.toUpperCase() === "POST" && path === "/wiki/rest/api/contentbody/convert/{to}",
      );

    try {
      const mockSpec: OpenApiDocument = {
        openapi: "3.0.1",
        info: { title: "Deprecated Filter Test", version: "1.0.0" },
        servers: [{ url: "//your-domain.atlassian.net" }],
        paths: {
          "/wiki/rest/api/contentbody/convert/{to}": {
            post: { tags: ["Content body"], summary: "Removed sync convert", deprecated: true },
          },
          "/wiki/rest/api/contentbody/convert/async/{to}": {
            post: { tags: ["Content body"], summary: "Active async convert" },
          },
        },
      };

      const compacted = compactAndNamespaceSpec(mockSpec, {
        specId: "v1",
        schemaPrefix: "V1_",
        tagPrefix: "[v1]",
      });

      expect(compacted.paths).not.toHaveProperty("/wiki/rest/api/contentbody/convert/{to}");
      expect(compacted.paths).toHaveProperty("/wiki/rest/api/contentbody/convert/async/{to}");
    } finally {
      spy.mockRestore();
    }
  });

  it("truncates descriptions cleanly at word boundaries", () => {
    expect(truncateDescription("short text", 20)).toBe("short text");
    expect(truncateDescription("alpha beta gamma delta", 15)).toBe("alpha beta...");
    expect(truncateDescription("a".repeat(50), 10)).toBe("aaaaaaa...");
  });
});

describe("loadConfluenceSpec", () => {
  it("resolves specs directory containing manifest.json", () => {
    const dir = resolveSpecsDir();
    expect(existsSync(resolve(dir, "manifest.json"))).toBe(true);
  });

  it("loads and merges bundled v2 and v1 specs matching manifest.json counts", () => {
    const specsDir = resolveSpecsDir();
    const manifest = JSON.parse(readFileSync(resolve(specsDir, "manifest.json"), "utf8")) as {
      totalEndpoints: number;
      totalPaths: number;
      totalSchemas: number;
      specs: Record<ConfluenceSpecId, { paths: number; endpoints: number; schemas: number }>;
    };

    const spec = loadConfluenceSpec();
    const pathKeys = Object.keys(spec.paths);
    const schemaNames = Object.keys(spec.components?.schemas ?? {});

    expect(countSpecOperations(spec)).toBe(manifest.totalEndpoints);
    expect(pathKeys.length).toBe(manifest.totalPaths);
    expect(schemaNames.length).toBe(manifest.totalSchemas);
    expect(pathKeys.every((path) => path.startsWith("/wiki/"))).toBe(true);

    expect(spec.paths).toHaveProperty("/wiki/api/v2/spaces");
    expect(spec.paths).toHaveProperty("/wiki/api/v2/pages");
    expect(spec.paths).toHaveProperty("/wiki/api/v2/content/convert-ids-to-types");
    expect(spec.paths).toHaveProperty("/wiki/rest/api/search");
    expect(spec.paths).toHaveProperty("/wiki/rest/api/user/current");
    expect(spec.paths).toHaveProperty("/wiki/rest/api/contentbody/convert/async/{to}");
    expect(spec.paths).not.toHaveProperty("/wiki/rest/api/contentbody/convert/{to}");

    expect(schemaNames).toContain("Label");
    expect(schemaNames).toContain("V1_Label");
    expect(schemaNames).toContain("User");
    expect(schemaNames).toContain("V1_User");

    const serialized = JSON.stringify(spec);
    expect(serialized).not.toContain("x-atlassian-");
    expect(serialized).not.toContain("x-experimental");
  });

  it("filters loaded specs when enabledSpecs subset is specified and deduplicates IDs", () => {
    const v1Only = loadConfluenceSpec(["v1", "v1"]);
    const v1Paths = Object.keys(v1Only.paths);
    expect(v1Paths.length).toBeGreaterThan(0);
    expect(v1Paths.every((p) => p.startsWith("/wiki/rest/"))).toBe(true);
    expect(v1Only.paths).toHaveProperty("/wiki/rest/api/search");
    expect(v1Only.paths).not.toHaveProperty("/wiki/api/v2/spaces");

    const v2Only = loadConfluenceSpec(["v2"]);
    const v2Paths = Object.keys(v2Only.paths);
    expect(v2Paths.length).toBeGreaterThan(0);
    expect(v2Paths.every((p) => p.startsWith("/wiki/api/v2/"))).toBe(true);
    expect(v2Only.paths).toHaveProperty("/wiki/api/v2/pages");
    expect(v2Only.paths).not.toHaveProperty("/wiki/rest/api/search");
  });

  it("throws when given an unknown spec id", () => {
    expect(() => loadConfluenceSpec(["unknown" as ConfluenceSpecId])).toThrow(
      /Unknown Confluence spec/i,
    );
  });
});
