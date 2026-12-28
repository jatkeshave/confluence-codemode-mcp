import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { validateConfluenceAdf } from "./adf-validator.js";
import { validateConfluenceStorage } from "./storage-validator.js";
import type { ContentValidationResult } from "./types.js";

const USAGE_TEXT = [
  "Usage:",
  "  node content-cli.mjs validate-adf [file.json] [--json] [--check-jira-compat]",
  "  node content-cli.mjs validate-storage [file.html] [--json]",
  "  node content-cli.mjs --help",
].join("\n");

interface ParsedArgs {
  filePath?: string;
  json: boolean;
  checkJiraCompat: boolean;
}

function readInput(filePath?: string): string {
  return filePath ? readFileSync(filePath, "utf8") : readFileSync(0, "utf8");
}

function parseCommandArgs(
  args: readonly string[],
  allowJiraCompat: boolean,
): ParsedArgs | undefined {
  let filePath: string | undefined;
  let json = false;
  let checkJiraCompat = false;

  for (const arg of args) {
    if (arg === "--json") {
      json = true;
      continue;
    }
    if (allowJiraCompat && arg === "--check-jira-compat") {
      checkJiraCompat = true;
      continue;
    }
    if (arg.startsWith("-")) {
      return undefined;
    }
    if (filePath !== undefined) {
      return undefined;
    }
    filePath = arg;
  }

  return { filePath, json, checkJiraCompat };
}

function writeHumanResult(result: ContentValidationResult): void {
  for (const warning of result.warnings) {
    process.stderr.write(
      `Warning [${warning.code}] ${warning.path}: ${warning.message}${warning.hint ? ` (${warning.hint})` : ""}\n`,
    );
  }
  if (result.valid) {
    const label =
      result.format === "adf" ? "Confluence ADF v1 document" : "Confluence storage XHTML";
    process.stdout.write(`Valid ${label}.\n`);
    return;
  }
  for (const err of result.errors) {
    process.stderr.write(
      `Error [${err.code}] ${err.path}: ${err.message}${err.hint ? ` (${err.hint})` : ""}\n`,
    );
  }
}

function runValidateAdf(args: readonly string[]): number {
  const parsed = parseCommandArgs(args, true);
  if (!parsed) {
    process.stderr.write(`${USAGE_TEXT}\n`);
    return 1;
  }
  try {
    const doc: unknown = JSON.parse(readInput(parsed.filePath));
    const result = validateConfluenceAdf(doc, parsed.checkJiraCompat);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      writeHumanResult(result);
    }
    return result.valid ? 0 : 1;
  } catch (error: unknown) {
    process.stderr.write(`Error: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}

function runValidateStorage(args: readonly string[]): number {
  const parsed = parseCommandArgs(args, false);
  if (!parsed) {
    process.stderr.write(`${USAGE_TEXT}\n`);
    return 1;
  }
  try {
    const result = validateConfluenceStorage(readInput(parsed.filePath));
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      writeHumanResult(result);
    }
    return result.valid ? 0 : 1;
  } catch (error: unknown) {
    process.stderr.write(`Error: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}

export function runCli(argv: readonly string[]): number {
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stdout.write(`${USAGE_TEXT}\n`);
    return 0;
  }

  const command = argv[0];
  if (command === "validate-storage") {
    return runValidateStorage(argv.slice(1));
  }
  if (command === "validate-adf") {
    return runValidateAdf(argv.slice(1));
  }
  process.stderr.write(`${USAGE_TEXT}\n`);
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = runCli(process.argv.slice(2));
}
