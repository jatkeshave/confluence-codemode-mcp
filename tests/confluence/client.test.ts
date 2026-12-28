import { describe, expect, it, vi } from "vitest";
import {
  ConfluenceApiError,
  createConfluenceRequester,
  isSafeReadOnlyPostPath,
  SAFE_READ_ONLY_POST_PATHS,
} from "../../src/confluence/client.js";
import type { ConfluenceConfig } from "../../src/confluence/config.js";
import {
  assertEndpointNotDeprecated,
  isRemovedConfluenceEndpoint,
  REMOVED_CONFLUENCE_ENDPOINTS,
} from "../../src/confluence/deprecated-endpoints.js";
import { loadConfluenceSpec } from "../../src/spec/load-spec.js";

function createTestConfig(overrides: Partial<ConfluenceConfig> = {}): ConfluenceConfig {
  return {
    auth: {
      mode: "basic",
      baseUrl: "https://acme.atlassian.net",
      email: "bot@acme.com",
      apiToken: "api-token",
    },
    specs: ["v2", "v1"],
    readOnly: false,
    timeoutMs: 5_000,
    maxRetries: 2,
    version: "0.1.0",
    ...overrides,
  };
}

describe("createConfluenceRequester", () => {
  it("when path is an absolute external URL or contains '..' traversal, rejects with SSRF guard error before calling fetch", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const request = createConfluenceRequester(createTestConfig(), fetchMock);

    await expect(request({ method: "GET", path: "https://evil.com/steal" })).rejects.toThrow(
      /ssrf|origin|path/i,
    );
    await expect(
      request({ method: "GET", path: "http://169.254.169.254/latest/meta-data" }),
    ).rejects.toThrow(/ssrf|origin|path/i);
    await expect(request({ method: "GET", path: "//evil.com/x" })).rejects.toThrow(
      /ssrf|origin|path/i,
    );
    await expect(request({ method: "GET", path: "/\\evil.com/x" })).rejects.toThrow(
      /ssrf|origin|path/i,
    );
    await expect(request({ method: "GET", path: "/wiki/api/v2/../../secret" })).rejects.toThrow(
      /ssrf|traversal|path/i,
    );
    await expect(request({ method: "GET", path: "/wiki/api/v2/%2e%2e/secret" })).rejects.toThrow(
      /ssrf|traversal|path/i,
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("when readOnly is true, blocks mutating methods and allows GET, HEAD, and safe read-only POST endpoints", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const request = createConfluenceRequester(createTestConfig({ readOnly: true }), fetchMock);

    await expect(request({ method: "DELETE", path: "/wiki/api/v2/pages/123" })).rejects.toThrow(
      /read-only/i,
    );
    await expect(
      request({ method: "PUT", path: "/wiki/api/v2/pages/123", body: {} }),
    ).rejects.toThrow(/read-only/i);
    await expect(
      request({ method: "PATCH", path: "/wiki/api/v2/pages/123", body: {} }),
    ).rejects.toThrow(/read-only/i);
    await expect(request({ method: "POST", path: "/wiki/api/v2/pages", body: {} })).rejects.toThrow(
      /read-only/i,
    );

    expect(fetchMock).not.toHaveBeenCalled();

    const convertIdsResult = await request({
      method: "POST",
      path: "/wiki/api/v2/content/convert-ids-to-types",
      body: { contentIds: ["123"] },
    });
    const usersBulkResult = await request({
      method: "POST",
      path: "/wiki/api/v2/users-bulk",
      body: { accountIds: ["abc"] },
    });
    const checkAccessResult = await request({
      method: "POST",
      path: "/wiki/api/v2/user/access/check-access-by-email",
      body: { emails: ["bot@acme.com"] },
    });
    const permissionCheckResult = await request({
      method: "POST",
      path: "/wiki/rest/api/content/12345/permission/check",
      body: { subject: { type: "user", identifier: "abc" }, operation: "read" },
    });
    const asyncConvertResult = await request({
      method: "POST",
      path: "/wiki/rest/api/contentbody/convert/async/view",
      body: { value: "<p>Hello</p>", representation: "storage" },
    });
    const asyncBulkResult = await request({
      method: "POST",
      path: "/wiki/rest/api/contentbody/convert/async/bulk/tasks",
      body: [],
    });
    const searchResult = await request({
      method: "GET",
      path: "/wiki/rest/api/search",
      query: { cql: "type=page" },
    });
    await request({ method: "HEAD", path: "/wiki/api/v2/spaces" });

    expect(convertIdsResult).toEqual({ results: [] });
    expect(usersBulkResult).toEqual({ results: [] });
    expect(checkAccessResult).toEqual({ results: [] });
    expect(permissionCheckResult).toEqual({ results: [] });
    expect(asyncConvertResult).toEqual({ results: [] });
    expect(asyncBulkResult).toEqual({ results: [] });
    expect(searchResult).toEqual({ results: [] });
    expect(fetchMock).toHaveBeenCalledTimes(8);
  });

  it("keeps /wiki on both Basic/PAT and OAuth 3LO without doubling /wiki/wiki", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const basicRequest = createConfluenceRequester(
      createTestConfig({
        auth: {
          mode: "basic",
          baseUrl: "https://acme.atlassian.net/wiki/",
          email: "bot@acme.com",
          apiToken: "tok",
        },
      }),
      fetchMock,
    );
    await basicRequest({
      method: "GET",
      path: "/wiki/api/v2/pages",
      query: { limit: 10, unused: undefined },
    });

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "https://acme.atlassian.net/wiki/api/v2/pages?limit=10",
    );

    const oauthRequest = createConfluenceRequester(
      createTestConfig({
        auth: { mode: "oauth", cloudId: "cloud-42", accessToken: "oauth-jwt" },
      }),
      fetchMock,
    );
    await oauthRequest({
      method: "GET",
      path: "/wiki/rest/api/search",
      query: { cql: "space=ENG" },
    });

    const [calledUrl, calledInit] = fetchMock.mock.calls[1] ?? [];
    expect(String(calledUrl)).toBe(
      "https://api.atlassian.com/ex/confluence/cloud-42/wiki/rest/api/search?cql=space%3DENG",
    );
    const headers = new Headers(calledInit?.headers);
    expect(headers.get("Authorization")).toBe("Bearer oauth-jwt");
  });

  it("when Confluence returns 429 and 503 with Retry-After: 0, retries up to maxRetries", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response("Rate limited", { status: 429, headers: { "Retry-After": "0" } }),
      )
      .mockResolvedValueOnce(
        new Response("Service unavailable", { status: 503, headers: { "Retry-After": "0" } }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    const request = createConfluenceRequester(createTestConfig({ maxRetries: 2 }), fetchMock);
    const result = await request({ method: "GET", path: "/wiki/api/v2/spaces" });

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("when retries are exhausted on 503, throws ConfluenceApiError with status 503", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ message: "Busy" }), {
        status: 503,
        headers: { "Retry-After": "0", "Content-Type": "application/json" },
      });
    });

    const request = createConfluenceRequester(createTestConfig({ maxRetries: 1 }), fetchMock);

    await expect(request({ method: "GET", path: "/wiki/api/v2/spaces" })).rejects.toMatchObject({
      name: "ConfluenceApiError",
      status: 503,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("normalizes Confluence v2 error arrays, v1 data.errors, classic Atlassian errors, and plain text", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            errors: [
              {
                status: 400,
                code: "BAD_REQUEST",
                title: "Invalid parameter",
                detail: "limit must be between 1 and 250",
              },
            ],
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            statusCode: 404,
            message: "No content found with id: 123",
            data: { errors: ["Content 123 missing"] },
          }),
          { status: 404, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            errorMessages: ["Operation failed"],
            errors: { title: "Title is required" },
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response("Gateway broken", {
          status: 502,
          headers: { "Content-Type": "text/plain" },
        }),
      );

    const request = createConfluenceRequester(createTestConfig({ maxRetries: 0 }), fetchMock);

    let v2Error: unknown;
    try {
      await request({ method: "GET", path: "/wiki/api/v2/pages" });
    } catch (error) {
      v2Error = error;
    }
    expect(v2Error).toBeInstanceOf(ConfluenceApiError);
    expect((v2Error as ConfluenceApiError).status).toBe(400);
    expect((v2Error as ConfluenceApiError).message).toContain(
      "Invalid parameter: limit must be between 1 and 250",
    );

    await expect(request({ method: "GET", path: "/wiki/rest/api/content/123" })).rejects.toThrow(
      /No content found with id: 123.*Content 123 missing/,
    );
    await expect(request({ method: "POST", path: "/wiki/api/v2/pages", body: {} })).rejects.toThrow(
      /Operation failed.*title: Title is required/,
    );
    await expect(request({ method: "GET", path: "/wiki/api/v2/spaces" })).rejects.toMatchObject({
      name: "ConfluenceApiError",
      status: 502,
      details: { errorMessages: ["Gateway broken"], errors: {} },
    });
  });

  it("blocks encoded traversal, hash fragments, control chars, and empty paths before fetch", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const request = createConfluenceRequester(
      createTestConfig({
        auth: { mode: "pat", baseUrl: "https://acme.atlassian.net/confluence", pat: "pat-secret" },
      }),
      fetchMock,
    );

    await expect(request({ method: "GET", path: "" })).rejects.toThrow(/ssrf/i);
    await expect(request({ method: "GET", path: "/wiki/api/v2/\nsecret" })).rejects.toThrow(
      /ssrf/i,
    );
    await expect(request({ method: "GET", path: "/wiki/api/v2/spaces#frag" })).rejects.toThrow(
      /ssrf/i,
    );
    await expect(request({ method: "GET", path: "/wiki/api/v2/%2f..%2fsecret" })).rejects.toThrow(
      /ssrf/i,
    );
    await expect(request({ method: "GET", path: "/wiki/api/v2/..%2fsecret" })).rejects.toThrow(
      /ssrf/i,
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("preserves context path and merges inline path query params with options.query", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const request = createConfluenceRequester(
      createTestConfig({
        auth: { mode: "pat", baseUrl: "https://acme.atlassian.net/confluence", pat: "pat-secret" },
      }),
      fetchMock,
    );

    await request({
      method: "GET",
      path: "/wiki/rest/api/content/123?expand=body.storage",
      query: { status: "current" },
    });

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "https://acme.atlassian.net/confluence/wiki/rest/api/content/123?expand=body.storage&status=current",
    );
  });

  it("handles 204 No Content, past HTTP-date Retry-After, and rawBody requests cleanly", async () => {
    const pastDate = new Date(Date.now() - 10_000).toUTCString();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(
        new Response("Too many requests", {
          status: 429,
          headers: { "Retry-After": pastDate },
        }),
      )
      .mockResolvedValueOnce(
        new Response("plain text", {
          status: 200,
          headers: { "Content-Type": "text/plain" },
        }),
      );

    const request = createConfluenceRequester(createTestConfig({ maxRetries: 1 }), fetchMock);

    const empty = await request({
      method: "DELETE",
      path: "/wiki/api/v2/pages/123",
    });
    expect(empty).toBeUndefined();

    const text = await request({
      method: "POST",
      path: "/wiki/rest/api/content/123/child/attachment",
      body: "raw-payload",
      contentType: "text/plain",
      rawBody: true,
    });
    expect(text).toBe("plain text");

    const thirdInit = fetchMock.mock.calls[2]?.[1];
    expect(thirdInit?.body).toBe("raw-payload");
    expect(new Headers(thirdInit?.headers).get("Content-Type")).toBe("text/plain");
  });

  it("blocks write/admin POST endpoints even in readOnly mode", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const request = createConfluenceRequester(createTestConfig({ readOnly: true }), fetchMock);

    for (const path of [
      "/wiki/api/v2/admin-key",
      "/wiki/api/v2/user/access/invite-by-email",
      "/wiki/rest/atlassian-connect/1/app/module/dynamic",
      "/wiki/api/v2/space-permissions/transition/combinations",
      "/wiki/rest/api/contentbody/convert/async/bulk",
    ]) {
      await expect(request({ method: "POST", path, body: {} })).rejects.toThrow(/read-only/i);
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("blocks removed sync contentbody/convert endpoints before fetch in both read-only and read-write modes", async () => {
    const fetchMock = vi.fn<typeof fetch>();

    for (const readOnly of [true, false]) {
      const request = createConfluenceRequester(createTestConfig({ readOnly }), fetchMock);
      for (const path of [
        "/wiki/rest/api/contentbody/convert/{to}",
        "/wiki/rest/api/contentbody/convert/storage",
        "/wiki/rest/api/contentbody/convert/view",
        "/wiki/rest/api/contentbody/convert/atlas_doc_format",
      ]) {
        await expect(request({ method: "POST", path, body: {} })).rejects.toThrow(
          /Deprecated Confluence endpoint blocked.*contentbody\/convert\/async\/\{to\}/,
        );
      }
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("exposes SAFE_READ_ONLY_POST_PATHS and deprecated endpoint helpers consistently", () => {
    expect(SAFE_READ_ONLY_POST_PATHS.size).toBe(4);
    expect(isSafeReadOnlyPostPath("/wiki/api/v2/content/convert-ids-to-types")).toBe(true);
    expect(isSafeReadOnlyPostPath("/wiki/api/v2/users-bulk")).toBe(true);
    expect(isSafeReadOnlyPostPath("/wiki/api/v2/user/access/check-access-by-email")).toBe(true);
    expect(isSafeReadOnlyPostPath("/wiki/rest/api/content/999/permission/check")).toBe(true);
    expect(isSafeReadOnlyPostPath("/wiki/rest/api/contentbody/convert/async/view")).toBe(true);
    expect(isSafeReadOnlyPostPath("/wiki/rest/api/contentbody/convert/async/editor2")).toBe(true);
    expect(isSafeReadOnlyPostPath("/wiki/rest/api/contentbody/convert/async/bulk/tasks")).toBe(
      true,
    );
    expect(isSafeReadOnlyPostPath("/wiki/api/v2/pages")).toBe(false);
    expect(isSafeReadOnlyPostPath("/wiki/rest/api/contentbody/convert/async/bulk")).toBe(false);
    expect(REMOVED_CONFLUENCE_ENDPOINTS.length).toBeGreaterThan(0);
    expect(isRemovedConfluenceEndpoint("POST", "/wiki/rest/api/contentbody/convert/{to}")).toBe(
      true,
    );
    expect(isRemovedConfluenceEndpoint("POST", "/wiki/rest/api/contentbody/convert/storage")).toBe(
      true,
    );
    expect(
      isRemovedConfluenceEndpoint("POST", "/wiki/rest/api/contentbody/convert/async/storage"),
    ).toBe(false);
    expect(isRemovedConfluenceEndpoint("GET", "/wiki/api/v2/spaces")).toBe(false);
    expect(() => assertEndpointNotDeprecated("GET", "/wiki/api/v2/spaces")).not.toThrow();
  });

  it("ensures every safe read-only POST endpoint exists and is not deprecated or removed in bundled specs", () => {
    const spec = loadConfluenceSpec(["v2", "v1"]);

    const expectedSafeSpecPaths = [
      ...SAFE_READ_ONLY_POST_PATHS,
      "/wiki/rest/api/content/{id}/permission/check",
      "/wiki/rest/api/contentbody/convert/async/{to}",
    ];

    for (const path of expectedSafeSpecPaths) {
      expect(isRemovedConfluenceEndpoint("POST", path)).toBe(false);
      const pathItem = spec.paths[path] as Record<string, unknown> | undefined;
      expect(pathItem, `Expected path ${path} in bundled specs`).toBeDefined();
      const postOp = pathItem?.post as Record<string, unknown> | undefined;
      expect(postOp, `Expected POST operation on ${path}`).toBeDefined();
      expect(postOp?.deprecated).not.toBe(true);
    }

    for (const entry of REMOVED_CONFLUENCE_ENDPOINTS) {
      const pathItem = spec.paths[entry.path] as Record<string, unknown> | undefined;
      const op = pathItem?.[entry.method.toLowerCase()];
      expect(
        op,
        `Removed endpoint ${entry.method} ${entry.path} should not remain`,
      ).toBeUndefined();
    }
  });
});
