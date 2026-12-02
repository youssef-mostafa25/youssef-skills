// Builds a resolution page: checks the data file, injects it into template.html,
// and writes the page to publish.
//
//   node scripts/build.mjs <data.json> <out.html>
//
// Fails (exit 1) on anything that would render wrong; warns about merged PRs that no
// tab claims, because every PR in the range should be in exactly one tab.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [dataPath, outPath] = process.argv.slice(2);
if (!dataPath || !outPath) {
  console.error('usage: node scripts/build.mjs <data.json> <out.html>');
  process.exit(2);
}
const here = dirname(fileURLToPath(import.meta.url));
const template = readFileSync(join(here, '..', 'template.html'), 'utf8');
const data = JSON.parse(readFileSync(dataPath, 'utf8'));

const errors = [];
const warn = [];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const need = (cond, msg) => { if (!cond) errors.push(msg); };

for (const f of ['pageTitle', 'title', 'lede', 'from', 'to', 'repo', 'sources']) need(typeof data[f] === 'string' && data[f], `missing "${f}"`);
need(ISO.test(data.from || '') && ISO.test(data.to || ''), '"from" and "to" must be YYYY-MM-DD');
need(Array.isArray(data.figures), '"figures" must be a list of {value, label}');
need(data.areas && typeof data.areas === 'object' && Object.keys(data.areas).length, '"areas" must map area keys to {label, color?}');
for (const a of Object.keys(data.areas || {})) need(SLUG.test(a), `area key "${a}" must be lowercase letters, digits and hyphens`);
need(Array.isArray(data.prs) && Array.isArray(data.items), '"prs" and "items" must be lists');

const key = p => (p.repo && p.repo !== data.repo ? `${p.repo}#` : '') + p.n;
const prs = new Map();
for (const p of data.prs || []) {
  need(Number.isInteger(p.n), `PR without a number: ${JSON.stringify(p)}`);
  need(ISO.test(p.created || ''), `${key(p)}: "created" must be YYYY-MM-DD`);
  need(p.merged === '' || ISO.test(p.merged || ''), `${key(p)}: "merged" must be YYYY-MM-DD, or "" for an open PR`);
  need(Number.isInteger(p.add) && Number.isInteger(p.del), `${key(p)}: "add" and "del" must be integers`);
  need(typeof p.title === 'string' && p.title, `${key(p)}: missing "title"`);
  need(!prs.has(key(p)), `${key(p)} is listed twice in "prs"`);
  prs.set(key(p), p);
}

const ids = new Set(['overview']);
const claimed = new Map();
const checkEntry = (it, where) => {
  need(SLUG.test(it.id || ''), `${where}: id "${it.id}" must be lowercase letters, digits and hyphens`);
  need(!ids.has(it.id), `${where}: id "${it.id}" is used twice`);
  ids.add(it.id);
  need(it.area in (data.areas || {}), `${where} "${it.id}": unknown area "${it.area}"`);
  for (const f of ['name', 'sum']) need(typeof it[f] === 'string' && it[f], `${where} "${it.id}": missing "${f}"`);
  need(Array.isArray(it.did) && it.did.length, `${where} "${it.id}": "did" needs at least one bullet`);
  need(Array.isArray(it.why || []), `${where} "${it.id}": "why" must be a list`);
};
for (const it of data.items || []) {
  checkEntry(it, 'item');
  need(typeof it.shape === 'string' && it.shape, `item "${it.id}": missing "shape" (e.g. "1 PR", "Stack of 4")`);
  need(Array.isArray(it.prs) && it.prs.length, `item "${it.id}": "prs" must list its PRs`);
  need(it.from === undefined || ISO.test(it.from), `item "${it.id}": "from" must be YYYY-MM-DD`);
  for (const r of it.prs || []) {
    const ref = String(r);
    if (!prs.has(ref)) errors.push(`item "${it.id}": PR ${ref} is not in "prs"`);
    else if (claimed.has(ref)) errors.push(`PR ${ref} is in both "${claimed.get(ref)}" and "${it.id}"`);
    else claimed.set(ref, it.id);
  }
}
for (const n of data.other || []) {
  checkEntry(n, 'other');
  for (const f of ['kind', 'status']) need(typeof n[f] === 'string' && n[f], `other "${n.id}": missing "${f}"`);
  need(ISO.test(n.s || '') && ISO.test(n.e || '') && n.s <= n.e, `other "${n.id}": "s" and "e" must be YYYY-MM-DD with s <= e`);
  need(Array.isArray(n.ev) && n.ev.every(d => ISO.test(d)), `other "${n.id}": "ev" must be a list of YYYY-MM-DD milestones`);
}
for (const x of data.ongoing || []) {
  checkEntry(x, 'ongoing');
  need(typeof x.shape === 'string' && x.shape, `ongoing "${x.id}": missing "shape"`);
  need(x.ev === undefined || (Array.isArray(x.ev) && x.ev.every(d => ISO.test(d))), `ongoing "${x.id}": "ev" must be YYYY-MM-DD dates`);
}
for (const [ref, p] of prs) if (!claimed.has(ref)) warn.push(`${ref} (${p.merged ? 'merged' : 'open'}) "${p.title}" is in no tab`);

if (errors.length) {
  console.error(`resolution: ${errors.length} problem(s) in ${dataPath}:\n- ` + errors.join('\n- '));
  process.exit(1);
}
const json = JSON.stringify(data).replace(/</g, '\\u003c');
const titleEsc = data.pageTitle.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
// Replacement functions, not strings: a string would turn `$$`, `$&` or `$'` in the data into something else.
const page = template.replace('__PAGE_TITLE__', () => titleEsc).replace('/*__DATA__*/null', () => json);
writeFileSync(outPath, page);
const items = (data.items || []).length + (data.other || []).length;
console.log(`resolution: wrote ${outPath} — ${items} tabs (${(data.items || []).length} PR work, ${(data.other || []).length} other), ${(data.ongoing || []).length} ongoing, ${prs.size} PRs.`);
if (warn.length) console.log(`warning: ${warn.length} PR(s) in no tab:\n- ` + warn.join('\n- '));
