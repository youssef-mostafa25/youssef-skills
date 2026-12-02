#!/usr/bin/env node
// Checks a merge review page before it is published.
//
//   node <the skill's folder>/check-review.mjs <review.html>
//   node <the skill's folder>/check-review.mjs --template merge-review-template.html
//
// It runs the page's REVIEW data block and the pure half of its drawing script (window.MR)
// with no browser, then prints every problem MR.problems finds: an issue decided in a card
// that does not exist, a critical issue no decision covers, a rec that is not one of its
// card's options, two decisions sharing an id, an unknown severity or verdict, and so on.
// The page shows the data's problems in a red banner; this check also checks the file itself
// (the version stamp, a data block cut short by "</script"). Exit code 1 when anything is wrong.
//
// --template is for checking the template itself: its sample data (sample: true) is reported
// as a warning instead of a problem. A version 1 page (no stamp and no data block) gets a
// warning and exit code 0, since a page kept by hand is not checked.
// --by-hand is for a page page-versions.md keeps by hand: an older stamp of this skill is then a
// warning, not a problem, and the page's data is still checked with its own drawing script.
import { readFileSync } from "node:fs";
import vm from "node:vm";

// The stamp the current template carries. Bump it with the template.
const CURRENT = "integration-assistant@2";

const args = process.argv.slice(2);
const isTemplate = args.includes("--template");
const byHand = args.includes("--by-hand");
const file = args.find((a) => !a.startsWith("--"));
if (!file) {
  console.error("usage: node check-review.mjs [--template] [--by-hand] <review.html>");
  process.exit(2);
}
const page = readFileSync(file, "utf8");
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + "s"}`;

// A script element ends where the browser ends it: at the first "</script" followed by
// whitespace, "/" or ">", in any case.
function script(id) {
  const open = `<script id="${id}">`;
  const start = page.indexOf(open);
  if (start < 0) return null;
  const rest = page.slice(start + open.length);
  const end = rest.search(/<\/script(?=[\s\/>])/i);
  return end < 0 ? rest : rest.slice(0, end);
}

// The stamp must sit on the line after <title> and name the current template. Returns null, a
// problem, or { warning } for an older stamp on a page kept by hand (--by-hand).
function stampProblem() {
  const lines = page.split("\n");
  const t = lines.findIndex((l) => /<title>/i.test(l));
  const next = t >= 0 ? lines[t + 1] || "" : "";
  const here = /^\s*<meta name="skill-page" content="([^"]*)">\s*$/.exec(next);
  if (here) {
    if (here[1] === CURRENT) return null;
    const [skill, currentN] = CURRENT.split("@");
    const older = new RegExp(`^${skill}@(\\d+)$`).test(here[1]) && Number(here[1].split("@")[1]) < Number(currentN);
    if (older && byHand) return { warning: `kept by hand at "${here[1]}" (this template is "${CURRENT}"); the stamp is not checked.` };
    return `The version stamp says "${here[1]}", but this template is "${CURRENT}". ` + (older
      ? "If page-versions.md keeps this page by hand, run the check with --by-hand; otherwise update it (SKILL.md, Page version)."
      : "Keep the template's stamp.");
  }
  if (/<meta name="skill-page"/.test(page)) return `The version stamp must be on the line after <title>: <meta name="skill-page" content="${CURRENT}">.`;
  return `No version stamp: keep the template's <meta name="skill-page" content="${CURRENT}"> on the line after <title>.`;
}

const data = script("review-data");
const render = script("review-render");
const hasStamp = /<meta name="skill-page"/.test(page);
if (!data && !hasStamp) {
  console.log(`${file}: warning: version 1 page (no stamp, no data block). If page-versions.md keeps it by hand, ` +
    "this check doesn't apply; otherwise update it (SKILL.md, Page version).");
  process.exit(0);
}
if (!data || !render) {
  console.error(`${file}: no ${!data ? "review-data" : "review-render"} script. Keep the template's blocks as they are.`);
  process.exit(1);
}

const window = {};
const context = vm.createContext({ window, console });
try {
  vm.runInContext(data, context, { filename: "review-data" });
} catch (e) {
  // A "</script" inside a field ends the block early, which shows up here as a syntax error.
  console.error(`REVIEW data does not run: ${e.message}`);
  console.error("Look for a syntax error, or \"</script\" inside a field (it ends the block early).");
  process.exit(1);
}
if (!window.REVIEW || typeof window.REVIEW !== "object") {
  console.error("REVIEW data ran but set no window.REVIEW object.");
  process.exit(1);
}
try {
  vm.runInContext(render, context, { filename: "review-render" });
} catch (e) {
  console.error(`review-render does not run: ${e.message}`);
  console.error("Rebuild it from merge-review-template.html (SKILL.md, Page version).");
  process.exit(1);
}
// A drawing block cut short (e.g. by a "</script" in a comment) runs but defines nothing.
if (!window.MR || typeof window.MR.problems !== "function") {
  console.error("review-render ran but set no window.MR: the block is cut short or damaged. " +
    "Rebuild it from merge-review-template.html (SKILL.md, Page version).");
  process.exit(1);
}

const R = window.REVIEW;
const MR = window.MR;
const problems = [];
const warnings = MR.warnings(R);
for (const p of MR.problems(R)) {
  if (isTemplate && /^REVIEW still holds the template's sample/.test(p)) warnings.push(p);
  else problems.push(p);
}
const stamp = stampProblem();
if (stamp && stamp.warning) warnings.push(stamp.warning);
else if (stamp) problems.push(stamp);

const c = MR.counts(R);
console.log(`${file}: ${R.source} → ${R.target}, rev ${R.rev}; ${plural(MR.allIssues(R).length, "issue")} ` +
  `(${c.crit} critical, ${plural(c.warn, "warning")}), ${plural(MR.rounds(R).length, "verification round")}, ` +
  `${plural(c.decisions, "decision")}, ${plural(MR.followups(R).length, "follow-up")}; based on ${MR.basis(R).name}.`);

if (warnings.length) {
  console.log(`\n${plural(warnings.length, "warning")}:`);
  for (const w of warnings) console.log(`  - ${w}`);
}
if (problems.length) {
  console.log(`\n${plural(problems.length, "problem")}:`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log("No problems.");
