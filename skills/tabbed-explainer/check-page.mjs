#!/usr/bin/env node
// Checks a tabbed-explainer page before it is published.
//
//   node <the skill's folder>/check-page.mjs <page.html>
//   node <the skill's folder>/check-page.mjs --template page-template.html
//
// It checks the file itself: the skill-page stamp on the line after <title>, and any of the
// template's {{PLACEHOLDER}}s left outside <script> and <pre> (so a Helm or Go-template example in a
// decision or a pre.code passes). On a page with a Decisions tab it also runs the page's DECISIONS
// data block and the pure half of its renderer (window.TE) with no browser, and prints every problem
// TE.problems finds: duplicate or malformed ids, a rec that is not a whole number or not one of its
// options, an unknown field, a visual missing from #decision-visuals, named twice or named by
// nothing, and so on. Those data problems are what the page shows in its red banner. It also
// reports any element the Decisions panel is drawn into (TE.ANCHORS) that is missing. Exit code 1
// when anything is wrong.
// A version 1 page (no stamp and no DECISIONS data block) gets a warning and exit 0: it is either
// updated or kept by hand (SKILL.md, Page version), and this check doesn't apply to it.
// --template is for checking the template itself: its {{placeholders}} and its sample decisions
// (sample: true) are warnings instead of problems.
// --by-hand is for a page page-versions.md keeps by hand: an older stamp of this skill is then a
// warning, not a problem, and the page's data is still checked with its own renderer.
import { readFileSync } from "node:fs";
import vm from "node:vm";

// The stamp the template carries. Bump it together with the template's stamp.
const CURRENT = "tabbed-explainer@2";

const args = process.argv.slice(2);
const isTemplate = args.includes("--template");
const byHand = args.includes("--by-hand");
const file = args.find((a) => !a.startsWith("--"));
if (!file) {
  console.error("usage: node check-page.mjs [--template] [--by-hand] <page.html>");
  process.exit(2);
}
const page = readFileSync(file, "utf8");
const problems = [];
const warnings = [];
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// A browser ends a script element at the first "</script" followed by whitespace, "/" or ">", in any
// case, so the blocks are read the same way: a field holding one shows up as a block that doesn't run.
const SCRIPT_END = /<\/script(?=[\s/>])/i;
function script(id) {
  const open = page.match(new RegExp(`<script\\b[^>]*\\sid="${id}"[^>]*>`, "i"));
  if (!open) return null;
  const start = open.index + open[0].length;
  const end = page.slice(start).search(SCRIPT_END);
  return end < 0 ? page.slice(start) : page.slice(start, start + end);
}

const hasTab = /id="tab-decisions"/.test(page);
const data = script("decisions-data");
const render = script("decisions-render");
const STAMP = /<meta name="skill-page" content="([^"]*)">/;
const stamp = (page.match(STAMP) || [])[1];

if (!stamp && data === null) {
  console.log(`${file}: no skill-page stamp, no DECISIONS data block` +
    `${hasTab ? ", a hand-written Decisions tab" : ""}.`);
  console.log("Warning: version 1 page (no stamp, no data block). If page-versions.md keeps it by hand, " +
    "this check doesn't apply; otherwise update it (SKILL.md, Page version).");
  process.exit(0);
}

const lines = page.split("\n");
// The <title> element's own line (a comment may mention "<title>" without closing it).
const titleAt = lines.findIndex((l) => /<title>[^<]*<\/title>/i.test(l));
const title = titleAt < 0 ? null : lines[titleAt].match(/<title>([^<]*)<\/title>/i)[1];
if (!title || !title.trim()) problems.push("The page has no <title>.");
const stampTag = `<meta name="skill-page" content="${CURRENT}">`;
if (!stamp) problems.push(`No skill-page stamp: put ${stampTag} on the line after <title>.`);
else if (stamp !== CURRENT) {
  const [skill, currentN] = CURRENT.split("@");
  // An older version of this skill: a page kept by hand keeps the stamp it was built with.
  const older = new RegExp(`^${skill}@(\\d+)$`).test(stamp) && Number(stamp.split("@")[1]) < Number(currentN);
  if (older && byHand) warnings.push(`kept by hand at ${stamp} (this template is ${CURRENT}); the stamp is not checked.`);
  else if (older) problems.push(`The stamp says ${stamp}; this template is ${CURRENT}. If page-versions.md keeps this page ` +
    "by hand, run the check with --by-hand; otherwise update it (SKILL.md, Page version).");
  else problems.push(`The stamp says ${stamp}; this template is ${CURRENT}: write ${stampTag}.`);
}
else if (titleAt < 0 || !STAMP.test(lines[titleAt + 1] || "")) problems.push("The skill-page stamp must be on the line right after <title>.");

// Only the template's own placeholder shape counts ({{ then a word, up to }}), and only outside
// <script> and <pre>, so code examples such as {{ .Values.image }} pass. One left-to-right pass also
// drops HTML comments, so a "<script>" mentioned in a comment doesn't hide the markup after it.
const outside = page.replace(
  /<!--[\s\S]*?(?:-->|$)|<script\b[^>]*>[\s\S]*?(?:<\/script(?=[\s/>])|$)|<pre\b[^>]*>[\s\S]*?(?:<\/pre\s*>|$)/gi, "");
const left = outside.match(/\{\{[A-Za-z][^{}<>\n]*\}\}/g) || [];
if (left.length) {
  const msg = `${plural(left.length, "{{placeholder}}")} left in the file: ${[...new Set(left)].join(", ")}`;
  (isTemplate ? warnings : problems).push(msg);
}

// The ids of the elements directly inside #decision-visuals (each a kit visual's figure). A small tag
// scanner keeps track of nesting and skips <script> and <style> bodies.
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
function holderIds() {
  const open = page.match(/<div\b[^>]*\sid="decision-visuals"[^>]*>/i);
  if (!open) return [];
  const ids = [];
  const tag = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)([^>]*)>/g;
  tag.lastIndex = open.index + open[0].length;
  let depth = 0;
  let m;
  while ((m = tag.exec(page))) {
    if (!m[2]) continue;
    const name = m[2].toLowerCase();
    if (m[1]) {
      if (depth === 0) break;
      depth--;
      continue;
    }
    if (depth === 0 && name !== "script") {
      const id = (m[3].match(/\sid="([^"]*)"/) || [])[1];
      if (id) ids.push(id);
    }
    if (VOID.has(name) || m[3].endsWith("/")) continue;
    depth++;
    if (name === "script" || name === "style") {
      const end = page.slice(tag.lastIndex).search(name === "script" ? SCRIPT_END : /<\/style\s*>/i);
      tag.lastIndex = end < 0 ? page.length : tag.lastIndex + end;
    }
  }
  return ids;
}

let summary = "no Decisions tab";
if (hasTab && data === null) {
  summary = "a Decisions tab but no DECISIONS data block";
  problems.push("The page has a Decisions tab but no DECISIONS data block.");
} else if (data !== null && render === null) {
  summary = "a DECISIONS data block but no renderer";
  problems.push("The page has a DECISIONS data block but no decisions-render script.");
} else if (data !== null) {
  summary = "DECISIONS data block did not run";
  const window = {};
  const context = vm.createContext({ window, console });
  let ran = false;
  try {
    vm.runInContext(data, context, { filename: "decisions-data" });
    ran = true;
  } catch (e) {
    problems.push(`The DECISIONS data block does not run (${e.message}). Look for a syntax error, or "</script" ` +
      "in any case inside a field: the browser ends the block there.");
  }
  if (ran && (!window.DECISIONS || typeof window.DECISIONS !== "object")) {
    problems.push("The DECISIONS data block ran but set no window.DECISIONS object.");
  } else if (ran) {
    let drew = false;
    try {
      vm.runInContext(render, context, { filename: "decisions-render" });
      drew = true;
    } catch (e) {
      problems.push(`The decisions-render script does not run (${e.message}). Copy it back from page-template.html.`);
    }
    // A renderer cut short (e.g. by a "</script" in a comment) runs but defines nothing.
    if (drew && (!window.TE || typeof window.TE.problems !== "function")) {
      problems.push("The decisions-render script ran but set no window.TE: it is cut short or damaged. Copy it back from page-template.html.");
      drew = false;
    }
    if (!drew) summary = "decisions-render did not run";
  }
  if (ran && window.TE && typeof window.TE.problems === "function" && window.DECISIONS && typeof window.DECISIONS === "object") {
    const D = window.DECISIONS;
    const TE = window.TE;
    for (const p of TE.problems(D, { hasTab, visuals: holderIds() })) {
      if (isTemplate && /^DECISIONS still holds the template's sample/.test(p)) warnings.push(p);
      else problems.push(p);
    }
    if (typeof TE.warnings === "function") warnings.push(...TE.warnings(D));
    // The ids the drawing half fills: one deleted by hand makes that part of the tab fail to draw.
    if (hasTab) {
      for (const id of TE.ANCHORS || []) {
        if (!new RegExp(`\\sid="${id}"`).test(page)) problems.push(`The Decisions panel lost its id="${id}" element; copy it back from the template.`);
      }
    }
    const ds = TE.arr(D, "decisions");
    const recs = ds.map((d) => `${d && d.id}:${d && d.rec}`).join(" ");
    summary = `${plural(ds.length, "decision")} (recommended ${recs || "none"}), ` +
      `${TE.arr(D, "settled").length} settled, ${TE.arr(D, "glossary").length} glossary, ` +
      `page "${D.page}" rev ${D.rev} round ${D.round}`;
  }
}

console.log(`${file}: ${stamp || "no skill-page stamp"}; ${summary}.`);
for (const w of warnings) console.log(`Warning: ${w}`);
if (problems.length) {
  console.log(`\n${plural(problems.length, "problem")}:`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log("No problems.");
