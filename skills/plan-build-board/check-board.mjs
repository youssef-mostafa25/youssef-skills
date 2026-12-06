#!/usr/bin/env node
// Checks a plan-build-board page before it is published.
//
//   node <the skill's folder>/check-board.mjs <board.html> [--template] [--by-hand]
//
// It runs the board's own BOARD data block and the pure half of its renderer (window.LB)
// with no browser, then prints every problem LB.problems finds: unknown statuses, a task
// pointing at a job that does not exist, a PR with no jobs, two tasks sharing a Queue rank,
// a create command without --no-track, and so on. The page shows those data problems in a
// red banner; this check also checks the file itself: the version stamp, PR body blocks that
// end early, and sample data left in. Exit code 1 when anything is wrong.
//
// --template is for the skill's own template.html, whose sample data is allowed.
// A version 1 board (no stamp and no data block) gets a warning and exit 0, because a board
// kept by hand is edited the old way (SKILL.md, Page version).
// --by-hand is for a board page-versions.md keeps by hand: an older stamp of this skill is then a
// warning, not a problem, and the board's data is still checked with its own drawing script.
import { readFileSync } from "node:fs";
import vm from "node:vm";

// The stamp the current template carries. Bump it with the template's stamp.
const CURRENT = "plan-build-board@3";

const args = process.argv.slice(2);
const isTemplate = args.includes("--template");
const byHand = args.includes("--by-hand");
const file = args.find((a) => !a.startsWith("--"));
if (!file) {
  console.error("usage: node check-board.mjs <board.html> [--template] [--by-hand]");
  process.exit(2);
}
const page = readFileSync(file, "utf8");

// A browser ends a script element at the first "</script" followed by whitespace, "/" or
// ">", in any case, so the blocks are read the same way.
const SCRIPT_END = /<\/script(?=[\s\/>])/i;
function scripts(startTag) {
  const found = [];
  const re = new RegExp(startTag.source, "gi");
  let m;
  while ((m = re.exec(page))) {
    const from = m.index + m[0].length;
    const end = page.slice(from).search(SCRIPT_END);
    const to = end < 0 ? page.length : from + end;
    // What follows the end tag: the rest of a block that ended early shows up as text here.
    const close = page.indexOf(">", to);
    const after = close < 0 ? "" : page.slice(close + 1).replace(/^\s+/, "");
    found.push({ m, text: page.slice(from, to), endedEarly: after !== "" && after[0] !== "<" });
    re.lastIndex = to;
  }
  return found;
}
// A literal "</script" inside a block that is also its last text leaves nothing behind
// for endedEarly to see, but it always leaves an end tag outside any block: walk the page
// as a browser does (a start tag runs to the first end tag) and count those orphans.
function orphanScriptEnds() {
  const start = /<script\b[^>]*>/gi, end = /<\/script(?=[\s\/>])/gi;
  let at = 0, orphans = 0;
  for (;;) {
    start.lastIndex = at; end.lastIndex = at;
    const s = start.exec(page), e = end.exec(page);
    if (!e) return orphans;
    if (!s || e.index < s.index) { orphans++; at = e.index + 1; continue; }
    end.lastIndex = s.index + s[0].length;
    const close = end.exec(page);
    if (!close) return orphans;
    at = close.index + 1;
  }
}
const orphanEnds = orphanScriptEnds();
function plural(n, word) { return `${n} ${word}${n === 1 ? "" : "s"}`; }
function lineOf(i) { return page.slice(0, i).split("\n").length; }

const data = scripts(/<script id="board-data">/)[0];
const render = scripts(/<script id="board-render">/)[0];
const stamps = [...page.matchAll(/<meta name="skill-page" content="([^"]*)">/g)];

if (!data && !stamps.length) {
  console.log(`${file}: Warning: version 1 page (no stamp, no data block). If page-versions.md keeps it ` +
    "by hand, this check doesn't apply; otherwise update it (SKILL.md, Page version).");
  process.exit(0);
}
if (!data || !render) {
  console.error(`${file}: no ${!data ? "board-data" : "board-render"} script, though the page has a version stamp. ` +
    "Rebuild it from template.html (SKILL.md, Page version).");
  process.exit(1);
}

const window = {};
const context = vm.createContext({ window, console });
try {
  vm.runInContext(data.text, context, { filename: "board-data" });
} catch (e) {
  // A "</script" inside a field ends the block early, which shows up here as a syntax error.
  console.error(`BOARD data does not run: ${e.message}`);
  console.error("Look for a syntax error, or \"</script\" inside a field: the block stops there and the rest shows as text on the page.");
  process.exit(1);
}
if (!window.BOARD || typeof window.BOARD !== "object") {
  console.error("BOARD data ran but set no window.BOARD object.");
  process.exit(1);
}
try {
  vm.runInContext(render.text, context, { filename: "board-render" });
} catch (e) {
  console.error(`board-render does not run: ${e.message}`);
  console.error("Rebuild it from template.html (SKILL.md, Page version).");
  process.exit(1);
}
// A drawing block cut short (e.g. by a "</script" in a comment) runs but defines nothing.
if (!window.LB || typeof window.LB.problems !== "function") {
  console.error("board-render ran but set no window.LB: the block is cut short or damaged. " +
    "Rebuild it from template.html (SKILL.md, Page version).");
  process.exit(1);
}

// Body blocks in page order, duplicates kept, whatever order the attributes are written in.
const bodyBlocks = scripts(/<script\b[^>]*\bdata-pr-body="\d+"[^>]*>/).map((b) => ({
  ...b, n: Number(b.m[0].match(/data-pr-body="(\d+)"/)[1]), sample: /\bdata-sample\b/.test(b.m[0]),
}));
const problems = window.LB.problems(window.BOARD, bodyBlocks.map((b) => b.n));
for (const b of bodyBlocks) {
  if (b.endedEarly) {
    problems.push(`PR ${b.n}'s body block ends early at a "</script" on line ${lineOf(b.m.index + b.m[0].length + b.text.length)}: ` +
      "write it as \"<\\/script\" (the page shows and copies it as \"</script\").");
  }
  if (b.sample && !isTemplate) {
    problems.push(`PR ${b.n}'s body block is the template's sample (data-sample): delete it, or replace its text and drop data-sample.`);
  }
}
if (orphanEnds > 0) {
  problems.push(`${plural(orphanEnds, '"</script" end tag')} outside any script block: a field or a PR body ` +
    "contains a literal \"</script\", which ends its block early. Write it as \"<\\/script\".");
}
if (window.BOARD.sample === true && !isTemplate) {
  problems.push("BOARD still has sample: true: replace the template's sample data with this board's, then delete that line.");
}

// The version stamp tells a later session which template drew this board.
const titleLine = page.split("\n").findIndex((l) => /<title>/.test(l));
const afterTitle = titleLine < 0 ? "" : (page.split("\n")[titleLine + 1] || "").trim();
const stampTag = `<meta name="skill-page" content="${CURRENT}">`;
const [skill, currentN] = CURRENT.split("@");
const wrongStamp = stamps.find((s) => s[1] !== CURRENT);
// An older version of this skill: a board kept by hand keeps the stamp it was built with.
const older = !!wrongStamp && new RegExp(`^${skill}@(\\d+)$`).test(wrongStamp[1]) &&
  Number(wrongStamp[1].split("@")[1]) < Number(currentN);
const keptByHand = "If page-versions.md keeps this board by hand, run the check with --by-hand; " +
  "otherwise update it (SKILL.md, Page version).";
if (!stamps.length) {
  problems.push(`No version stamp: put ${stampTag} on the line after the <title>.`);
} else if (older && byHand) {
  console.log(`Warning: kept by hand at "${wrongStamp[1]}" (this template is ${CURRENT}); the stamp is not checked.`);
} else if (wrongStamp) {
  problems.push(`The version stamp says "${wrongStamp[1]}"; this template is ${CURRENT}.${older ? " " + keptByHand : ""}`);
} else if (afterTitle !== stampTag) {
  problems.push(`The version stamp must be on the line after the <title>: ${stampTag}`);
}

const B = window.BOARD;
const LB = window.LB;
const counts = LB.counts(B);
const tally = LB.STATUS_ORDER.filter((s) => counts[s]).map((s) => `${LB.STATUS[s]} ${counts[s]}`).join(", ");
console.log(`${file}: ${plural(LB.arr(B, "tasks").length, "task")} (${tally || "none"}), ${plural(LB.arr(B, "jobs").length, "job")}, ` +
  `${plural(LB.arr(B, "prs").length, "PR")}, ${plural(LB.arr(B, "issues").length, "issue")}, ${LB.queue(B).length} in the Queue.`);

const title = (page.match(/<title>([\s\S]*?)<\/title>/) || [])[1];
if (!title || title.trim() === "Plan Build Board") {
  console.log("Warning: the <title> is still the template's; give the board its own two-to-four-word name.");
}

if (problems.length) {
  console.log(`\n${plural(problems.length, "problem")}:`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log("No problems.");
