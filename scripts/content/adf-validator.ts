import {
  type AdfNode,
  type ContentDiagnostic,
  type ContentValidationResult,
  isAdfNode,
  isPlainRecord,
} from "./types.js";

const CODE_INCOMPATIBLE_MARKS = new Set([
  "strong",
  "em",
  "strike",
  "underline",
  "subsup",
  "textColor",
  "backgroundColor",
]);

const BLOCK_ONLY_CONTAINERS = new Set(["listItem", "tableCell", "tableHeader"]);

const INLINE_NODE_TYPES = new Set([
  "text",
  "mention",
  "date",
  "status",
  "emoji",
  "hardBreak",
  "inlineCard",
  "placeholder",
  "inlineExtension",
  "mediaInline",
]);

const VALID_STATUS_COLORS = new Set(["neutral", "purple", "blue", "red", "yellow", "green"]);

const CONFLUENCE_STAGE0_NODES = new Set([
  "layoutSection",
  "layoutColumn",
  "bodiedExtension",
  "multiBodiedExtension",
  "extension",
  "inlineExtension",
  "syncBlock",
  "bodiedSyncBlock",
]);

interface WalkContext {
  insideTableCell: boolean;
  checkJiraCompat: boolean;
}

function getMarkTypes(node: AdfNode): string[] {
  if (!Array.isArray(node.marks)) {
    return [];
  }
  const types: string[] = [];
  for (const mark of node.marks) {
    if (isPlainRecord(mark) && typeof mark.type === "string") {
      types.push(mark.type);
    }
  }
  return types;
}

function checkTextNode(node: AdfNode, path: string, diagnostics: ContentDiagnostic[]): void {
  if (typeof node.text === "string" && node.text.length === 0) {
    diagnostics.push({
      severity: "error",
      code: "adf:empty-text",
      path: `${path}/text`,
      message: "Text node cannot contain an empty string.",
      hint: "Remove the empty text node or use an empty paragraph block.",
    });
  }

  const markTypes = getMarkTypes(node);
  if (markTypes.includes("code")) {
    const conflicting = markTypes.filter((mark) => CODE_INCOMPATIBLE_MARKS.has(mark));
    if (conflicting.length > 0) {
      diagnostics.push({
        severity: "error",
        code: "adf:code-mark-conflict",
        path: `${path}/marks`,
        message: `Mark 'code' conflicts with ${conflicting.join(", ")}.`,
        hint: "Use 'code' alone, or only with 'link' or 'annotation'.",
      });
    }
  }
}

function checkCodeBlockNode(node: AdfNode, path: string, diagnostics: ContentDiagnostic[]): void {
  if (Array.isArray(node.marks) && node.marks.length > 0) {
    diagnostics.push({
      severity: "error",
      code: "adf:codeblock-marks",
      path: `${path}/marks`,
      message: "codeBlock cannot carry marks.",
      hint: "Remove the marks array from codeBlock.",
    });
  }

  if (!Array.isArray(node.content)) {
    return;
  }

  for (let i = 0; i < node.content.length; i += 1) {
    const child: unknown = node.content[i];
    if (isPlainRecord(child) && Array.isArray(child.marks) && child.marks.length > 0) {
      diagnostics.push({
        severity: "error",
        code: "adf:codeblock-marks",
        path: `${path}/content/${i}/marks`,
        message: "Text nodes inside codeBlock cannot carry marks.",
        hint: "Remove all marks from text inside codeBlock.",
      });
    }
  }
}

function checkContainerChildren(
  node: AdfNode,
  path: string,
  diagnostics: ContentDiagnostic[],
): void {
  if (!BLOCK_ONLY_CONTAINERS.has(node.type) || !Array.isArray(node.content)) {
    return;
  }
  for (let i = 0; i < node.content.length; i += 1) {
    const child: unknown = node.content[i];
    if (isAdfNode(child) && INLINE_NODE_TYPES.has(child.type)) {
      diagnostics.push({
        severity: "error",
        code: "adf:inline-in-block-container",
        path: `${path}/content/${i}`,
        message: `Inline node '${child.type}' cannot sit directly inside '${node.type}'.`,
        hint: `Wrap '${child.type}' in a paragraph block.`,
      });
    }
  }
}

function checkDateNode(node: AdfNode, path: string, diagnostics: ContentDiagnostic[]): void {
  const attrs = isPlainRecord(node.attrs) ? node.attrs : undefined;
  const timestamp = attrs?.timestamp;
  if (typeof timestamp !== "string" || !/^\d+$/.test(timestamp)) {
    diagnostics.push({
      severity: "error",
      code: "adf:date-timestamp-format",
      path: `${path}/attrs/timestamp`,
      message: `date.attrs.timestamp must be a UTC epoch millisecond string (got ${JSON.stringify(timestamp)}).`,
      hint: "Use String(Date.UTC(year, monthIndex, day)).",
    });
  }
}

function checkStatusNode(node: AdfNode, path: string, diagnostics: ContentDiagnostic[]): void {
  const attrs = isPlainRecord(node.attrs) ? node.attrs : undefined;
  const color = attrs?.color;
  if (typeof color !== "string" || !VALID_STATUS_COLORS.has(color)) {
    diagnostics.push({
      severity: "error",
      code: "adf:status-invalid-color",
      path: `${path}/attrs/color`,
      message: `Invalid status.attrs.color ${JSON.stringify(color)}.`,
      hint: "Use one of: neutral, purple, blue, red, yellow, green.",
    });
  }
}

function checkMentionNode(node: AdfNode, path: string, diagnostics: ContentDiagnostic[]): void {
  const attrs = isPlainRecord(node.attrs) ? node.attrs : undefined;
  if (typeof attrs?.id !== "string" || attrs.id.trim().length === 0) {
    diagnostics.push({
      severity: "error",
      code: "adf:mention-missing-id",
      path: `${path}/attrs/id`,
      message: "mention.attrs.id must be a non-empty Atlassian accountId string.",
      hint: "Look up the accountId before creating a mention node.",
    });
  }
}

function inspectNode(
  node: AdfNode,
  path: string,
  context: WalkContext,
  diagnostics: ContentDiagnostic[],
): void {
  if (node.type === "text") {
    checkTextNode(node, path, diagnostics);
  } else if (node.type === "codeBlock") {
    checkCodeBlockNode(node, path, diagnostics);
  } else if (node.type === "date") {
    checkDateNode(node, path, diagnostics);
  } else if (node.type === "status") {
    checkStatusNode(node, path, diagnostics);
  } else if (node.type === "mention") {
    checkMentionNode(node, path, diagnostics);
  }

  if (context.insideTableCell && node.type === "expand") {
    diagnostics.push({
      severity: "error",
      code: "adf:expand-in-table-cell",
      path,
      message: "Node 'expand' is not allowed inside tableCell or tableHeader.",
      hint: "Use 'nestedExpand' inside table cells.",
    });
  }

  if (context.checkJiraCompat && CONFLUENCE_STAGE0_NODES.has(node.type)) {
    diagnostics.push({
      severity: "warning",
      code: "adf:confluence-stage0-node",
      path,
      message: `Node '${node.type}' is Confluence-only (stage-0) and Jira REST v3 may reject it.`,
      hint: "Keep this node for Confluence pages, or replace it before sending to Jira.",
    });
  }

  checkContainerChildren(node, path, diagnostics);

  if (!Array.isArray(node.content)) {
    return;
  }

  const childContext: WalkContext = {
    insideTableCell:
      context.insideTableCell || node.type === "tableCell" || node.type === "tableHeader",
    checkJiraCompat: context.checkJiraCompat,
  };
  for (let i = 0; i < node.content.length; i += 1) {
    const child: unknown = node.content[i];
    if (isAdfNode(child)) {
      inspectNode(child, `${path}/content/${i}`, childContext, diagnostics);
    }
  }
}

export function validateConfluenceAdf(
  doc: unknown,
  checkJiraCompat = false,
): ContentValidationResult {
  const diagnostics: ContentDiagnostic[] = [];

  if (!isPlainRecord(doc)) {
    return {
      valid: false,
      format: "adf",
      errors: [
        {
          severity: "error",
          code: "adf:invalid-root",
          path: "#",
          message: "Root ADF value must be a JSON object.",
        },
      ],
      warnings: [],
    };
  }

  if (doc.version !== 1) {
    diagnostics.push({
      severity: "error",
      code: "adf:invalid-version",
      path: "#/version",
      message: `ADF document version must be 1 (got ${JSON.stringify(doc.version)}).`,
    });
  }

  if (doc.type !== "doc") {
    diagnostics.push({
      severity: "error",
      code: "adf:invalid-root-type",
      path: "#/type",
      message: `ADF root type must be "doc" (got ${JSON.stringify(doc.type)}).`,
    });
  }

  if (!Array.isArray(doc.content)) {
    diagnostics.push({
      severity: "error",
      code: "adf:missing-content",
      path: "#/content",
      message: "ADF root document must have a content array.",
    });
  } else {
    inspectNode(
      doc as unknown as AdfNode,
      "#",
      { insideTableCell: false, checkJiraCompat },
      diagnostics,
    );
  }

  return {
    valid: diagnostics.every((item) => item.severity !== "error"),
    format: "adf",
    errors: diagnostics.filter((item) => item.severity === "error"),
    warnings: diagnostics.filter((item) => item.severity === "warning"),
  };
}
