#!/usr/bin/env node
import { readFileSync as e } from "node:fs";
import { resolve as t } from "node:path";
import { pathToFileURL as n } from "node:url";
// scripts/content/types.ts
function r(e) {
	return typeof e == "object" && !!e && !Array.isArray(e);
}
function i(e) {
	return r(e) && typeof e.type == "string";
}
// scripts/content/adf-validator.ts
var a = /* @__PURE__ */ new Set([
	"strong",
	"em",
	"strike",
	"underline",
	"subsup",
	"textColor",
	"backgroundColor"
]), o = /* @__PURE__ */ new Set([
	"listItem",
	"tableCell",
	"tableHeader"
]), s = /* @__PURE__ */ new Set([
	"text",
	"mention",
	"date",
	"status",
	"emoji",
	"hardBreak",
	"inlineCard",
	"placeholder",
	"inlineExtension",
	"mediaInline"
]), c = /* @__PURE__ */ new Set([
	"neutral",
	"purple",
	"blue",
	"red",
	"yellow",
	"green"
]), l = /* @__PURE__ */ new Set([
	"layoutSection",
	"layoutColumn",
	"bodiedExtension",
	"multiBodiedExtension",
	"extension",
	"inlineExtension",
	"syncBlock",
	"bodiedSyncBlock"
]);
function u(e, t, n, d) {
	if (e.type === "text" ? function(e, t, n) {
		typeof e.text == "string" && e.text.length === 0 && n.push({
			severity: "error",
			code: "adf:empty-text",
			path: `${t}/text`,
			message: "Text node cannot contain an empty string.",
			hint: "Remove the empty text node or use an empty paragraph block."
		});
		let i = function(e) {
			if (!Array.isArray(e.marks)) return [];
			let t = [];
			for (let n of e.marks) r(n) && typeof n.type == "string" && t.push(n.type);
			return t;
		}(e);
		if (i.includes("code")) {
			let e = i.filter((e) => a.has(e));
			e.length > 0 && n.push({
				severity: "error",
				code: "adf:code-mark-conflict",
				path: `${t}/marks`,
				message: `Mark 'code' conflicts with ${e.join(", ")}.`,
				hint: "Use 'code' alone, or only with 'link' or 'annotation'."
			});
		}
	}(e, t, d) : e.type === "codeBlock" ? function(e, t, n) {
		if (Array.isArray(e.marks) && e.marks.length > 0 && n.push({
			severity: "error",
			code: "adf:codeblock-marks",
			path: `${t}/marks`,
			message: "codeBlock cannot carry marks.",
			hint: "Remove the marks array from codeBlock."
		}), Array.isArray(e.content)) for (let i = 0; i < e.content.length; i += 1) {
			let a = e.content[i];
			r(a) && Array.isArray(a.marks) && a.marks.length > 0 && n.push({
				severity: "error",
				code: "adf:codeblock-marks",
				path: `${t}/content/${i}/marks`,
				message: "Text nodes inside codeBlock cannot carry marks.",
				hint: "Remove all marks from text inside codeBlock."
			});
		}
	}(e, t, d) : e.type === "date" ? function(e, t, n) {
		let i = (r(e.attrs) ? e.attrs : void 0)?.timestamp;
		typeof i == "string" && /^\d+$/.test(i) || n.push({
			severity: "error",
			code: "adf:date-timestamp-format",
			path: `${t}/attrs/timestamp`,
			message: `date.attrs.timestamp must be a UTC epoch millisecond string (got ${JSON.stringify(i)}).`,
			hint: "Use String(Date.UTC(year, monthIndex, day))."
		});
	}(e, t, d) : e.type === "status" ? function(e, t, n) {
		let i = (r(e.attrs) ? e.attrs : void 0)?.color;
		typeof i == "string" && c.has(i) || n.push({
			severity: "error",
			code: "adf:status-invalid-color",
			path: `${t}/attrs/color`,
			message: `Invalid status.attrs.color ${JSON.stringify(i)}.`,
			hint: "Use one of: neutral, purple, blue, red, yellow, green."
		});
	}(e, t, d) : e.type === "mention" && function(e, t, n) {
		let i = r(e.attrs) ? e.attrs : void 0;
		(typeof i?.id != "string" || i.id.trim().length === 0) && n.push({
			severity: "error",
			code: "adf:mention-missing-id",
			path: `${t}/attrs/id`,
			message: "mention.attrs.id must be a non-empty Atlassian accountId string.",
			hint: "Look up the accountId before creating a mention node."
		});
	}(e, t, d), n.insideTableCell && e.type === "expand" && d.push({
		severity: "error",
		code: "adf:expand-in-table-cell",
		path: t,
		message: "Node 'expand' is not allowed inside tableCell or tableHeader.",
		hint: "Use 'nestedExpand' inside table cells."
	}), n.checkJiraCompat && l.has(e.type) && d.push({
		severity: "warning",
		code: "adf:confluence-stage0-node",
		path: t,
		message: `Node '${e.type}' is Confluence-only (stage-0) and Jira REST v3 may reject it.`,
		hint: "Keep this node for Confluence pages, or replace it before sending to Jira."
	}), function(e, t, n) {
		if (o.has(e.type) && Array.isArray(e.content)) for (let r = 0; r < e.content.length; r += 1) {
			let a = e.content[r];
			i(a) && s.has(a.type) && n.push({
				severity: "error",
				code: "adf:inline-in-block-container",
				path: `${t}/content/${r}`,
				message: `Inline node '${a.type}' cannot sit directly inside '${e.type}'.`,
				hint: `Wrap '${a.type}' in a paragraph block.`
			});
		}
	}(e, t, d), !Array.isArray(e.content)) return;
	let f = {
		insideTableCell: n.insideTableCell || e.type === "tableCell" || e.type === "tableHeader",
		checkJiraCompat: n.checkJiraCompat
	};
	for (let n = 0; n < e.content.length; n += 1) {
		let r = e.content[n];
		i(r) && u(r, `${t}/content/${n}`, f, d);
	}
}
function d(e, t = !1) {
	let n = [];
	return r(e) ? (e.version !== 1 && n.push({
		severity: "error",
		code: "adf:invalid-version",
		path: "#/version",
		message: `ADF document version must be 1 (got ${JSON.stringify(e.version)}).`
	}), e.type !== "doc" && n.push({
		severity: "error",
		code: "adf:invalid-root-type",
		path: "#/type",
		message: `ADF root type must be "doc" (got ${JSON.stringify(e.type)}).`
	}), Array.isArray(e.content) ? u(e, "#", {
		insideTableCell: !1,
		checkJiraCompat: t
	}, n) : n.push({
		severity: "error",
		code: "adf:missing-content",
		path: "#/content",
		message: "ADF root document must have a content array."
	}), {
		valid: n.every((e) => e.severity !== "error"),
		format: "adf",
		errors: n.filter((e) => e.severity === "error"),
		warnings: n.filter((e) => e.severity === "warning")
	}) : {
		valid: !1,
		format: "adf",
		errors: [{
			severity: "error",
			code: "adf:invalid-root",
			path: "#",
			message: "Root ADF value must be a JSON object."
		}],
		warnings: []
	};
}
// scripts/content/storage-validator.ts
var f = /* @__PURE__ */ new Set([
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
	"wbr"
]), p = /^&(?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/, m = /\bon[a-z]+\s*=/i, h = /\bac:name\s*=\s*(?:"([^"]*)"|'([^']*)')/;
function g(e, t) {
	let n = 1;
	for (let r = 0; r < t && r < e.length; r += 1) e[r] === "\n" && (n += 1);
	return n;
}
function _(e, t, n, r) {
	for (let i = 0; i < e.length; i += 1) {
		if (e[i] !== "&") continue;
		let a = e.slice(i);
		if (!p.test(a)) {
			let e = g(n, t + i);
			r.push({
				severity: "error",
				code: "storage:unescaped-ampersand",
				path: `line:${e}`,
				message: "Unescaped '&' found outside XML entity or CDATA.",
				hint: "Replace '&' with '&amp;' or wrap code in <![CDATA[...]]>."
			});
		}
	}
}
function v(e, t, n, r) {
	if (e === "ac:structured-macro" || e === "ac:parameter") {
		let i = h.exec(t), a = i?.[1] ?? i?.[2] ?? "";
		i && a.trim().length !== 0 || r.push({
			severity: "error",
			code: "storage:missing-ac-name",
			path: `line:${n}`,
			message: `<${e}> requires a non-empty ac:name attribute.`,
			hint: `Add ac:name="..." to <${e}>.`
		});
	}
	e === "script" && r.push({
		severity: "error",
		code: "storage:forbidden-script",
		path: `line:${n}`,
		message: "Confluence storage XHTML does not allow <script> tags.",
		hint: "Remove the <script> element."
	}), m.test(t) && r.push({
		severity: "warning",
		code: "storage:inline-event-handler",
		path: `line:${n}`,
		message: `Inline event handler attribute detected on <${e}>.`,
		hint: "Confluence strips inline event handlers on save. Remove the attribute."
	});
}
function y(e, t) {
	let n;
	for (let r = t; r < e.length; r += 1) {
		let t = e[r];
		if (n !== void 0) t === n && (n = void 0);
		else if (t === "\"" || t === "'") n = t;
		else if (t === ">") return r;
	}
	return -1;
}
function b(e) {
	let t = [], n = [], r = 0;
	for (; r < e.length;) {
		let i = e.indexOf("<", r);
		if (i === -1) {
			_(e.slice(r), r, e, t);
			break;
		}
		if (i > r && _(e.slice(r, i), r, e, t), e.startsWith("<!--", i)) {
			let n = e.indexOf("-->", i + 4);
			if (n === -1) {
				t.push({
					severity: "error",
					code: "storage:unclosed-comment",
					path: `line:${g(e, i)}`,
					message: "Unclosed XML comment."
				});
				break;
			}
			r = n + 3;
			continue;
		}
		if (e.startsWith("<![CDATA[", i)) {
			let n = e.indexOf("]]>", i + 9);
			if (n === -1) {
				t.push({
					severity: "error",
					code: "storage:unclosed-cdata",
					path: `line:${g(e, i)}`,
					message: "Unclosed CDATA section."
				});
				break;
			}
			r = n + 3;
			continue;
		}
		let a = y(e, i + 1);
		if (a === -1) {
			t.push({
				severity: "error",
				code: "storage:unclosed-tag",
				path: `line:${g(e, i)}`,
				message: "Unclosed tag delimiter '<' without matching '>'."
			});
			break;
		}
		let o = e.slice(i + 1, a).trim(), s = g(e, i);
		if (r = a + 1, o.startsWith("?") || o.startsWith("!")) continue;
		if (o.startsWith("/")) {
			let r = o.slice(1).trim().toLowerCase(), i = n.pop();
			i ? i.name !== r && t.push({
				severity: "error",
				code: "storage:mismatched-close-tag",
				path: `line:${s}`,
				message: `Closing tag </${r}> does not match open tag <${i.name}> from line ${g(e, i.offset)}.`
			}) : t.push({
				severity: "error",
				code: "storage:unexpected-close-tag",
				path: `line:${s}`,
				message: `Unexpected closing tag </${r}> with no matching open tag.`
			});
			continue;
		}
		let c = o.endsWith("/"), l = c ? o.slice(0, -1).trim() : o, u = l.search(/\s/), d = (u === -1 ? l : l.slice(0, u)).toLowerCase();
		v(d, u === -1 ? "" : l.slice(u + 1), s, t), !c && !f.has(d) && n.push({
			name: d,
			offset: i
		});
	}
	for (let r of n) t.push({
		severity: "error",
		code: "storage:unclosed-element",
		path: `line:${g(e, r.offset)}`,
		message: `Element <${r.name}> is not closed.`,
		hint: `Add </${r.name}> or use self-closing syntax <${r.name} />.`
	});
	return {
		valid: t.every((e) => e.severity !== "error"),
		format: "storage",
		errors: t.filter((e) => e.severity === "error"),
		warnings: t.filter((e) => e.severity === "warning")
	};
}
// scripts/content/content-cli.ts
var x = "Usage:\n  node content-cli.mjs validate-adf [file.json] [--json] [--check-jira-compat]\n  node content-cli.mjs validate-storage [file.html] [--json]\n  node content-cli.mjs --help";
function S(t) {
	return e(t || 0, "utf8");
}
function C(e, t) {
	let n, r = !1, i = !1;
	for (let a of e) if (a === "--json") r = !0;
	else if (t && a === "--check-jira-compat") i = !0;
	else {
		if (a.startsWith("-") || n !== void 0) return;
		n = a;
	}
	return {
		filePath: n,
		json: r,
		checkJiraCompat: i
	};
}
function w(e) {
	for (let t of e.warnings) process.stderr.write(`Warning [${t.code}] ${t.path}: ${t.message}${t.hint ? ` (${t.hint})` : ""}
`);
	if (e.valid) {
		let t = e.format === "adf" ? "Confluence ADF v1 document" : "Confluence storage XHTML";
		process.stdout.write(`Valid ${t}.
`);
	} else for (let t of e.errors) process.stderr.write(`Error [${t.code}] ${t.path}: ${t.message}${t.hint ? ` (${t.hint})` : ""}
`);
}
function T(e) {
	if (e.includes("--help") || e.includes("-h")) return process.stdout.write(`${x}
`), 0;
	let t = e[0];
	return t === "validate-storage" ? function(e) {
		let t = C(e, !1);
		if (!t) return process.stderr.write(`${x}
`), 1;
		try {
			let e = b(S(t.filePath));
			return t.json ? process.stdout.write(`${JSON.stringify(e, null, 2)}
`) : w(e), +!e.valid;
		} catch (e) {
			return process.stderr.write(`Error: ${e instanceof Error ? e.message : String(e)}
`), 1;
		}
	}(e.slice(1)) : t === "validate-adf" ? function(e) {
		let t = C(e, !0);
		if (!t) return process.stderr.write(`${x}
`), 1;
		try {
			let e = d(JSON.parse(S(t.filePath)), t.checkJiraCompat);
			return t.json ? process.stdout.write(`${JSON.stringify(e, null, 2)}
`) : w(e), +!e.valid;
		} catch (e) {
			return process.stderr.write(`Error: ${e instanceof Error ? e.message : String(e)}
`), 1;
		}
	}(e.slice(1)) : (process.stderr.write(`${x}
`), 1);
}
process.argv[1] && import.meta.url === n(t(process.argv[1])).href && (process.exitCode = T(process.argv.slice(2)));
export { T as runCli };
