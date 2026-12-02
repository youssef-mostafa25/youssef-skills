# tabbed-explainer

Pages you can read at a glance. Ask Claude for an artifact, a page or a write-up, and you
get a tabbed HTML page that explains the subject in plain words (the
[sha3bolly](../sha3bolly/README.md) style), with a visual wherever a picture says it
faster.

## How to use it

Ask for a page: "make an artifact explaining how context search works", "put these
findings in a page for the team", "visualise this plan". You can also call it by name,
`/youssef-skills:tabbed-explainer`.

## What you get

```
header ─ the point, with the key numbers in the sentence
tabs ─── one per thing you'd come to look for, linkable by #hash
panels ─ point box ─► example ─► visual ─► detail
```

- **Tabs, not one long page.** Claude picks them from the content.
- **Visuals from a hand-picked kit.** 20 visuals, one per job, each listed for the
  situations it suits: what ships first, how the system is built, steps, before → after,
  who calls whom, comparing options, change over time, parts of a whole, timelines,
  hierarchy, status against a limit, decisions and code changes. No Mermaid and no stat
  tiles.
- **Diagrams you can explore.** Hover or click any item in a graph, pipeline, tree,
  sequence or data model: what it needs turns blue, what needs it turns red, and everything
  else fades. Flow buttons fade everything outside one flow, and any item named in the
  text links back to the diagram.
- **Decisions you answer by picking.** When you have choices to make, they all go on one
  **Decisions** tab, the same way integration-assistant's merge review asks them: one card
  per decision (what happens today, what the answer changes, a real example, a visual, the
  options with risk and effort), each picker starting on Claude's recommendation. The bar at
  the bottom builds your reply (`[decisions … rev 3 …] D1:1 D2:2`); copy it as is or change
  any pick first. Claude checks the reply's `rev` against the live page, shows a summary
  table, and waits for your go before acting. Each decision is written once, in one data
  block, and the tab draws the summary table, the cards, the ✓ and the pickers from it, so
  they can never disagree. `check-page.mjs` checks it before every publish, and the page
  shows a red banner if anything is wrong.
- **Old pages ask once, and only when it matters.** Each page records the template version
  it was built from. When Claude next edits a page made before the data block that has a
  Decisions tab, it asks once whether to update it or keep editing it by hand, and
  remembers your answer. An old page with no Decisions tab is updated without asking: it
  only gains the version stamp and the template's style and scripts.
- Light and dark themes, and it works on a phone.

## What's inside

| File | What it is |
|---|---|
| `SKILL.md` | The rules: page parts, which visual for which situation, build steps |
| `page-template.html` | The page shell: theme tokens, tabs, tooltips, the focus behaviour, and the Decisions data block and its renderer |
| `check-page.mjs` | Checks a page before it is published: the version stamp, template placeholders left (code examples such as `{{ .Values.x }}` pass), and every problem in its decisions data |
| `visuals/*.html` | One snippet per visual, with sample data to replace |
