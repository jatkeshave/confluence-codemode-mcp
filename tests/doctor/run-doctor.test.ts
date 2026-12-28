import { describe, expect, it, vi } from "vitest";
import type { ConfluenceConfig } from "../../src/confluence/config.js";
import { formatDoctorReport, runDoctor } from "../../src/doctor/run-doctor.js";

function createDoctorConfig(overrides: Partial<ConfluenceConfig> = {}): ConfluenceConfig {
  return {
    auth: {
      mode: "basic",
      baseUrl: "https://acme.atlassian.net",
      email: "ada@acme.com",
      apiToken: "super-secret-api-token",
    },
    specs: ["v2", "v1"],
    readOnly: true,
    timeoutMs: 5_000,
    maxRetries: 0,
    version: "0.1.0",
    ...overrides,
  };
}

describe("runDoctor", () => {
  it("verifies v2 spaces and v1 current user, reports counts, and builds redacted client JSON snippets", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/wiki/api/v2/spaces") {
        expect(url.searchParams.get("limit")).toBe("1");
        return new Response(JSON.stringify({ results: [{ id: "1", key: "ENG" }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.pathname === "/wiki/rest/api/user/current") {
        return new Response(
          JSON.stringify({
            accountId: "acc-123",
            displayName: "Ada Lovelace",
            email: "ada@acme.com",
            type: "known",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    const report = await runDoctor(createDoctorConfig(), fetchMock);

    expect(report.ok).toBe(true);
    expect(report.packageName).toBe("@jatkeshave/confluence-codemode-mcp");
    expect(report.version).toBe("0.1.0");
    expect(report.authMode).toBe("basic");
    expect(report.origin).toBe("https://acme.atlassian.net");
    expect(report.readOnly).toBe(true);
    expect(report.user).toEqual({
      accountId: "acc-123",
      displayName: "Ada Lovelace",
      email: "ada@acme.com",
      type: "known",
    });
    expect(report.totalEndpoints).toBeGreaterThan(300);
    expect(report.specs.map((spec) => spec.id)).toEqual(["v2", "v1"]);
    expect(report.checks.v2?.available).toBe(true);
    expect(report.checks.v1?.available).toBe(true);

    const formatted = formatDoctorReport(report);
    expect(formatted).toContain("Package:     @jatkeshave/confluence-codemode-mcp@0.1.0");
    expect(formatted).toContain("Ada Lovelace");
    expect(formatted).toContain("ada@acme.com");
    expect(formatted).toContain("read-only");
    expect(formatted).not.toContain("super-secret-api-token");
    expect(formatted).toContain("npx");
    expect(formatted).toContain("pnx");

    const claudeNpx = JSON.parse(report.snippets.npx.claudeDesktop) as {
      mcpServers: { confluence: { command: string; args: string[]; env: Record<string, string> } };
    };
    expect(claudeNpx.mcpServers.confluence.command).toBe("npx");
    expect(claudeNpx.mcpServers.confluence.args).toContain("@jatkeshave/confluence-codemode-mcp");
    expect(claudeNpx.mcpServers.confluence.args).toContain("--read-only");
    expect(claudeNpx.mcpServers.confluence.env.CONFLUENCE_API_TOKEN).not.toBe(
      "super-secret-api-token",
    );

    const vscodePnx = JSON.parse(report.snippets.pnx.vscode) as {
      servers: {
        confluence: { type: string; command: string; args: string[]; env: Record<string, string> };
      };
    };
    expect(vscodePnx.servers.confluence.type).toBe("stdio");
    expect(vscodePnx.servers.confluence.command).toBe("pnx");
    expect(vscodePnx.servers.confluence.args[0]).toBe("@jatkeshave/confluence-codemode-mcp");

    expect(() => JSON.parse(report.snippets.npx.cursor)).not.toThrow();
    expect(() => JSON.parse(report.snippets.npx.antigravity)).not.toThrow();
    expect(() => JSON.parse(report.snippets.pnx.claudeDesktop)).not.toThrow();
    expect(() => JSON.parse(report.snippets.pnx.cursor)).not.toThrow();
    expect(() => JSON.parse(report.snippets.pnx.antigravity)).not.toThrow();
  });

  it("does not fail when v1 user probe returns 403 for granular v2 OAuth tokens", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/wiki/api/v2/spaces")) {
        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ message: "Unauthorized scope" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      });
    });

    const report = await runDoctor(
      createDoctorConfig({
        auth: { mode: "oauth", cloudId: "cloud-99", accessToken: "oauth-secret" },
        readOnly: false,
      }),
      fetchMock,
    );

    expect(report.ok).toBe(true);
    expect(report.origin).toBe("https://api.atlassian.com/ex/confluence/cloud-99");
    expect(report.checks.v2?.available).toBe(true);
    expect(report.checks.v1?.available).toBe(false);
    expect(report.checks.v1?.status).toBe(403);
    expect(report.user).toBeUndefined();
    const formatted = formatDoctorReport(report);
    expect(formatted).not.toContain("oauth-secret");
    expect(formatted).toContain("not queried");
  });

  it("supports PAT auth and v2-only mode without leaking CONFLUENCE_PAT", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      expect(url.pathname).toBe("/wiki/api/v2/spaces");
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const report = await runDoctor(
      createDoctorConfig({
        auth: { mode: "pat", baseUrl: "https://confluence.example.com", pat: "secret-pat-value" },
        specs: ["v2"],
      }),
      fetchMock,
    );

    expect(report.checks.v2?.available).toBe(true);
    expect(report.checks.v1).toBeUndefined();
    const formatted = formatDoctorReport(report);
    expect(formatted).not.toContain("secret-pat-value");
    expect(formatted).toContain("skipped (spec disabled)");
  });

  it("supports v1-only mode and throws when /wiki/rest/api/user/current returns 401", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ message: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    });

    await expect(runDoctor(createDoctorConfig({ specs: ["v1"] }), fetchMock)).rejects.toThrow(
      /401|Unauthorized/i,
    );
  });

  it("throws when primary v2 probe fails with 401 Unauthorized", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ message: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    });

    await expect(runDoctor(createDoctorConfig(), fetchMock)).rejects.toThrow(/401|Unauthorized/i);
  });
});
