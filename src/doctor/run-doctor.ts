import { resolveConfluenceOrigin } from "../confluence/auth.js";
import {
  ConfluenceApiError,
  type ConfluenceRequester,
  createConfluenceRequester,
} from "../confluence/client.js";
import type { ConfluenceConfig, ConfluenceSpecId } from "../confluence/config.js";
import { PACKAGE_NAME } from "../identity.js";
import { loadConfluenceSpec } from "../spec/load-spec.js";
import { countSpecOperations } from "../spec/spec-compactor.js";

export interface DoctorSpecSummary {
  id: ConfluenceSpecId;
  paths: number;
  endpoints: number;
}

export interface DoctorEndpointCheck {
  available: boolean;
  status?: number;
  detail: string;
}

export interface DoctorClientConfigSet {
  claudeDesktop: string;
  cursor: string;
  vscode: string;
  antigravity: string;
}

export interface DoctorClientSnippets {
  npx: DoctorClientConfigSet;
  pnx: DoctorClientConfigSet;
}

export interface DoctorUserSummary {
  accountId?: string;
  displayName: string;
  email?: string;
  type?: string;
}

export interface DoctorReport {
  ok: boolean;
  packageName: string;
  version: string;
  authMode: ConfluenceConfig["auth"]["mode"];
  origin: string;
  readOnly: boolean;
  user?: DoctorUserSummary;
  specs: DoctorSpecSummary[];
  totalPaths: number;
  totalEndpoints: number;
  checks: {
    v2?: DoctorEndpointCheck;
    v1?: DoctorEndpointCheck;
  };
  snippets: DoctorClientSnippets;
}

interface CurrentUserPayload {
  accountId?: unknown;
  displayName?: unknown;
  publicName?: unknown;
  email?: unknown;
  type?: unknown;
}

function buildSnippetEnv(
  config: Pick<ConfluenceConfig, "auth" | "specs" | "readOnly">,
): Record<string, string> {
  const env: Record<string, string> = {};

  switch (config.auth.mode) {
    case "basic":
      env.CONFLUENCE_BASE_URL = config.auth.baseUrl;
      env.CONFLUENCE_EMAIL = config.auth.email;
      env.CONFLUENCE_API_TOKEN = "<your-atlassian-api-token>";
      break;
    case "oauth":
      env.CONFLUENCE_CLOUD_ID = config.auth.cloudId;
      env.CONFLUENCE_ACCESS_TOKEN = "<your-oauth-access-token>";
      break;
    case "pat":
      env.CONFLUENCE_BASE_URL = config.auth.baseUrl;
      env.CONFLUENCE_PAT = "<your-confluence-pat>";
      break;
  }

  env.CONFLUENCE_SPECS = config.specs.join(",");
  env.CONFLUENCE_READ_ONLY = String(config.readOnly);
  return env;
}

function buildRunnerArgs(
  runner: "npx" | "pnx",
  config: Pick<ConfluenceConfig, "specs" | "readOnly">,
): string[] {
  const args = runner === "npx" ? ["-y", PACKAGE_NAME] : [PACKAGE_NAME];
  const specsValue = config.specs.join(",");
  if (specsValue !== "v2,v1") {
    args.push("--specs", specsValue);
  }
  if (config.readOnly) {
    args.push("--read-only");
  }
  return args;
}

function buildClientSet(
  runner: "npx" | "pnx",
  config: Pick<ConfluenceConfig, "auth" | "specs" | "readOnly">,
): DoctorClientConfigSet {
  const command = runner;
  const args = buildRunnerArgs(runner, config);
  const env = buildSnippetEnv(config);

  const mcpServersJson = JSON.stringify(
    {
      mcpServers: {
        confluence: {
          command,
          args,
          env,
        },
      },
    },
    null,
    2,
  );

  const vscodeJson = JSON.stringify(
    {
      servers: {
        confluence: {
          type: "stdio",
          command,
          args,
          env,
        },
      },
    },
    null,
    2,
  );

  return {
    claudeDesktop: mcpServersJson,
    cursor: mcpServersJson,
    vscode: vscodeJson,
    antigravity: mcpServersJson,
  };
}

/**
 * Build ready-to-copy JSON snippets for `npx` and `pnx` MCP clients without leaking secrets.
 */
export function buildClientConfigSnippets(
  config: Pick<ConfluenceConfig, "auth" | "specs" | "readOnly">,
): DoctorClientSnippets {
  return {
    npx: buildClientSet("npx", config),
    pnx: buildClientSet("pnx", config),
  };
}

function collectSpecSummaries(specs: readonly ConfluenceSpecId[]): DoctorSpecSummary[] {
  return specs.map((id) => {
    const doc = loadConfluenceSpec([id]);
    return {
      id,
      paths: Object.keys(doc.paths).length,
      endpoints: countSpecOperations(doc),
    };
  });
}

function parseCurrentUser(payload: unknown): DoctorUserSummary | undefined {
  if (!payload || typeof payload !== "object") {
    return undefined;
  }
  const record = payload as CurrentUserPayload;
  const displayName =
    typeof record.displayName === "string" && record.displayName.length > 0
      ? record.displayName
      : typeof record.publicName === "string" && record.publicName.length > 0
        ? record.publicName
        : "Unknown User";

  return {
    accountId: typeof record.accountId === "string" ? record.accountId : undefined,
    displayName,
    email: typeof record.email === "string" && record.email.length > 0 ? record.email : undefined,
    type: typeof record.type === "string" ? record.type : undefined,
  };
}

async function probeV1CurrentUser(
  request: ConfluenceRequester,
): Promise<{ check: DoctorEndpointCheck; user?: DoctorUserSummary }> {
  try {
    const payload = await request({ method: "GET", path: "/wiki/rest/api/user/current" });
    return {
      check: {
        available: true,
        status: 200,
        detail: "/wiki/rest/api/user/current reachable",
      },
      user: parseCurrentUser(payload),
    };
  } catch (error: unknown) {
    if (error instanceof ConfluenceApiError) {
      return {
        check: {
          available: false,
          status: error.status,
          detail: `/wiki/rest/api/user/current unavailable (HTTP ${error.status})`,
        },
      };
    }
    const message = error instanceof Error ? error.message : String(error);
    return {
      check: {
        available: false,
        detail: `/wiki/rest/api/user/current unavailable (${message})`,
      },
    };
  }
}

/**
 * Validate Confluence Cloud connectivity, report spec/endpoint counts, and generate MCP client snippets.
 */
export async function runDoctor(
  config: ConfluenceConfig,
  fetchImpl?: typeof fetch,
): Promise<DoctorReport> {
  const request = createConfluenceRequester(config, fetchImpl);
  const checks: DoctorReport["checks"] = {};
  let user: DoctorUserSummary | undefined;

  const hasV2 = config.specs.includes("v2");
  const hasV1 = config.specs.includes("v1");

  if (hasV2) {
    await request({ method: "GET", path: "/wiki/api/v2/spaces", query: { limit: 1 } });
    checks.v2 = {
      available: true,
      status: 200,
      detail: "/wiki/api/v2/spaces?limit=1 reachable",
    };
  }

  if (hasV1) {
    if (!hasV2) {
      const payload = await request({ method: "GET", path: "/wiki/rest/api/user/current" });
      user = parseCurrentUser(payload);
      checks.v1 = {
        available: true,
        status: 200,
        detail: "/wiki/rest/api/user/current reachable",
      };
    } else {
      // Granular v2 OAuth tokens may not include the classic v1 user scope.
      const v1Result = await probeV1CurrentUser(request);
      checks.v1 = v1Result.check;
      user = v1Result.user;
    }
  }

  const specs = collectSpecSummaries(config.specs);
  const totalPaths = specs.reduce((sum, item) => sum + item.paths, 0);
  const totalEndpoints = specs.reduce((sum, item) => sum + item.endpoints, 0);

  return {
    ok: true,
    packageName: PACKAGE_NAME,
    version: config.version,
    authMode: config.auth.mode,
    origin: resolveConfluenceOrigin(config.auth).href.replace(/\/+$/, ""),
    readOnly: config.readOnly,
    ...(user ? { user } : {}),
    specs,
    totalPaths,
    totalEndpoints,
    checks,
    snippets: buildClientConfigSnippets(config),
  };
}

function formatCheckLine(label: string, check: DoctorEndpointCheck | undefined): string {
  if (!check) {
    return `- ${label}: skipped (spec disabled)`;
  }
  const statusLabel = check.available ? "OK" : "NOT AVAILABLE";
  return `- ${label}: ${statusLabel} (${check.detail})`;
}

/**
 * Render a human-readable diagnostic report and ready-to-copy MCP client configs.
 */
export function formatDoctorReport(report: DoctorReport): string {
  const specSummary = report.specs
    .map((spec) => `${spec.id} (${spec.endpoints} endpoints / ${spec.paths} paths)`)
    .join(", ");

  const userLines = report.user
    ? [
        `User:        ${report.user.displayName} <${report.user.email ?? "email hidden"}>`,
        `Account ID:  ${report.user.accountId ?? "unknown"}`,
      ]
    : ["User:        not queried (v1 user probe unavailable or disabled)"];

  const lines = [
    "Confluence Code Mode MCP Doctor",
    "===============================",
    "Status:      OK",
    `Package:     ${report.packageName}@${report.version}`,
    `Origin:      ${report.origin}`,
    `Auth Mode:   ${report.authMode}`,
    `Mode:        ${report.readOnly ? "read-only (writes blocked; safe read-only POST allowed)" : "read-write"}`,
    ...userLines,
    `Specs:       ${specSummary}`,
    `Total:       ${report.totalEndpoints} endpoints across ${report.totalPaths} paths`,
    "",
    "Endpoint Probes:",
    formatCheckLine("REST v2 (/wiki/api/v2/spaces?limit=1)", report.checks.v2),
    formatCheckLine("REST v1 (/wiki/rest/api/user/current)", report.checks.v1),
    "",
    "--- Claude Desktop / Cursor / Antigravity (npx) ---",
    report.snippets.npx.claudeDesktop,
    "",
    "--- VS Code .vscode/mcp.json (npx) ---",
    report.snippets.npx.vscode,
    "",
    "--- Claude Desktop / Cursor / Antigravity (pnx) ---",
    report.snippets.pnx.claudeDesktop,
    "",
    "--- VS Code .vscode/mcp.json (pnx) ---",
    report.snippets.pnx.vscode,
  ];

  return lines.join("\n");
}
