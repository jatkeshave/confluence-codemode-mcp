export interface RemovedConfluenceEndpoint {
  readonly method: string;
  readonly path: string;
  readonly replacement: string;
  readonly changeId: string;
}

const REMOVED_SYNC_CONTENT_BODY_CONVERT: RemovedConfluenceEndpoint = {
  method: "POST",
  path: "/wiki/rest/api/contentbody/convert/{to}",
  replacement:
    "POST /wiki/rest/api/contentbody/convert/async/{to} + GET /wiki/rest/api/contentbody/convert/async/{id}",
  changeId: "Confluence v1 async conversion migration",
};

/**
 * Confluence Cloud REST endpoints that Atlassian has removed or superseded.
 * Aligned with the OpenAPI spec audit in `specs/`.
 */
export const REMOVED_CONFLUENCE_ENDPOINTS: readonly RemovedConfluenceEndpoint[] = [
  REMOVED_SYNC_CONTENT_BODY_CONVERT,
];

const REMOVED_ENDPOINT_MAP: ReadonlyMap<string, RemovedConfluenceEndpoint> = new Map(
  REMOVED_CONFLUENCE_ENDPOINTS.map((entry) => [
    `${entry.method.toUpperCase()} ${entry.path}`,
    entry,
  ]),
);

const REMOVED_ENDPOINT_PATTERNS: ReadonlyArray<{
  readonly method: string;
  readonly pattern: RegExp;
  readonly entry: RemovedConfluenceEndpoint;
}> = [
  {
    method: "POST",
    pattern: /^\/wiki\/rest\/api\/contentbody\/convert\/(?!async$)[a-z0-9_]+$/i,
    entry: REMOVED_SYNC_CONTENT_BODY_CONVERT,
  },
];

function normalizeEndpointPath(normalizedPath: string): string {
  const collapsed = normalizedPath.replace(/\/+/g, "/");
  return collapsed.length > 1 && collapsed.endsWith("/") ? collapsed.slice(0, -1) : collapsed;
}

/**
 * Return the removed-endpoint metadata when method and path match a removed Confluence endpoint.
 */
export function findRemovedConfluenceEndpoint(
  method: string,
  normalizedPath: string,
): RemovedConfluenceEndpoint | undefined {
  const cleanMethod = method.trim().toUpperCase();
  const cleanPath = normalizeEndpointPath(normalizedPath);
  const exact = REMOVED_ENDPOINT_MAP.get(`${cleanMethod} ${cleanPath}`);
  if (exact) {
    return exact;
  }
  for (const candidate of REMOVED_ENDPOINT_PATTERNS) {
    if (candidate.method === cleanMethod && candidate.pattern.test(cleanPath)) {
      return candidate.entry;
    }
  }
  return undefined;
}

/**
 * Return true when method and path match a removed Confluence endpoint.
 */
export function isRemovedConfluenceEndpoint(method: string, normalizedPath: string): boolean {
  return findRemovedConfluenceEndpoint(method, normalizedPath) !== undefined;
}

/**
 * Reject removed Confluence Cloud endpoints before network I/O with explicit replacement guidance.
 */
export function assertEndpointNotDeprecated(method: string, normalizedPath: string): void {
  const entry = findRemovedConfluenceEndpoint(method, normalizedPath);
  if (!entry) {
    return;
  }
  throw new Error(
    `Deprecated Confluence endpoint blocked: ${entry.method} ${entry.path} has been removed (${entry.changeId}). Use ${entry.replacement} instead.`,
  );
}
