import { buildAuthHeaders, resolveConfluenceOrigin } from "./auth.js";
import type { ConfluenceAuthConfig, ConfluenceConfig } from "./config.js";
import { assertEndpointNotDeprecated } from "./deprecated-endpoints.js";

/**
 * Verified safe read-only POST endpoint exact paths allowed when `CONFLUENCE_READ_ONLY=true`.
 * Aligned with the OpenAPI spec audit in `specs/` (verified by `read:*` OAuth scopes).
 */
export const SAFE_READ_ONLY_POST_PATHS: ReadonlySet<string> = new Set([
  "/wiki/api/v2/content/convert-ids-to-types",
  "/wiki/api/v2/users-bulk",
  "/wiki/api/v2/user/access/check-access-by-email",
  "/wiki/rest/api/contentbody/convert/async/bulk/tasks",
]);

/**
 * Verified safe read-only POST path patterns (for parameterized endpoints audited in `specs/`).
 */
export const SAFE_READ_ONLY_POST_PATTERNS: readonly RegExp[] = [
  /^\/wiki\/rest\/api\/content\/[^/]+\/permission\/check$/,
  /^\/wiki\/rest\/api\/contentbody\/convert\/async\/(?!bulk$)[a-z0-9_]+$/,
];

const ALLOWED_HTTP_METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]);
const RETRYABLE_STATUS_CODES = new Set([429, 503]);
const MAX_RETRY_DELAY_MS = 30_000;
const BASE_BACKOFF_MS = 250;

export interface ConfluenceRequestOptions {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | string;
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  contentType?: string;
  rawBody?: boolean;
}

export type ConfluenceRequester = (options: ConfluenceRequestOptions) => Promise<unknown>;

export interface ConfluenceErrorDetails {
  errorMessages: string[];
  errors: Record<string, string>;
}

/**
 * Structured error thrown when the Confluence REST API returns a non-2xx HTTP status.
 */
export class ConfluenceApiError extends Error {
  readonly status: number;
  readonly details: unknown;

  constructor(message: string, status: number, details: unknown) {
    super(message);
    this.name = "ConfluenceApiError";
    this.status = status;
    this.details = details;
  }
}

interface ValidatedPath {
  pathname: string;
  normalizedEndpointPath: string;
  inlineSearch: string | undefined;
}

/**
 * Returns true when a POST path is explicitly allowed in read-only mode.
 */
export function isSafeReadOnlyPostPath(normalizedEndpointPath: string): boolean {
  if (SAFE_READ_ONLY_POST_PATHS.has(normalizedEndpointPath)) {
    return true;
  }
  return SAFE_READ_ONLY_POST_PATTERNS.some((pattern) => pattern.test(normalizedEndpointPath));
}

function normalizeMethod(rawMethod: string): string {
  const method = rawMethod.trim().toUpperCase();
  if (!ALLOWED_HTTP_METHODS.has(method)) {
    throw new Error(`Unsupported HTTP method "${rawMethod}"`);
  }
  return method;
}

function hasControlChars(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function assertSafePathSegments(pathname: string): void {
  for (const segment of pathname.split("/")) {
    if (segment === "") {
      continue;
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      throw new Error(`SSRF guard rejected malformed percent-encoding in path "${pathname}"`);
    }
    if (
      segment === "." ||
      segment === ".." ||
      decoded === "." ||
      decoded === ".." ||
      decoded.includes("/") ||
      decoded.includes("\\")
    ) {
      throw new Error(`SSRF guard blocked path traversal in "${pathname}"`);
    }
  }
}

function extractValidatedPath(rawPath: string): ValidatedPath {
  if (typeof rawPath !== "string" || rawPath.length === 0) {
    throw new Error("SSRF guard rejected empty Confluence request path");
  }
  if (hasControlChars(rawPath)) {
    throw new Error("SSRF guard rejected control characters in Confluence request path");
  }
  if (rawPath.includes("\\") || /%5c/i.test(rawPath) || rawPath.includes("#")) {
    throw new Error(`SSRF guard rejected unsafe path characters in "${rawPath}"`);
  }
  if (
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawPath) ||
    rawPath.startsWith("//") ||
    !rawPath.startsWith("/")
  ) {
    throw new Error(
      `SSRF guard requires a relative Confluence path starting with "/": "${rawPath}"`,
    );
  }

  const queryIndex = rawPath.indexOf("?");
  const pathname = queryIndex === -1 ? rawPath : rawPath.slice(0, queryIndex);
  const inlineSearch = queryIndex === -1 ? undefined : rawPath.slice(queryIndex + 1);

  assertSafePathSegments(pathname);

  const collapsed = pathname.replace(/\/+/g, "/");
  const normalizedEndpointPath =
    collapsed.length > 1 && collapsed.endsWith("/") ? collapsed.slice(0, -1) : collapsed;

  return { pathname, normalizedEndpointPath, inlineSearch };
}

function resolveTargetUrl(
  baseOrigin: URL,
  validated: ValidatedPath,
  query: ConfluenceRequestOptions["query"],
): URL {
  const basePath = baseOrigin.pathname.replace(/\/+$/, "");
  const target = new URL(`${baseOrigin.origin}${basePath}${validated.pathname}`);

  if (validated.inlineSearch) {
    const inlineParams = new URLSearchParams(validated.inlineSearch);
    for (const [key, value] of inlineParams.entries()) {
      target.searchParams.append(key, value);
    }
  }

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) {
        target.searchParams.set(key, String(value));
      }
    }
  }

  if (target.origin !== baseOrigin.origin || target.username !== "" || target.password !== "") {
    throw new Error(`SSRF guard blocked request escaping configured origin "${baseOrigin.origin}"`);
  }

  if (
    basePath !== "" &&
    target.pathname !== basePath &&
    !target.pathname.startsWith(`${basePath}/`)
  ) {
    throw new Error(`SSRF guard blocked request escaping base path "${basePath}"`);
  }

  return target;
}

function assertReadOnlyAllowed(
  readOnly: boolean,
  method: string,
  normalizedEndpointPath: string,
): void {
  if (!readOnly) {
    return;
  }
  if (method === "GET" || method === "HEAD") {
    return;
  }
  if (method === "POST" && isSafeReadOnlyPostPath(normalizedEndpointPath)) {
    return;
  }
  throw new Error(`Read-only mode blocked ${method} ${normalizedEndpointPath}`);
}

type RequestBody = NonNullable<RequestInit["body"]>;

function isRequestBody(value: unknown): value is RequestBody {
  return (
    typeof value === "string" ||
    value instanceof Uint8Array ||
    value instanceof ArrayBuffer ||
    value instanceof Blob ||
    value instanceof FormData ||
    value instanceof URLSearchParams
  );
}

function serializeRequestBody(options: ConfluenceRequestOptions, headers: Headers): RequestBody {
  if (options.rawBody) {
    if (options.contentType) {
      headers.set("Content-Type", options.contentType);
    }
    return isRequestBody(options.body) ? options.body : JSON.stringify(options.body);
  }

  if (
    options.body instanceof FormData ||
    options.body instanceof URLSearchParams ||
    options.body instanceof Uint8Array ||
    options.body instanceof ArrayBuffer ||
    options.body instanceof Blob
  ) {
    if (options.contentType) {
      headers.set("Content-Type", options.contentType);
    }
    return options.body;
  }

  if (
    typeof options.body === "string" &&
    options.contentType !== undefined &&
    !options.contentType.includes("json")
  ) {
    headers.set("Content-Type", options.contentType);
    return options.body;
  }

  headers.set("Content-Type", options.contentType ?? "application/json");
  return JSON.stringify(options.body);
}

function buildRequestInit(
  auth: ConfluenceAuthConfig,
  options: ConfluenceRequestOptions,
  method: string,
  timeoutMs: number,
): RequestInit {
  const headers = new Headers({
    Accept: "application/json",
    ...buildAuthHeaders(auth),
  });

  let body: RequestBody | undefined;
  if (options.body !== undefined && method !== "GET" && method !== "HEAD") {
    body = serializeRequestBody(options, headers);
  } else if (options.contentType) {
    headers.set("Content-Type", options.contentType);
  }

  return {
    method,
    headers,
    body,
    signal: AbortSignal.timeout(timeoutMs),
  };
}

function computeRetryDelayMs(response: Response, attempt: number): number {
  const retryAfter = response.headers.get("Retry-After")?.trim();
  if (retryAfter !== undefined && retryAfter.length > 0) {
    if (/^\d+(\.\d+)?$/.test(retryAfter)) {
      const seconds = Number(retryAfter);
      return Math.min(Math.max(0, seconds * 1000), MAX_RETRY_DELAY_MS);
    }
    const targetEpochMs = Date.parse(retryAfter);
    if (!Number.isNaN(targetEpochMs)) {
      return Math.min(Math.max(0, targetEpochMs - Date.now()), MAX_RETRY_DELAY_MS);
    }
  }
  return Math.min(BASE_BACKOFF_MS * 2 ** attempt, MAX_RETRY_DELAY_MS);
}

async function waitDelay(delayMs: number): Promise<void> {
  if (delayMs <= 0) {
    return;
  }
  await new Promise((resolve) => {
    setTimeout(resolve, delayMs);
  });
}

async function parseResponseBody(response: Response, method: string): Promise<unknown> {
  if (
    method === "HEAD" ||
    response.status === 204 ||
    response.status === 205 ||
    response.headers.get("content-length") === "0"
  ) {
    return undefined;
  }

  const text = await response.text();
  if (text.length === 0) {
    return undefined;
  }

  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType === "" || contentType.includes("json")) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }
  return text;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractArrayErrorItem(
  item: unknown,
  fallbackKey: string,
  errorMessages: string[],
  errors: Record<string, string>,
): void {
  if (typeof item === "string" && item.length > 0) {
    errorMessages.push(item);
    return;
  }
  if (!isPlainRecord(item)) {
    return;
  }
  const title = typeof item.title === "string" ? item.title : undefined;
  const detail = typeof item.detail === "string" ? item.detail : undefined;
  const message = typeof item.message === "string" ? item.message : undefined;
  const code = typeof item.code === "string" ? item.code : fallbackKey;

  const combined =
    title && detail && title !== detail ? `${title}: ${detail}` : (detail ?? title ?? message);

  if (combined && combined.length > 0) {
    errorMessages.push(combined);
    errors[code] = combined;
  }
}

function extractObjectErrors(
  rawErrors: unknown,
  errorMessages: string[],
  errors: Record<string, string>,
): void {
  if (Array.isArray(rawErrors)) {
    for (let index = 0; index < rawErrors.length; index += 1) {
      extractArrayErrorItem(rawErrors[index], String(index), errorMessages, errors);
    }
    return;
  }
  if (isPlainRecord(rawErrors)) {
    for (const [field, message] of Object.entries(rawErrors)) {
      if (typeof message === "string") {
        errors[field] = message;
      } else if (message !== undefined) {
        errors[field] = JSON.stringify(message);
      }
    }
  }
}

function extractMessageFields(payload: Record<string, unknown>, errorMessages: string[]): void {
  if (Object.hasOwn(payload, "errorMessages") && Array.isArray(payload.errorMessages)) {
    for (const item of payload.errorMessages) {
      if (typeof item === "string" && item.length > 0) {
        errorMessages.push(item);
      }
    }
  }
  for (const key of ["errorMessage", "message"] as const) {
    if (
      errorMessages.length === 0 &&
      Object.hasOwn(payload, key) &&
      typeof payload[key] === "string" &&
      payload[key].length > 0
    ) {
      errorMessages.push(payload[key]);
    }
  }
}

function normalizeConfluenceError(
  status: number,
  statusText: string,
  payload: unknown,
): { message: string; details: ConfluenceErrorDetails } {
  const errorMessages: string[] = [];
  const errors: Record<string, string> = {};

  if (isPlainRecord(payload)) {
    extractMessageFields(payload, errorMessages);
    if (Object.hasOwn(payload, "errors")) {
      extractObjectErrors(payload.errors, errorMessages, errors);
    }
    if (
      Object.hasOwn(payload, "data") &&
      isPlainRecord(payload.data) &&
      Object.hasOwn(payload.data, "errors")
    ) {
      extractObjectErrors(payload.data.errors, errorMessages, errors);
    }
  } else if (typeof payload === "string" && payload.trim().length > 0) {
    errorMessages.push(payload.trim());
  }

  const parts = [...errorMessages];
  for (const [field, msg] of Object.entries(errors)) {
    if (!errorMessages.includes(msg)) {
      parts.push(`${field}: ${msg}`);
    }
  }
  const summary = parts.length > 0 ? parts.join("; ") : statusText || `HTTP ${status}`;
  return {
    message: `Confluence API error (${status}): ${summary}`,
    details: { errorMessages, errors },
  };
}

/**
 * Creates an SSRF-locked, read-only-guarded Confluence HTTP requester with 429/503 retries.
 */
export function createConfluenceRequester(
  config: ConfluenceConfig,
  fetchImpl: typeof fetch = globalThis.fetch,
): ConfluenceRequester {
  const baseOrigin = resolveConfluenceOrigin(config.auth);

  return async (options: ConfluenceRequestOptions): Promise<unknown> => {
    const method = normalizeMethod(options.method);
    const validatedPath = extractValidatedPath(options.path);

    assertEndpointNotDeprecated(method, validatedPath.normalizedEndpointPath);
    assertReadOnlyAllowed(config.readOnly, method, validatedPath.normalizedEndpointPath);
    const targetUrl = resolveTargetUrl(baseOrigin, validatedPath, options.query);

    for (let attempt = 0; attempt <= config.maxRetries; attempt += 1) {
      const init = buildRequestInit(config.auth, options, method, config.timeoutMs);
      const response = await fetchImpl(targetUrl, init);

      if (RETRYABLE_STATUS_CODES.has(response.status) && attempt < config.maxRetries) {
        const delayMs = computeRetryDelayMs(response, attempt);
        await response.body?.cancel().catch(() => undefined);
        await waitDelay(delayMs);
        continue;
      }

      const payload = await parseResponseBody(response, method);
      if (!response.ok) {
        const normalized = normalizeConfluenceError(response.status, response.statusText, payload);
        throw new ConfluenceApiError(normalized.message, response.status, normalized.details);
      }

      return payload;
    }

    throw new ConfluenceApiError("Confluence request exhausted retries", 503, {
      errorMessages: ["Retry attempts exhausted"],
      errors: {},
    });
  };
}
