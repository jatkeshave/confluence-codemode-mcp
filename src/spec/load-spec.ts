import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type ConfluenceSpecId,
  mergeConfluenceSpecs,
  type OpenApiDocument,
} from "./spec-compactor.js";

const SPEC_FILE_MAP: Record<ConfluenceSpecId, string> = {
  v2: "confluence-v2.min.json",
  v1: "confluence-v1.min.json",
};

export const DEFAULT_ENABLED_SPECS: readonly ConfluenceSpecId[] = ["v2", "v1"];

/**
 * Resolve the bundled Confluence specs directory across built dist/ and dev/test src/ layouts.
 */
export function resolveSpecsDir(): string {
  const moduleDir = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(moduleDir, "specs"),
    resolve(moduleDir, "../specs"),
    resolve(moduleDir, "../../specs"),
    resolve(process.cwd(), "specs"),
  ];

  for (const dir of candidates) {
    if (existsSync(resolve(dir, "manifest.json")) || existsSync(resolve(dir, SPEC_FILE_MAP.v2))) {
      return dir;
    }
  }

  throw new Error(
    `Unable to locate Confluence OpenAPI specs directory. Searched: ${candidates.join(", ")}`,
  );
}

/**
 * Load and merge the enabled Confluence OpenAPI 3.x specs from disk.
 */
export function loadConfluenceSpec(
  enabledSpecs: readonly ConfluenceSpecId[] = DEFAULT_ENABLED_SPECS,
): OpenApiDocument {
  const uniqueIds: ConfluenceSpecId[] = [];
  for (const specId of enabledSpecs) {
    if (!Object.hasOwn(SPEC_FILE_MAP, specId)) {
      throw new Error(`Unknown Confluence spec ID "${String(specId)}". Valid IDs: v2, v1`);
    }
    if (!uniqueIds.includes(specId)) {
      uniqueIds.push(specId);
    }
  }

  const specsDir = resolveSpecsDir();
  const docs = uniqueIds.map((specId) => {
    const filePath = resolve(specsDir, SPEC_FILE_MAP[specId]);
    if (!existsSync(filePath)) {
      throw new Error(`Missing compacted spec file for "${specId}" at ${filePath}`);
    }
    return JSON.parse(readFileSync(filePath, "utf8")) as OpenApiDocument;
  });

  return mergeConfluenceSpecs(docs);
}
