---
name: tabbed-explainer
description: Use when the user asks for an HTML artifact, page, explainer, report, write-up, overview or visual summary to read or share, such as "make an artifact explaining X", "put this in a page for the team", "tabbed explainer", "design artifact", "visualise this", or when findings, a plan, numbers or an architecture would be clearer as a page than as terminal text. Also use when the user has choices to make or questions to answer and wants them on a page ("put your questions in an artifact", "let me pick my choices"): the page gets a Decisions tab with pickers that build a copyable reply. Not for the merge review page of integration-assistant or the status board of plan-build-board, which have their own templates.
---

# tabbed-explainer

Build a **tabbed** HTML artifact that explains one subject the sha3bolly way, with the
right visual wherever a picture says it faster than words. Every visual comes from this
skill's `visuals/` folder: the user hand-picked each one for the situations listed below.

**Invoke the `sha3bolly` skill (via the Skill tool) before anything else.** Its rules
govern every word on the page: the point first, plain words, a concrete example for
every explanation, and a flow for anything with chained steps.

## The page, part by part

Build the page from `page-template.html` (next to this file). It is made of these parts,
in this order:

1. **Header.** An eyebrow (topic · date), the page's question or point as the `h1`, and a
   two-line lede that gives the answer first, with the key numbers in the sentence
   ("Round 4 finds 98.9 of every 100 items the agent needs, up from 38.2, at 4–6× the
   search time."). There are no stat tiles anywhere on the page.
2. **Tab bar.** Tabs, never one long scrolling page. Choose the tabs from the content:
   one tab per thing a reader would come to look for (for example *How it works*,
   *Numbers*, *The choice*, *Shipping it*). Usually 3 to 6 tabs, named in plain words,
   each with a 2–4 word sub-label. The first tab is what most readers need first. Each
   tab's `data-tab` slug is also its `#hash`, so a tab can be linked.
3. **Panels.** One per tab. Each section inside a panel has, in order:
   - a heading;
   - a `.point` box: the conclusion to remember, as one sentence;
   - for a section that explains **how something works**, a concrete example (a real
     question, request, query or row from the material, in a `pre.code` or a short
     sentence). If the material has none, write one and label it "Illustration";
   - its visual (see *Choosing the visual*). The visual's title says what to look at in it
     ("All rerankers sit 2 s left of the LLM ranker, and 6–14 points lower"), not the
     point box again;
   - long detail as tables or lists under the visual, not above it.
4. **Decisions, when the reader has to choose.** Every choice goes on one **Decisions**
   tab, the last tab, with a picker per decision that starts on your recommendation and a
   reply bar the reader copies back to you. See *Decisions* below. Laying options out
   "neutrally" with no recommendation, or asking the questions in the terminal instead, is
   not enough.

## Choosing the visual

Name the situation each section is in, then use a visual listed for it. Open only the
snippet files you use (`visuals/<slug>.html`); each starts with a comment saying when to
use it and what to fill.

| Situation | Visual (slug) and what it answers |
|---|---|
| **What must happen first** (prerequisites, ship order) | `dependency-graph`: the first choice whenever items depend on each other |
| **How the system is built** (services, layers) | `blueprint`: layers and the links between them, drawn dark in both themes |
| **How parts connect**, other shapes | `many-to-one` (many callers → one seam → many providers), `data-model` (records and typed links), `swimlane-grid` (who hands what to whom, per milestone) |
| **Steps of a process** | `pipeline` (one or two labelled rows of steps), `count-funnel` (how many survive each step) |
| **Before → after** | `today-after` (a flow, today vs after), `progress-list` (a number per item, before → after) |
| **Who calls whom, in order** | `sequence-phased` (any number of steps; use one phase band when there are few), `case-timelines` (what happens to one request in two cases) |
| **Compare options** | `scatter-ref` (options on two measures), `bars-limit` (one measure, with a limit), `progress-list` (many measures, before → after) |
| **Change along a scale or over time** | `multi-line` (one or more series, optional dashed ceiling) |
| **Parts of a whole** | `stacked-rows` (one row per total; one row for a single total; one row per step for "found vs missed after each step") |
| **How long each thing takes** | `step-durations` |
| **Schedule / who does what when** | `swimlane-grid`, `case-timelines` |
| **Hierarchy / tree** | `tree`, `data-model` |
| **Status / risk** against a limit | `bars-limit`, `progress-list` |
| **Decision** between two crossed settings | `outcome-grid` (for a plain either/or, use an options table) |
| **Explain an idea** (page opener) | `hero-diagram` |
| **Code change** | `code-panel` |
| **Key numbers** | the lede sentence, plus `progress-list` or `bars-limit` when the numbers have a limit or a comparison |

Rules for the visuals:

- **Only these visuals.** No Mermaid, no stat tiles, no charting library, no visual drawn
  from scratch when a slug above fits. If no slug fits a real need, use a plain table and
  say so in your reply.
- **Every node-and-link visual is interactive.** Graphs, pipelines, mappings, trees, data
  models, sequences and swimlanes keep the snippet's `data-focus` wiring: hovering or
  clicking an item keeps its chain (what it needs in blue, what needs it in red) and fades
  everything else; flow buttons fade what is outside a flow. Keep `data-node` /
  `data-edge` on every item and link you add. Wherever the text names a diagram item by
  its id or short name (`R5`, `Runner`), write it as `<span data-goto-node="R5">R5</span>`
  so clicking it opens the diagram's tab and pins that item. Leave longer phrases as plain
  text.
- **Dense points get hover values, not fewer points.** When labels would collide (a
  scatter of close options), label only the few that matter and put `data-tip` on every
  mark. Don't swap the listed visual for a different one to dodge the collision.
- **One idea per visual.** The visual's title is its point as a sentence ("Every reranker
  is 2 s faster and 6–14 points less accurate"), and its note says how to read it in one
  line.
- **Fill, don't restyle.** Replace the whole `DATA` object with values from your material
  and replace the `{{…}}` text. The sample data is made up and looks plausible, so no
  sample value may survive. Keep the snippet's markup, classes and script. A second copy of
  a snippet on one page gets a new id prefix everywhere (`dep-1` → `dep-2`, including ids
  inside the script).

## Decisions

The same decision process as integration-assistant's merge review: all the questions
asked at once on one page, each explained first, each with a recommendation the picker
starts on, and nothing acted on until the reply comes back and the user says go.

**Explain first, then ask.** The tabs before Decisions are the explanation: the picture,
how the pieces connect, the terms. The Decisions tab is the batch of questions. Each card
must still stand on its own, so no question sends the reader back to the code or to
another tab to understand it.

### Write each decision

One decision (`D1`, `D2`, …) covers everything settled by the same choice. Something with
only one sensible answer is not a decision: it goes in the *Settled already* table. Write
each card like this before building the page:

```
### D<n>: <decision title in plain words>

The point: <one or two sentences: what you are choosing, before any detail>
What happens today: <current behaviour, with file:line references or the real value>
What the answer changes: <what each option does to that same example; what is lost or risked>
Example: <the real code, request, row or sequence; an invented one is labelled "Illustration">
Visual: <a slug from the kit when the answer changes a chain of steps or a before/after,
         e.g. today-after, pipeline, outcome-grid, case-timelines; otherwise none>

Options:
  1) <what you do> — <what you get> — risk: <…> — effort: S | M | L
  2) <…>
  Other — describe your approach

Recommendation: option <n>, because <reason>
```

Rules for options:

- At least two concrete options wherever a real choice exists, numbered so the reader can
  answer with a number. Never bare letters.
- Always a free-form **Other** (the picker's `Other` value, not a numbered option).
- Concrete: say what code or behaviour results ("drop it → chats summarised before June
  show no summary"), not "keep version A".
- Every card has a recommendation with its reason, marked in its options table. The
  reader still makes every call: nothing is done until they send the reply and say go.
- Order the cards so the one that unblocks the most comes first. Define every term a card
  uses, on the card or in the tab's *Words used here* glossary.

### Build the tab

Fill the template's Decisions block, in this order: **Recommendations at a glance** (`#`,
Decision, Recommended, Effort, Risk) with the "Reset to recommendations" button; the
optional glossary; **the decision cards** (`id="decision-D<n>"`: the point, What happens
today, What the answer changes, Example, the visual, the options table with `class="rec"`
and a ✓ on the recommended row, then the recommendation box with the picker); the optional
**Settled already** table; and **What happens after you decide** (one point box; a
`pipeline` visual when the follow-on work has several steps). Link to a card from any tab
with `<a href="#decision-D2" data-goto="decisions">D2</a>`.

**The picker and reply contract (don't change it):**

- Each card has `<select class="pick" data-issue="D<n>" data-rec="<recommended value>">`
  with `—` (empty value), one option per numbered row, and `Other` (`value="other"`). Only
  the Decisions tab has pickers. Set `data-rec` on every one.
- `#page-meta` holds `page` (a short slug), `rev`, `round` and `updated`. On the first
  publish `rev` is 1. **On every republish, increment `rev` and set `updated`** (UTC,
  `YYYY-MM-DD HH:MM UTC`), and remember the `rev` you published. Bump `round` only when the
  decisions are rebuilt so old picks no longer mean the same thing (options renumbered, a
  card replaced): every picker then starts again from its recommendation.
- The script starts every picker on its `data-rec` (a saved pick wins), so the bar holds a
  complete reply on first load. The copied reply is a header and the picks:

  ```
  [decisions context-search · rev 3 · updated 2026-11-30 14:05 UTC] D1:1 D2:2 D3:other (…describe)
  ```

### In the terminal

The point in one or two lines, then one line per decision (D-number, title, recommended
option), then the link. Say that every choice is on the Decisions tab, that its pickers
start on the recommendations and build the reply (copy it as is, or change any pick first),
and that the reader can also type it by hand, for example `D1:1 D2:2`. Say that nothing is
done until they reply.

### Gather the answers

The user may answer everything at once, discuss a decision further (be ready with more
code, a deeper example, another visual), or change an earlier answer: keep a running list
and allow revision at any point. When a decision changes, edit the same file, bump `rev`
(and `round` if old picks no longer apply) and republish to the same URL.

**When a reply starts with a `[decisions … rev N …]` header**, check it before using the
picks:

1. Re-read the live page with the `Artifact` tool (`action: "read"`) and take `rev` from
   its `#page-meta`.
2. If the live `rev` is higher than the one you last published, the page was updated in
   another session. Find what changed, take it into account, and tell the user before
   acting.
3. If the header's `rev` doesn't match the live `rev`, the user picked on an older version.
   Say which decisions changed since then and ask them to re-pick on the live tab, or to
   confirm their picks still apply.
4. Only when the header's `rev`, the live `rev` and the one you published all match,
   record the picks as given.

When every decision has a pick, **show a summary table** (decision, pick, what will be
done) and ask for explicit go-ahead before acting on it, unless the reply itself already
says go.

## Build and publish

1. Make one `Artifact` call with `action: "quickstart"` and `intent: "other"`. The template
   already meets its page-design guidance, so `artifact-design` doesn't need loading.
2. Copy `page-template.html` to the scratchpad as `<topic>.html`. Keep its `<style>` and
   `<script>` blocks exactly as they are. Fill the header, one tab button and one panel
   per tab, and paste each chosen snippet (its `<figure>` and its `<script>`) into its
   section. With decisions, fill the Decisions tab, `#page-meta` and the reply bar;
   without, delete all three. Delete the template's HTML comments.
3. Check that no `{{` is left, every `id` is unique, every name in a `data-goto-node`
   exists as a `data-node`, and every `DATA` object holds only values from your material.
   With decisions: every card's picker has a `data-rec` that is one of its options, the
   ✓ row matches it, and the glance table lists every card.
4. Publish with the `Artifact` tool: a 2–4 word `<title>` that names the subject, a
   one-sentence `description`, and an `icon`. To change it later, edit the same file and
   publish again (no `icon`).
5. In the terminal: the point in one or two lines, the tabs in one line, the link. The
   detail lives on the page. With decisions, follow *Decisions → In the terminal*.

## Red flags: stop and fix

| You're about to… | Instead |
|---|---|
| Write one scrolling page "so it reads in order" or "can be printed" | Tabs. Order the tabs instead. |
| Put headline numbers in tiles | Put them in the lede sentence; add bars if they have a limit. |
| Draw a static dependency or architecture diagram | Use `dependency-graph` or another focus-wired slug. |
| Swap a listed visual because labels collide | Keep it; label a few points, `data-tip` the rest. |
| Present a decision without saying which option you'd take | State the recommendation and the reason; the picker starts on it. |
| Ask the questions in the terminal, or with a question tool, when the page exists | Put them on the Decisions tab; the terminal lists the D-index and the link. |
| Put pickers on a tab other than Decisions | One Decisions tab, last, holds every picker. |
| Republish without bumping `rev` | Bump `rev` and `updated` on every publish. |
| Act on a pasted reply straight away | Check its `rev` against the live page, show the summary table, wait for go. |
| Use Mermaid for a card's flow, as the merge review does | A kit visual (`today-after`, `pipeline`, `outcome-grid`). |
| Use Mermaid for a flow | `pipeline` or `sequence-phased`. |
| Explain how something works without an example | Add the real request, query, row or scenario; label an invented one "Illustration". |
