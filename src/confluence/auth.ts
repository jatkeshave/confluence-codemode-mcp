import { type ConfluenceAuthConfig, normalizeConfluenceBasePath } from "./config.js";

export type { ConfluenceAuthConfig } from "./config.js";

function encodeBase64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/**
 * Builds HTTP `Authorization` headers for Basic, OAuth 2.0 3LO, or PAT authentication.
 */
export function buildAuthHeaders(auth: ConfluenceAuthConfig): Record<string, string> {
  switch (auth.mode) {
    case "basic": {
      const encoded = encodeBase64Utf8(`${auth.email}:${auth.apiToken}`);
      return { Authorization: `Basic ${encoded}` };
    }
    case "oauth": {
      return { Authorization: `Bearer ${auth.accessToken}` };
    }
    case "pat": {
      return { Authorization: `Bearer ${auth.pat}` };
    }
  }
}

/**
 * Resolves the locked Confluence base URL origin for the configured authentication mode.
 * Trailing slashes and trailing `/wiki` segments are stripped so callers always append `/wiki/...`.
 */
export function resolveConfluenceOrigin(auth: ConfluenceAuthConfig): URL {
  if (auth.mode === "oauth") {
    const cloudId = auth.cloudId.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(cloudId) || cloudId.includes("..")) {
      throw new Error("Invalid CONFLUENCE_CLOUD_ID for Confluence OAuth origin");
    }
    return new URL(`https://api.atlassian.com/ex/confluence/${encodeURIComponent(cloudId)}`);
  }

  const parsed = new URL(auth.baseUrl);
  const normalizedPath = normalizeConfluenceBasePath(parsed.pathname);
  return new URL(`${parsed.origin}${normalizedPath}`);
}
