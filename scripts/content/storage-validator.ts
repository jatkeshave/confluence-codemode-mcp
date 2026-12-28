import type { ContentDiagnostic, ContentValidationResult } from "./types.js";

const VOID_HTML_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

const ENTITY_PATTERN = /^&(?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/;
const EVENT_HANDLER_PATTERN = /\bon[a-z]+\s*=/i;
const AC_NAME_PATTERN = /\bac:name\s*=\s*(?:"([^"]*)"|'([^']*)')/;

interface OpenTag {
  name: string;
  offset: number;
}

function lineNumberAt(source: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < source.length; i += 1) {
    if (source[i] === "\n") {
      line += 1;
    }
  }
  return line;
}

function checkRawAmpersands(
  text: string,
  baseOffset: number,
  source: string,
  diagnostics: ContentDiagnostic[],
): void {
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] !== "&") {
      continue;
    }
    const slice = text.slice(i);
    if (!ENTITY_PATTERN.test(slice)) {
      const line = lineNumberAt(source, baseOffset + i);
      diagnostics.push({
        severity: "error",
        code: "storage:unescaped-ampersand",
        path: `line:${line}`,
        message: "Unescaped '&' found outside XML entity or CDATA.",
        hint: "Replace '&' with '&amp;' or wrap code in <![CDATA[...]]>.",
      });
    }
  }
}

function checkMacroTag(
  tagName: string,
  attrText: string,
  line: number,
  diagnostics: ContentDiagnostic[],
): void {
  if (tagName === "ac:structured-macro" || tagName === "ac:parameter") {
    const match = AC_NAME_PATTERN.exec(attrText);
    const nameValue = match?.[1] ?? match?.[2] ?? "";
    if (!match || nameValue.trim().length === 0) {
      diagnostics.push({
        severity: "error",
        code: "storage:missing-ac-name",
        path: `line:${line}`,
        message: `<${tagName}> requires a non-empty ac:name attribute.`,
        hint: `Add ac:name="..." to <${tagName}>.`,
      });
    }
  }

  if (tagName === "script") {
    diagnostics.push({
      severity: "error",
      code: "storage:forbidden-script",
      path: `line:${line}`,
      message: "Confluence storage XHTML does not allow <script> tags.",
      hint: "Remove the <script> element.",
    });
  }

  if (EVENT_HANDLER_PATTERN.test(attrText)) {
    diagnostics.push({
      severity: "warning",
      code: "storage:inline-event-handler",
      path: `line:${line}`,
      message: `Inline event handler attribute detected on <${tagName}>.`,
      hint: "Confluence strips inline event handlers on save. Remove the attribute.",
    });
  }
}

function findNextTagEnd(source: string, start: number): number {
  let quote: string | undefined;
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (quote !== undefined) {
      if (ch === quote) {
        quote = undefined;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === ">") {
      return i;
    }
  }
  return -1;
}

export function validateConfluenceStorage(source: string): ContentValidationResult {
  const diagnostics: ContentDiagnostic[] = [];
  const stack: OpenTag[] = [];
  let cursor = 0;

  while (cursor < source.length) {
    const nextLt = source.indexOf("<", cursor);
    if (nextLt === -1) {
      checkRawAmpersands(source.slice(cursor), cursor, source, diagnostics);
      break;
    }

    if (nextLt > cursor) {
      checkRawAmpersands(source.slice(cursor, nextLt), cursor, source, diagnostics);
    }

    if (source.startsWith("<!--", nextLt)) {
      const endComment = source.indexOf("-->", nextLt + 4);
      if (endComment === -1) {
        diagnostics.push({
          severity: "error",
          code: "storage:unclosed-comment",
          path: `line:${lineNumberAt(source, nextLt)}`,
          message: "Unclosed XML comment.",
        });
        break;
      }
      cursor = endComment + 3;
      continue;
    }

    if (source.startsWith("<![CDATA[", nextLt)) {
      const endCdata = source.indexOf("]]>", nextLt + 9);
      if (endCdata === -1) {
        diagnostics.push({
          severity: "error",
          code: "storage:unclosed-cdata",
          path: `line:${lineNumberAt(source, nextLt)}`,
          message: "Unclosed CDATA section.",
        });
        break;
      }
      cursor = endCdata + 3;
      continue;
    }

    const tagEnd = findNextTagEnd(source, nextLt + 1);
    if (tagEnd === -1) {
      diagnostics.push({
        severity: "error",
        code: "storage:unclosed-tag",
        path: `line:${lineNumberAt(source, nextLt)}`,
        message: "Unclosed tag delimiter '<' without matching '>'.",
      });
      break;
    }

    const rawTag = source.slice(nextLt + 1, tagEnd).trim();
    const line = lineNumberAt(source, nextLt);
    cursor = tagEnd + 1;

    if (rawTag.startsWith("?") || rawTag.startsWith("!")) {
      continue;
    }

    if (rawTag.startsWith("/")) {
      const closeName = rawTag.slice(1).trim().toLowerCase();
      const top = stack.pop();
      if (!top) {
        diagnostics.push({
          severity: "error",
          code: "storage:unexpected-close-tag",
          path: `line:${line}`,
          message: `Unexpected closing tag </${closeName}> with no matching open tag.`,
        });
      } else if (top.name !== closeName) {
        diagnostics.push({
          severity: "error",
          code: "storage:mismatched-close-tag",
          path: `line:${line}`,
          message: `Closing tag </${closeName}> does not match open tag <${top.name}> from line ${lineNumberAt(source, top.offset)}.`,
        });
      }
      continue;
    }

    const selfClosing = rawTag.endsWith("/");
    const cleanTag = selfClosing ? rawTag.slice(0, -1).trim() : rawTag;
    const spaceIdx = cleanTag.search(/\s/);
    const tagName = (spaceIdx === -1 ? cleanTag : cleanTag.slice(0, spaceIdx)).toLowerCase();
    const attrText = spaceIdx === -1 ? "" : cleanTag.slice(spaceIdx + 1);

    checkMacroTag(tagName, attrText, line, diagnostics);

    if (!selfClosing && !VOID_HTML_TAGS.has(tagName)) {
      stack.push({ name: tagName, offset: nextLt });
    }
  }

  for (const unclosed of stack) {
    diagnostics.push({
      severity: "error",
      code: "storage:unclosed-element",
      path: `line:${lineNumberAt(source, unclosed.offset)}`,
      message: `Element <${unclosed.name}> is not closed.`,
      hint: `Add </${unclosed.name}> or use self-closing syntax <${unclosed.name} />.`,
    });
  }

  return {
    valid: diagnostics.every((item) => item.severity !== "error"),
    format: "storage",
    errors: diagnostics.filter((item) => item.severity === "error"),
    warnings: diagnostics.filter((item) => item.severity === "warning"),
  };
}
