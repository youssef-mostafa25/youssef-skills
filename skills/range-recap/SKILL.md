---
name: range-recap
description: Use when the user asks what they did over a period of time, for a performance review, self-review, appraisal, promotion case, brag document or year-end summary, such as "everything I've done since July", "what did I work on this quarter", "my work between March and June", "recap my last six months". Also use to update an existing recap page with newer work.
---

# range-recap

Build one page that lists **everything the user did between two dates**, one tab per
piece of work. A piece of work is whatever was built or found as one thing: a single PR,
a stack of PRs, a set of independent PRs that belong together, a PoC (done or still
running), a prototype, a benchmark, an investigation, a design, a roadmap or an
infrastructure job.

The page records **what was done**. The user writes the review themselves, so it holds no
ratings, no self-assessment and no review wording, only facts with their sources.

## The page

`template.html` and `scripts/build.mjs` (next to this file) make the page. Never write the
page by hand: fill a data file and build it, so every recap looks the same.

```
header ─ title, a two-line lede, 4–6 figures
tabs ─── horizontal, wrapped (never scrolling), grouped by the month each piece finished:
         Start (Overview) · Jul · Aug · … · Ongoing
Overview ─ a timeline: one row per tab at true time scale, a tick per merged PR,
           a dot per milestone of non-PR work, a striped bar for work running now
a tab ──── kind chip · area · dates · lines → summary → What you did | Why it mattered → PR table
```

## Steps

1. **Pin the range and the person.** Take the dates from the request ("since July" means
   1 July to today). Use the git email (`git config user.email`) to identify the user's
   work, never a name: a first-name filter also matches colleagues.
2. **Gather the PRs.** For each repository the user works in, run
   `bash scripts/gather.sh <from> <to> <repo dir>`. It returns every PR opened or merged in
   the range, the commits per month by email, and `other_authors_matching_name`. If that
   list is not empty, leave those people's commits out and say so in `sources`.
3. **Gather the work that is not a PR.** Look in every place below that exists, and keep
   anything dated in the range:
   - Claude's memory for the project (`MEMORY.md` and the files it lists): boards,
     benchmarks, investigations, PoCs, audits, designs;
   - `git worktree list` and local branches with commits not on the base branch (PoCs and
     prototypes; `git log <base>..<branch>` gives their size and phases);
   - the user's specs and plans folders, if their instructions name one;
   - `Artifact` with `action: "list"`: boards, design pages, benchmark and results pages;
   - the user's own skill or tool repositories (`git log --since`).

   For work still running, read its newest commits, results folder and plan to say which
   phases are done and which are left.
4. **Group the PRs into tabs.** Every PR goes into exactly one tab:
   - a **stack**: PRs whose base is another PR's head branch (`base` / `head` from
     gather.sh), or that a board or plan calls one stack;
   - a **set**: independent PRs from one board, one issue list or one feature;
   - otherwise **one PR**.

   A PR that collects a stack (the sub-PRs merged into it) goes in the same tab as the
   stack; say in `why` that its lines include theirs.
5. **Write the data file** in the scratchpad, following *Data file*. Each `sum` says what
   the work was and why it existed, in one or two sentences. `did` holds 2–6 bullets, each
   opening with the bolded thing that was done. `why` holds the effect: numbers measured
   in the sources, users or systems unblocked, issues closed. Write only figures you read
   in a source; with none, leave `why` empty.
6. **Build**: `node scripts/build.mjs <data.json> <page.html>`. Fix every error it prints.
   For each "in no tab" warning, put that PR in a tab, or leave it out only if it is not
   the user's work, and say so.
7. **Publish.** Make one `Artifact` call with `action: "quickstart"` and `intent: "other"`,
   then publish the built file with a one-sentence `description` and the `icon` `chart`.
   To update the page later, edit the data file, build again and publish the same file
   path.
8. **In the terminal:** the link; the figures in one line; then what the user should check:
   name collisions left out, items that come only from notes (not git), line counts being
   raw diffs, and the sharing reminder (the page is private until they share it).

## Data file

```jsonc
{
  "pageTitle": "Work since July",            // 2–4 words, the browser tab
  "title": "What I did, July to November 2026",
  "lede": "One tab per piece of work: … Mostly <the main area>, plus …",
  "from": "2026-07-01", "to": "2026-11-30",  // the range, inclusive
  "repo": "org/repo",                        // default repository for PR links
  "sources": "Sources: git history (your email only; …), your PRs on org/repo since 1 July, …",
  "figures": [                                // {merged} {open} {items} {running} are counted for you
    { "value": "{merged}", "label": "PRs merged, {open} open" },
    { "value": "{items}",  "label": "pieces of work, one tab each" }
  ],
  "areas": { "agent": { "label": "Agent", "color": "#5b8cf0" } },  // colour optional
  "prs": [ { "n": 1544, "created": "2026-11-24", "merged": "2026-11-29",   // "" when open
             "add": 5379, "del": 389, "title": "…", "repo": "other/repo" } ], // repo only if not the default
  "items": [ { "id": "agent-replicas", "area": "agent", "name": "Agent on several replicas",
               "shape": "Stack of 3 into 1 PR", "prs": [1548, 1557, 1570, 1544],  // "other/repo#12" for another repo
               "from": "2026-11-20",            // optional: work started before the first PR
               "sum": "…", "did": ["<b>…</b> …"], "why": ["…"] } ],
  "other": [ { "id": "agent-speed-poc", "area": "poc", "kind": "PoC", "status": "Running now",
               "running": true, "name": "…", "s": "2026-11-29", "e": "2026-11-30",
               "ev": ["2026-11-29"], "sum": "…", "did": ["…"], "why": [] } ],
  "ongoing": [ { "id": "benchmarks", "area": "qa", "name": "Benchmarks", "shape": "Not PRs",
                 "ev": ["2026-07-07"], "sum": "…", "did": ["…"], "why": [] } ]
}
```

- `id`: lowercase letters, digits and hyphens; it is also the tab's `#link`.
- `kind` (other): PoC, Prototype, Benchmark, Benchmark + fixes, Investigation, Exploration,
  Audit and plan, Design, Roadmap or Infrastructure. `status` says where it ended:
  Done, Running now, Prototype, not merged, Explored, not built, Shipped in #123.
- `ongoing`: only what runs through the whole range (benchmarks, investigations,
  teamwork) in short items; anything big enough to stand alone gets its own `other` tab.
- `sum`, `did` and `why` may hold `<b>` and `<code>`; everything else is plain text.
- `example-data.json` is a complete small example. The repository is public: never commit
  a real recap's data file into it.

## Common mistakes

| Mistake | Instead |
|---|---|
| Filtering commits by name | Filter by email; list name matches in `sources` |
| Only PRs opened in the range | gather.sh also takes PRs merged in it |
| A PoC or benchmark folded into a PR tab | Its own `other` tab, with its kind and status |
| Running work described as finished | `running: true`, "Running now", what is done and what is left |
| A number from memory or a guess | Only figures read in a source |
| Ratings, praise or review sentences | Facts only; the user writes the review |
| Hand-editing the built HTML | Edit the data file and build again |
| A stack's collecting PR counted as extra work | Same tab as its stack, with the overlap noted |
