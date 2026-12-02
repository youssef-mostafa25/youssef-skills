# resolution

Everything you did between two dates, on one page, for a performance review or any recap.
Claude gathers your PRs and the work around them, then builds a page with one tab per piece
of work. You write the review; the page tells you what to write about.

## How to use it

Ask for a recap of a period: "everything I've done since July", "what did I work on this
quarter", "recap my work from March to June for my review". You can also call it by name,
`/youssef-skills:resolution`.

## What you get

```
header ─── title, a short lede, a few figures (PRs merged, pieces of work, …)
tabs ───── horizontal and wrapped, grouped by the month each piece finished
Overview ─ a timeline: one row per piece of work, a tick per merged PR
each tab ─ kind · dates · lines → summary → what you did | why it mattered → its PRs
```

- **One tab per piece of work.** A single PR, a stack, a set of related PRs, a PoC (even
  one still running), a prototype, a benchmark, an investigation or a design.
- **Not just PRs.** Claude also looks in its memory of your sessions, your worktrees and
  unmerged branches, your plans folder, your published artifacts and your own tool repos.
- **Your work only.** Commits are matched by your email, and anyone sharing your first name
  is flagged and left out.
- **Facts, no ratings.** Every figure comes from a source; there is no review wording.
- **Always the same page.** Claude fills a data file and builds it from the template, then
  checks that every PR in the range sits in exactly one tab.
- **Versioned pages.** Each page records the template version it was built from. An older
  recap is rebuilt from its data the next time you update it, and Claude tells you in one
  line. It never asks whether to keep a recap by hand: the page is only ever built from data.
- **Updates from any session.** Ask to add newer work to a recap and Claude reads the
  published page, recovers its data, gathers the new dates and republishes at the same link.

## Files

- `template.html`: the page.
- `scripts/gather.sh`: your PRs and commits in the range, from git and GitHub.
- `scripts/build.mjs`: checks the data file and builds the page.
- `example-data.json`: a small, made-up example.
