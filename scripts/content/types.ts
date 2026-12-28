export type DiagnosticSeverity = "error" | "warning";

export interface ContentDiagnostic {
  severity: DiagnosticSeverity;
  code: string;
  path: string;
  message: string;
  hint?: string;
}

export interface ContentValidationResult {
  valid: boolean;
  format: "adf" | "storage";
  errors: ContentDiagnostic[];
  warnings: ContentDiagnostic[];
}

export interface AdfMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface AdfNode {
  type: string;
  version?: number;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: AdfMark[];
  content?: AdfNode[];
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isAdfNode(value: unknown): value is AdfNode {
  return isPlainRecord(value) && typeof value.type === "string";
}
