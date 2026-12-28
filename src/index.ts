export { buildAuthHeaders, resolveConfluenceOrigin } from "./confluence/auth.js";
export {
  ConfluenceApiError,
  type ConfluenceErrorDetails,
  type ConfluenceRequester,
  type ConfluenceRequestOptions,
  createConfluenceRequester,
  isSafeReadOnlyPostPath,
  SAFE_READ_ONLY_POST_PATHS,
  SAFE_READ_ONLY_POST_PATTERNS,
} from "./confluence/client.js";
export {
  type ConfluenceAuthConfig,
  type ConfluenceConfig,
  type ConfluenceConfigOverrides,
  type ConfluenceSpecId,
  loadEnvIfPresent,
  normalizeConfluenceBasePath,
  parseConfluenceConfig,
} from "./confluence/config.js";
export {
  assertEndpointNotDeprecated,
  findRemovedConfluenceEndpoint,
  isRemovedConfluenceEndpoint,
  REMOVED_CONFLUENCE_ENDPOINTS,
  type RemovedConfluenceEndpoint,
} from "./confluence/deprecated-endpoints.js";
export {
  buildClientConfigSnippets,
  type DoctorClientConfigSet,
  type DoctorClientSnippets,
  type DoctorEndpointCheck,
  type DoctorReport,
  type DoctorSpecSummary,
  type DoctorUserSummary,
  formatDoctorReport,
  runDoctor,
} from "./doctor/run-doctor.js";
export {
  NodeSandboxExecutor,
  type NodeSandboxOptions,
} from "./executors/node-sandbox-executor.js";
export { CLI_BIN_NAME, PACKAGE_NAME } from "./identity.js";
export { createConfluenceMcpServer } from "./server/create-server.js";
export { CONFLUENCE_CODEMODE_INSTRUCTIONS } from "./server/instructions.js";
export { DEFAULT_ENABLED_SPECS, loadConfluenceSpec, resolveSpecsDir } from "./spec/load-spec.js";
export {
  type CompactSpecOptions,
  compactAndNamespaceSpec,
  countSpecOperations,
  mergeConfluenceSpecs,
  type OpenApiDocument,
} from "./spec/spec-compactor.js";
