import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildAuthHeaders, resolveConfluenceOrigin } from "../../src/confluence/auth.js";
import {
  loadEnvIfPresent,
  normalizeConfluenceBasePath,
  parseConfluenceConfig,
} from "../../src/confluence/config.js";

describe("loadEnvIfPresent", () => {
  const tempDirs: string[] = [];
  const originalEnvKeys = new Set(Object.keys(process.env));
  const trackedKeys = ["CONFLUENCE_TEST_EXISTING", "CONFLUENCE_TEST_FROM_FILE"];

  afterEach(() => {
    for (const key of trackedKeys) {
      if (!originalEnvKeys.has(key)) {
        delete process.env[key];
      }
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it("when .env file does not exist, returns false without throwing ENOENT", () => {
    const missingDir = mkdtempSync(join(tmpdir(), "confluence-mcp-missing-env-"));
    tempDirs.push(missingDir);

    const loaded = loadEnvIfPresent(join(missingDir, ".env"));

    expect(loaded).toBe(false);
  });

  it("when default .env is absent in cwd, returns false without throwing ENOENT", () => {
    const emptyDir = mkdtempSync(join(tmpdir(), "confluence-mcp-empty-cwd-"));
    tempDirs.push(emptyDir);
    const previousCwd = process.cwd();
    process.chdir(emptyDir);
    try {
      expect(loadEnvIfPresent()).toBe(false);
    } finally {
      process.chdir(previousCwd);
    }
  });

  it("when .env exists, populates unset vars without overwriting existing process.env vars", () => {
    const dir = mkdtempSync(join(tmpdir(), "confluence-mcp-env-"));
    tempDirs.push(dir);
    const envPath = join(dir, ".env");
    writeFileSync(
      envPath,
      "CONFLUENCE_TEST_EXISTING=from_file\nCONFLUENCE_TEST_FROM_FILE=loaded_value\n",
      "utf8",
    );

    process.env.CONFLUENCE_TEST_EXISTING = "already_set";
    delete process.env.CONFLUENCE_TEST_FROM_FILE;

    const loaded = loadEnvIfPresent(envPath);

    expect(loaded).toBe(true);
    expect(process.env.CONFLUENCE_TEST_EXISTING).toBe("already_set");
    expect(process.env.CONFLUENCE_TEST_FROM_FILE).toBe("loaded_value");
  });
});

describe("normalizeConfluenceBasePath", () => {
  it("strips trailing slashes and trailing /wiki segments without touching unrelated suffixes", () => {
    expect(normalizeConfluenceBasePath("/")).toBe("");
    expect(normalizeConfluenceBasePath("/wiki")).toBe("");
    expect(normalizeConfluenceBasePath("/wiki/")).toBe("");
    expect(normalizeConfluenceBasePath("/wiki/wiki/")).toBe("");
    expect(normalizeConfluenceBasePath("/confluence/wiki/")).toBe("/confluence");
    expect(normalizeConfluenceBasePath("/wiki-docs/")).toBe("/wiki-docs");
  });
});

describe("parseConfluenceConfig and auth helpers", () => {
  it("when Basic credentials are set, strips trailing /wiki and encodes Base64 Basic header", () => {
    const config = parseConfluenceConfig({
      CONFLUENCE_BASE_URL: "https://acme.atlassian.net/wiki/",
      CONFLUENCE_EMAIL: "bot@acme.com",
      CONFLUENCE_API_TOKEN: "secret-token",
      CONFLUENCE_CLOUD_ID: "",
      CONFLUENCE_ACCESS_TOKEN: "",
      CONFLUENCE_PAT: "",
    });

    expect(config).toEqual({
      auth: {
        mode: "basic",
        baseUrl: "https://acme.atlassian.net",
        email: "bot@acme.com",
        apiToken: "secret-token",
      },
      specs: ["v2", "v1"],
      readOnly: false,
      timeoutMs: 30_000,
      maxRetries: 2,
      version: "0.1.0",
    });
    expect(resolveConfluenceOrigin(config.auth).origin).toBe("https://acme.atlassian.net");
    expect(buildAuthHeaders(config.auth)).toEqual({
      Authorization: `Basic ${Buffer.from("bot@acme.com:secret-token", "utf8").toString("base64")}`,
    });
  });

  it("when CONFLUENCE_CLOUD_ID and CONFLUENCE_ACCESS_TOKEN are set, resolves Atlassian OAuth origin with Bearer header", () => {
    const config = parseConfluenceConfig({
      CONFLUENCE_CLOUD_ID: "cloud-uuid-123",
      CONFLUENCE_ACCESS_TOKEN: "oauth-token-xyz",
    });

    expect(config.auth).toEqual({
      mode: "oauth",
      cloudId: "cloud-uuid-123",
      accessToken: "oauth-token-xyz",
    });
    expect(resolveConfluenceOrigin(config.auth).href).toBe(
      "https://api.atlassian.com/ex/confluence/cloud-uuid-123",
    );
    expect(buildAuthHeaders(config.auth)).toEqual({
      Authorization: "Bearer oauth-token-xyz",
    });
  });

  it("when CONFLUENCE_BASE_URL and CONFLUENCE_PAT are set, parses PAT auth and strips trailing /wiki", () => {
    const config = parseConfluenceConfig({
      CONFLUENCE_BASE_URL: "https://confluence.example.com/wiki",
      CONFLUENCE_PAT: "pat-secret",
    });

    expect(config.auth).toEqual({
      mode: "pat",
      baseUrl: "https://confluence.example.com",
      pat: "pat-secret",
    });
    expect(buildAuthHeaders(config.auth)).toEqual({
      Authorization: "Bearer pat-secret",
    });
  });

  it("when CONFLUENCE_BASE_URL and CONFLUENCE_ACCESS_TOKEN are set without CONFLUENCE_CLOUD_ID, parses PAT auth", () => {
    const config = parseConfluenceConfig({
      CONFLUENCE_BASE_URL: "https://confluence.example.com/subpath/wiki/",
      CONFLUENCE_ACCESS_TOKEN: "bearer-pat-token",
    });

    expect(config.auth).toEqual({
      mode: "pat",
      baseUrl: "https://confluence.example.com/subpath",
      pat: "bearer-pat-token",
    });
    expect(resolveConfluenceOrigin(config.auth).href).toBe(
      "https://confluence.example.com/subpath",
    );
  });

  it("defensively strips trailing /wiki inside resolveConfluenceOrigin even when config bypasses parser", () => {
    expect(
      resolveConfluenceOrigin({
        mode: "pat",
        baseUrl: "https://acme.atlassian.net/wiki/",
        pat: "pat-secret",
      }).origin,
    ).toBe("https://acme.atlassian.net");
  });

  it("allows http://localhost and http://127.0.0.1 for local testing", () => {
    const localhostConfig = parseConfluenceConfig({
      CONFLUENCE_BASE_URL: "http://localhost:8080/wiki",
      CONFLUENCE_PAT: "test-pat",
    });
    const loopbackConfig = parseConfluenceConfig({
      CONFLUENCE_BASE_URL: "http://127.0.0.1:9000",
      CONFLUENCE_PAT: "test-pat",
    });

    expect(resolveConfluenceOrigin(localhostConfig.auth).origin).toBe("http://localhost:8080");
    expect(resolveConfluenceOrigin(loopbackConfig.auth).origin).toBe("http://127.0.0.1:9000");
  });

  it("rejects http:// on non-localhost and URLs with credentials, query strings, or hashes", () => {
    expect(() =>
      parseConfluenceConfig({
        CONFLUENCE_BASE_URL: "http://acme.atlassian.net",
        CONFLUENCE_EMAIL: "a@b.com",
        CONFLUENCE_API_TOKEN: "tok",
      }),
    ).toThrow();

    expect(() =>
      parseConfluenceConfig({
        CONFLUENCE_BASE_URL: "https://user:pass@acme.atlassian.net",
        CONFLUENCE_EMAIL: "a@b.com",
        CONFLUENCE_API_TOKEN: "tok",
      }),
    ).toThrow();

    expect(() =>
      parseConfluenceConfig({
        CONFLUENCE_BASE_URL: "https://acme.atlassian.net?foo=bar",
        CONFLUENCE_EMAIL: "a@b.com",
        CONFLUENCE_API_TOKEN: "tok",
      }),
    ).toThrow();

    expect(() =>
      parseConfluenceConfig({
        CONFLUENCE_BASE_URL: "https://acme.atlassian.net#fragment",
        CONFLUENCE_EMAIL: "a@b.com",
        CONFLUENCE_API_TOKEN: "tok",
      }),
    ).toThrow();
  });

  it("rejects incomplete credentials and invalid cloud IDs", () => {
    expect(() => parseConfluenceConfig({})).toThrow();
    expect(() =>
      parseConfluenceConfig({
        CONFLUENCE_BASE_URL: "https://acme.atlassian.net",
        CONFLUENCE_EMAIL: "bot@acme.com",
      }),
    ).toThrow();
    expect(() =>
      parseConfluenceConfig({
        CONFLUENCE_CLOUD_ID: "../evil",
        CONFLUENCE_ACCESS_TOKEN: "tok",
      }),
    ).toThrow();
    expect(() =>
      parseConfluenceConfig({
        CONFLUENCE_BASE_URL: "https://acme.atlassian.net",
        CONFLUENCE_EMAIL: "bot@acme.com",
        CONFLUENCE_API_TOKEN: "bad\ntoken",
      }),
    ).toThrow();
    expect(() =>
      parseConfluenceConfig({
        CONFLUENCE_BASE_URL: "http://localhost.evil.com",
        CONFLUENCE_PAT: "pat",
      }),
    ).toThrow();
    expect(() =>
      parseConfluenceConfig({
        CONFLUENCE_BASE_URL: "ftp://acme.atlassian.net",
        CONFLUENCE_PAT: "pat",
      }),
    ).toThrow();
    expect(() =>
      resolveConfluenceOrigin({ mode: "oauth", cloudId: "../bad", accessToken: "tok" }),
    ).toThrow();
  });

  it("treats empty optional env placeholders as defaults and supports 1/0 boolean values", () => {
    const config = parseConfluenceConfig({
      CONFLUENCE_BASE_URL: "https://acme.atlassian.net",
      CONFLUENCE_PAT: "pat",
      CONFLUENCE_SPECS: "",
      CONFLUENCE_READ_ONLY: "",
      CONFLUENCE_TIMEOUT_MS: "",
      CONFLUENCE_MAX_RETRIES: "",
    });

    expect(config.specs).toEqual(["v2", "v1"]);
    expect(config.readOnly).toBe(false);
    expect(config.timeoutMs).toBe(30_000);
    expect(config.maxRetries).toBe(2);

    const truthyNumeric = parseConfluenceConfig({
      CONFLUENCE_BASE_URL: "https://acme.atlassian.net",
      CONFLUENCE_PAT: "pat",
      CONFLUENCE_READ_ONLY: "1",
    });
    const falsyNumeric = parseConfluenceConfig({
      CONFLUENCE_BASE_URL: "https://acme.atlassian.net",
      CONFLUENCE_PAT: "pat",
      CONFLUENCE_READ_ONLY: "0",
    });
    expect(truthyNumeric.readOnly).toBe(true);
    expect(falsyNumeric.readOnly).toBe(false);
  });

  it("parses CONFLUENCE_SPECS, CONFLUENCE_READ_ONLY, CONFLUENCE_TIMEOUT_MS, CONFLUENCE_MAX_RETRIES, and applies overrides", () => {
    const config = parseConfluenceConfig(
      {
        CONFLUENCE_BASE_URL: "https://acme.atlassian.net",
        CONFLUENCE_PAT: "pat",
        CONFLUENCE_SPECS: "v2, v1",
        CONFLUENCE_READ_ONLY: "true",
        CONFLUENCE_TIMEOUT_MS: "15000",
        CONFLUENCE_MAX_RETRIES: "4",
      },
      {
        specs: ["v2"],
        readOnly: false,
        version: "1.2.3",
      },
    );

    expect(config.specs).toEqual(["v2"]);
    expect(config.readOnly).toBe(false);
    expect(config.timeoutMs).toBe(15_000);
    expect(config.maxRetries).toBe(4);
    expect(config.version).toBe("1.2.3");

    const envOnly = parseConfluenceConfig({
      CONFLUENCE_BASE_URL: "https://acme.atlassian.net",
      CONFLUENCE_PAT: "pat",
      CONFLUENCE_SPECS: "v1,v2",
      CONFLUENCE_READ_ONLY: "true",
      CONFLUENCE_TIMEOUT_MS: "5000",
      CONFLUENCE_MAX_RETRIES: "0",
    });

    expect(envOnly.specs).toEqual(["v1", "v2"]);
    expect(envOnly.readOnly).toBe(true);
    expect(envOnly.timeoutMs).toBe(5_000);
    expect(envOnly.maxRetries).toBe(0);
  });

  it("rejects invalid server option values", () => {
    const baseEnv = {
      CONFLUENCE_BASE_URL: "https://acme.atlassian.net",
      CONFLUENCE_PAT: "pat",
    };

    expect(() => parseConfluenceConfig({ ...baseEnv, CONFLUENCE_SPECS: "v2,unknown" })).toThrow();
    expect(() => parseConfluenceConfig({ ...baseEnv, CONFLUENCE_READ_ONLY: "maybe" })).toThrow();
    expect(() => parseConfluenceConfig({ ...baseEnv, CONFLUENCE_TIMEOUT_MS: "0" })).toThrow();
    expect(() => parseConfluenceConfig({ ...baseEnv, CONFLUENCE_MAX_RETRIES: "-1" })).toThrow();
  });
});
