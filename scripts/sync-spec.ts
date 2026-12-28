import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  type CompactSpecOptions,
  type ConfluenceSpecId,
  compactAndNamespaceSpec,
  countSpecOperations,
  isPlainRecord,
  type OpenApiDocument,
} from "../src/spec/spec-compactor.js";

interface SpecSource extends CompactSpecOptions {
  url: string;
  outFile: string;
}

interface SpecManifestEntry {
  id: ConfluenceSpecId;
  file: string;
  sourceUrl: string;
  schemaPrefix: string;
  tagPrefix: string;
  openapi: string;
  version: string;
  paths: number;
  endpoints: number;
  schemas: number;
  bytes: number;
  sha256: string;
}

interface SpecManifest {
  updatedAt: string;
  totalEndpoints: number;
  totalPaths: number;
  totalSchemas: number;
  specs: Record<ConfluenceSpecId, SpecManifestEntry>;
}

const SPEC_SOURCES: readonly SpecSource[] = [
  {
    specId: "v2",
    schemaPrefix: "",
    tagPrefix: "[v2]",
    url: "https://dac-static.atlassian.com/cloud/confluence/openapi-v2.v3.json",
    outFile: "confluence-v2.min.json",
  },
  {
    specId: "v1",
    schemaPrefix: "V1_",
    tagPrefix: "[v1]",
    url: "https://dac-static.atlassian.com/cloud/confluence/swagger.v3.json",
    outFile: "confluence-v1.min.json",
  },
];

function validateOpenApiSpec(raw: unknown, source: SpecSource): asserts raw is OpenApiDocument {
  if (!isPlainRecord(raw)) {
    throw new Error(`Spec "${source.specId}" from ${source.url} is not a JSON object`);
  }
  if (typeof raw.openapi !== "string" || !raw.openapi.startsWith("3.")) {
    throw new Error(
      `Spec "${source.specId}" must be OpenAPI 3.x (got ${String(raw.openapi ?? "missing")})`,
    );
  }
  if (!isPlainRecord(raw.paths) || Object.keys(raw.paths).length === 0) {
    throw new Error(`Spec "${source.specId}" has no paths`);
  }
}

async function fetchSpec(source: SpecSource): Promise<OpenApiDocument> {
  const response = await fetch(source.url, {
    headers: {
      accept: "application/json",
    },
  });
  if (!response.ok) {
    throw new Error(
      `Failed to fetch ${source.specId} spec (${source.url}): HTTP ${response.status} ${response.statusText}`,
    );
  }
  const json: unknown = await response.json();
  validateOpenApiSpec(json, source);
  return json;
}

export async function syncAllSpecs(): Promise<SpecManifest> {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const specsDir = resolve(rootDir, "specs");
  mkdirSync(specsDir, { recursive: true });

  const entries = {} as Record<ConfluenceSpecId, SpecManifestEntry>;
  let totalEndpoints = 0;
  let totalPaths = 0;
  let totalSchemas = 0;

  for (const source of SPEC_SOURCES) {
    console.error(`Fetching ${source.specId} OAS3 spec from ${source.url}...`);
    const raw = await fetchSpec(source);
    const compacted = compactAndNamespaceSpec(raw, {
      specId: source.specId,
      schemaPrefix: source.schemaPrefix,
      tagPrefix: source.tagPrefix,
    });

    const serialized = JSON.stringify(compacted);
    const buffer = Buffer.from(serialized, "utf8");
    const sha256 = createHash("sha256").update(buffer).digest("hex");
    const outPath = resolve(specsDir, source.outFile);
    writeFileSync(outPath, buffer);

    const endpoints = countSpecOperations(compacted);
    const paths = Object.keys(compacted.paths).length;
    const schemas = isPlainRecord(compacted.components?.schemas)
      ? Object.keys(compacted.components.schemas).length
      : 0;
    const infoVersion =
      isPlainRecord(compacted.info) && typeof compacted.info.version === "string"
        ? compacted.info.version
        : "unknown";

    totalEndpoints += endpoints;
    totalPaths += paths;
    totalSchemas += schemas;
    entries[source.specId] = {
      id: source.specId,
      file: source.outFile,
      sourceUrl: source.url,
      schemaPrefix: source.schemaPrefix,
      tagPrefix: source.tagPrefix,
      openapi: compacted.openapi,
      version: infoVersion,
      paths,
      endpoints,
      schemas,
      bytes: buffer.byteLength,
      sha256,
    };

    console.error(
      `Wrote ${source.outFile}: ${endpoints} endpoints across ${paths} paths (${schemas} schemas, ${(buffer.byteLength / 1024).toFixed(1)} KiB)`,
    );
  }

  const manifest: SpecManifest = {
    updatedAt: new Date().toISOString(),
    totalEndpoints,
    totalPaths,
    totalSchemas,
    specs: entries,
  };

  writeFileSync(resolve(specsDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.error(
    `Wrote specs/manifest.json (totalEndpoints=${totalEndpoints}, totalPaths=${totalPaths}, totalSchemas=${totalSchemas})`,
  );
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncAllSpecs().catch((error: unknown) => {
    console.error("Failed to sync Confluence specs:", error);
    process.exitCode = 1;
  });
}
