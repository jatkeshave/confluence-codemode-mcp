import type { Executor } from "@cloudflare/codemode";
import { openApiMcpServer } from "@cloudflare/codemode/mcp";
import { createConfluenceRequester } from "../confluence/client.js";
import type { ConfluenceConfig } from "../confluence/config.js";
import { PACKAGE_NAME } from "../identity.js";
import { loadConfluenceSpec } from "../spec/load-spec.js";
import type { OpenApiDocument } from "../spec/spec-compactor.js";
import { CONFLUENCE_CODEMODE_INSTRUCTIONS } from "./instructions.js";

/**
 * Create the Confluence Cloud Code Mode MCP server exposing `search` and `execute` tools.
 */
export function createConfluenceMcpServer(
  config: ConfluenceConfig,
  executor: Executor,
  fetchImpl?: typeof fetch,
  specOverride?: OpenApiDocument,
): ReturnType<typeof openApiMcpServer> {
  const spec = specOverride ?? loadConfluenceSpec(config.specs);
  const request = createConfluenceRequester(config, fetchImpl);

  return openApiMcpServer({
    spec,
    executor,
    name: PACKAGE_NAME,
    version: config.version,
    description: CONFLUENCE_CODEMODE_INSTRUCTIONS,
    request: async (options) => request(options),
  });
}
