import { DynamicWorkerExecutor } from "@cloudflare/codemode";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import packageJson from "../package.json" with { type: "json" };
import confluenceV1Spec from "../specs/confluence-v1.min.json" with { type: "json" };
import confluenceV2Spec from "../specs/confluence-v2.min.json" with { type: "json" };
import {
  type ConfluenceConfig,
  type ConfluenceSpecId,
  parseConfluenceConfig,
} from "./confluence/config.js";
import { PACKAGE_NAME } from "./identity.js";
import { createConfluenceMcpServer } from "./server/create-server.js";
import { mergeConfluenceSpecs, type OpenApiDocument } from "./spec/spec-compactor.js";

export interface WorkerEnv {
  LOADER: WorkerLoader;
  CONFLUENCE_BASE_URL?: string;
  CONFLUENCE_EMAIL?: string;
  CONFLUENCE_API_TOKEN?: string;
  CONFLUENCE_CLOUD_ID?: string;
  CONFLUENCE_ACCESS_TOKEN?: string;
  CONFLUENCE_PAT?: string;
  CONFLUENCE_SPECS?: string;
  CONFLUENCE_READ_ONLY?: string;
  CONFLUENCE_TIMEOUT_MS?: string;
  CONFLUENCE_MAX_RETRIES?: string;
}

const WORKER_SPEC_MAP: Record<ConfluenceSpecId, OpenApiDocument> = {
  v2: confluenceV2Spec as OpenApiDocument,
  v1: confluenceV1Spec as OpenApiDocument,
};

function toProcessEnv(env: WorkerEnv): NodeJS.ProcessEnv {
  return {
    CONFLUENCE_BASE_URL: env.CONFLUENCE_BASE_URL,
    CONFLUENCE_EMAIL: env.CONFLUENCE_EMAIL,
    CONFLUENCE_API_TOKEN: env.CONFLUENCE_API_TOKEN,
    CONFLUENCE_CLOUD_ID: env.CONFLUENCE_CLOUD_ID,
    CONFLUENCE_ACCESS_TOKEN: env.CONFLUENCE_ACCESS_TOKEN,
    CONFLUENCE_PAT: env.CONFLUENCE_PAT,
    CONFLUENCE_SPECS: env.CONFLUENCE_SPECS,
    CONFLUENCE_READ_ONLY: env.CONFLUENCE_READ_ONLY,
    CONFLUENCE_TIMEOUT_MS: env.CONFLUENCE_TIMEOUT_MS,
    CONFLUENCE_MAX_RETRIES: env.CONFLUENCE_MAX_RETRIES,
  };
}

function resolveWorkerSpec(specs: readonly ConfluenceSpecId[]): OpenApiDocument {
  return mergeConfluenceSpecs(specs.map((id) => WORKER_SPEC_MAP[id]));
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/health" && request.method === "GET") {
      return jsonResponse(200, {
        ok: true,
        name: PACKAGE_NAME,
        version: packageJson.version,
        runtime: "cloudflare-workers",
      });
    }

    if (url.pathname !== "/mcp") {
      return jsonResponse(404, { error: "Not Found" });
    }

    let config: ConfluenceConfig;
    try {
      config = parseConfluenceConfig(toProcessEnv(env), { version: packageJson.version });
    } catch (error: unknown) {
      return jsonResponse(500, {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const executor = new DynamicWorkerExecutor({
      loader: env.LOADER,
      timeout: config.timeoutMs,
      globalOutbound: null,
    });
    const spec = resolveWorkerSpec(config.specs);
    const server = createConfluenceMcpServer(config, executor, undefined, spec);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    await server.connect(transport);
    const response = await transport.handleRequest(request as unknown as globalThis.Request);
    ctx.waitUntil(Promise.allSettled([transport.close(), server.close()]).then(() => undefined));
    return response as unknown as Response;
  },
};
