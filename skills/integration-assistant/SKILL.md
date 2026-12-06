---
name: integration-assistant
description: Guide safe git branch merges and rebases by analyzing what changed on each branch in parallel, surfacing not just textual conflicts but also semantic and logical issues that silently break things, getting the user's decision on every issue upfront, then executing the merge with those decisions baked in. Use this whenever the user wants to merge git branches together — phrasings like "merge my feature into main", "combine these branches", "bring my branch up to date with main", "help me resolve merge conflicts", or any request involving git merge planning. Strongly prefer this skill over a quick `git merge` for any non-trivial merge. Also used by plan-build-board to keep a stacked PR in sync (Stack mode), and when a finished, tested stacked PR should go through Claude's PR review one PR at a time, rebased on its base first ("run the stack through Claude's review", Review loop mode).
---

# Integration Assistant

Help the user merge one git branch into another (source into target) carefully and deliberately. The defining feature of this skill is that all the thinking is front-loaded: analyze both branches, surface every conflict and risk, get the user to decide how to handle each one — *before* starting the merge. The mechanical resolution is then driven by decisions already made.

Operate in two phases:

- **Phase 1: Discovery & Planning** — analyze, surface issues, gather decisions
- **Phase 2: Execution** — perform the merge using the user's decisions

Do not skip ahead. Do not start the merge during Phase 1. Do not ask new strategic questions during Phase 2.

## Explanation style: always use sha3bolly

**Invoke the `sha3bolly` skill (via the Skill tool) at the start of every run, before Step 1.** It ships alongside this skill as `sha3bolly`. Its rules govern everything this skill shows the user: the terminal messages, the merge review artifact (Phase 1, Step 5), the decision summary and the Phase 2 hand-off. In practice:

- Plain words and short sentences. Define a term the first time it appears ("merge base", "delta", "auto-merge").
- **Every issue gets a concrete example** — the real code line, the real error text, the real payload or filename from this merge. Never an abstract description on its own.
- **Every issue whose failure chains through several steps gets a flowchart.** For a genuinely single-step issue, say so explicitly ("Single step: no flow to draw").
- Put the point first. Keep the long detail in the artifact, not the terminal.

The subagent prompts in Step 3 don't need this style: their reports are working material. You apply it when you synthesize them.

## Your preferences

Whether Claude commits, pushes or force-pushes differs per person, so it is **asked once
per person and saved, never assumed.** The file is `~/.claude/youssef-skills/preferences.md`,
shared by every youssef-skills skill (outside every repo, never committed). This skill reads
its shared `git` section:

```markdown
## git
- commit: never        # never | ask | auto   commits, and creating branches
- push: never          # never | ask | auto   pushes, and opening PRs
- force_push: never    # never | ask
- updated: 2026-11-12
```

| Key | Value | What Claude does |
|---|---|---|
| `commit` | **never** (recommended) | Never commits, and doesn't offer to. Phase 2 ends with the change staged and the exact `git commit` command for the user. |
| | ask | Phase 2 ends with the commit menu (Step 6) and commits only on the user's pick. |
| | auto | Commits with the default merge message (rebases: nothing to commit) as soon as Step 6's checks pass, then shows `git log -1 --stat`. |
| `push` | **never** (recommended) | Never pushes. The user pushes; Claude gives the command. |
| | ask | After a commit, asks "Push `<branch>` to origin?" and pushes on a yes. |
| | auto | Pushes after each commit it made, then checks GitHub has it. |
| `force_push` | **never** (recommended) | Never force-pushes. The user runs `git push --force-with-lease`; Claude waits and checks. |
| | ask | Asks before each force-push and runs `git push --force-with-lease origin <branch>` on a yes. Never plain `--force`. |

`force_push` has no `auto`: rewriting a pushed branch always gets a yes.

**First use: ask what is missing.** Before Step 1, read the file. Ask every one of these
three keys that is missing, or has a value not listed, in **one** `AskUserQuestion` call,
one question per key, the recommended value first labelled "(Recommended)". Keys another
skill already saved are not asked again. Write the answers the moment the user replies
(create the file or `git` section if needed, set `updated`) and say in one line: *"Saved
to `~/.claude/youssef-skills/preferences.md`. Say things like 'commit merges for me' or
'ask before pushing' to change them."* Change a key the same turn whenever the user asks.
The user's words beat the file for that one action ("commit it", "don't push this one")
and change the file only with "from now on" or "always".

**No preference changes these:** the decisions are made in Phase 1, a dirty tree stops
preflight, the dry-run happens in a detached worktree, the backup ref stays, and a failed
check means no commit and no push. How Claude's review is requested in Review loop mode
is a per-repo setting with its own file (*Review loop mode*).

## Vocabulary

Use these names consistently — in your own analysis, in every subagent prompt, and in everything shown to the user. Never fall back to single-letter placeholders.

| Name | Meaning |
|------|---------|
| **source branch** | the branch whose changes are being brought in |
| **target branch** | the branch that receives the changes; the user ends up on this one |
| **merge base** | the most recent common ancestor commit of the two branches — the divergence point |

Below, `<source-branch>`, `<target-branch>`, and `<merge-base>` stand in for the real branch names and the real commit hash. Substitute the actual values as soon as you know them — commands and reports shown to the user should name real branches, not placeholders.

---

## Phase 1: Discovery & Planning

### Step 1: Confirm direction and run preflight checks

Clarify which branch is being merged *into* which — which one is the **source branch** and which is the **target branch**.

If the phrasing is ambiguous ("merge main and my-feature"), ask which way the merge goes before proceeding.

Then run preflight checks:

1. **Working tree must be clean.** Run `git status --porcelain`. If anything is uncommitted or staged, stop and ask the user to commit, stash, or discard. Never proceed with a dirty tree.
2. **Both branches must exist.** Verify with `git rev-parse --verify <branch>` for both the source and target branch. Include remote-tracking variants (`origin/<branch>`) if relevant.
3. **Remember the starting branch.** Run `git branch --show-current` and save it so the user can be returned there cleanly if they abort.
4. **Offer to fetch.** Ask: "Should I fetch the latest from remote first? (yes / no / only one of them)" Stale local branches lead to bad analysis. Default suggestion: yes if both branches track remotes.

### Step 2: Find the merge base

Run:

```bash
git merge-base <target-branch> <source-branch>
```

Save this commit hash as the **merge base**. This is the most recent common ancestor — the divergence point.

Also check for prior merges between the two branches:

```bash
git log --oneline --merges <target-branch>..<source-branch>
git log --oneline --merges <source-branch>..<target-branch>
```

If there's a recent merge between them, mention it to the user — it changes their expectations about what "new" changes exist.

If `git merge-base` returns empty (unrelated histories), stop and ask whether the user really wants to merge unrelated histories — this is unusual and requires `--allow-unrelated-histories`.

### Step 3: Dispatch three parallel analysis subagents

Spawn three subagents **in the same tool turn** so they run in parallel. Each gets a focused, narrow task:

- **source analyst** — what changed on the source branch
- **target analyst** — what changed on the target branch
- **cross-diff analyst** — how the two sets of changes collide

Each of these three subagents is itself permitted — and encouraged for non-trivial work — to **dispatch its own helper subagents** to parallelize its investigation. For example, the source analyst might split a large diff by directory and spawn one helper per area (e.g., one for `src/auth/`, one for `src/api/`, one for migrations) and then assemble their findings into its final report. Tell each subagent explicitly in its prompt that it may do this when the diff is large or spans clearly separable areas, and that it is responsible for synthesizing helper outputs into a single coherent report — the main agent should never need to deal with raw helper output, only the subagent's consolidated report.

After all three subagents return, the main agent (Phase 1, Step 4 below) collects their three reports and produces **one final, detailed, unified report** for the user — this is the artifact the user actually sees and reviews. Don't paste the three subagent reports verbatim; merge them, deduplicate, cross-reference, and structure them per Step 4.

**Source analyst — changes on the source branch since the merge base**

Prompt:

> Analyze the changes on branch `<source-branch>` since commit `<merge-base>`. Do NOT look at branch `<target-branch>`. Use:
> - `git log --oneline <merge-base>..<source-branch>` for commits
> - `git diff --stat <merge-base>..<source-branch>` for the file-level overview
> - `git diff <merge-base>..<source-branch>` for the full diff (or `--name-only` then inspect files of interest if it's huge)
>
> If the diff is large or spans clearly separable areas (e.g., multiple top-level directories, frontend vs. backend, app vs. migrations), you may dispatch your own helper subagents in parallel — one per area — and then consolidate their findings into a single coherent report. You are responsible for that synthesis; do not return raw helper output.
>
> Produce a structured report with these sections:
> 1. **Intent** — what is this branch trying to do, in 1–3 sentences? Infer from commit messages plus the diff.
> 2. **Files changed** — grouped by area (source, tests, config, docs, migrations, deps).
> 3. **Public API / interface changes** — function signatures, exported names, route handlers, CLI args, types, schemas.
> 4. **Behavioral changes** — modified validation, changed defaults, altered return values, new side effects, removed features, changed error handling.
> 5. **New or removed dependencies** — `package.json`, `requirements.txt`, `go.mod`, `Cargo.toml`, lockfiles, etc.
> 6. **Configuration / environment changes** — env vars, config files, feature flags.
> 7. **Data / schema changes** — migrations, ORM models, fixtures.
> 8. **Test coverage** — new tests, modified tests, removed tests.
> 9. **Risk hotspots** — concurrency, shared state, security-sensitive code, performance-critical paths.

**Target analyst — changes on the target branch since the merge base**

Same prompt as the source analyst, but for branch `<target-branch>` and the range `<merge-base>..<target-branch>`. The same permission to dispatch helper subagents applies.

**Cross-diff analyst — how the two sides collide**

Prompt:

> Compare branches `<source-branch>` and `<target-branch>` directly. Use:
> - `git diff --stat <target-branch>..<source-branch>`
> - `git diff <target-branch>..<source-branch>` (sample by file if huge)
>
> You may also do a *dry-run merge* in a temporary worktree to surface real conflict markers without touching the user's working tree. **Use a detached worktree** (`--detach` at the target branch's commit) — a plain `git worktree add <path> <target-branch>` FAILS when the target branch is already checked out (the usual case, since the user is normally sitting on the target), and if you don't notice the failure the subsequent `cd` silently no-ops and the `git merge` then runs in the user's REAL working tree. Guard every step:
>
> ```bash
> git worktree add --detach /tmp/merge-dryrun <target-branch> || { echo "worktree add failed — STOP, do not merge in place"; exit 1; }
> cd /tmp/merge-dryrun || { echo "cd failed — STOP"; exit 1; }
> git merge --no-commit --no-ff <source-branch>
> git status
> git diff --name-only --diff-filter=U
> git merge --abort
> cd - && git worktree remove --force /tmp/merge-dryrun
> ```
>
> Never run the dry-run merge in the main working tree. If anything in the worktree setup fails, stop and fix it — do not fall back to merging in place. (Note: `set -e` does not reliably abort a one-line `;`-chained shell, so guard each command with explicit `||` as above rather than relying on it.)
>
> Produce a structured report with:
> 1. **Files touched on both sides** — list every file modified on both the source and target branch since the merge base.
> 2. **Likely textual conflicts** — based on overlapping line ranges or dry-run results, list conflicting hunks with `file:line` references.
> 3. **Files added on both sides** — same path created independently on each branch.
> 4. **Rename / move conflicts** — file renamed on one side and modified or renamed differently on the other.
> 5. **Binary file conflicts** — flag separately; these can't be auto-merged.
> 6. **Cross-file co-changes** — files that appear together in commits on both sides (suggests a shared concept is being touched).
> 7. **Clean-but-dangerous auto-merges.** For every file changed on BOTH sides that the dry-run merged *without* a conflict marker, do NOT assume it is safe — a clean auto-merge only means the edits didn't textually overlap. Open the merged result and check the two sides for *semantic* consistency: did one side change a function signature / convention while the other added a new sibling (or caller) still using the old form? Did one side move/rename a symbol the other side still imports? Report each such file with the specific inconsistency. Pay special attention to convention families: if one side changed every member of a pattern (all `execute_*`, all `*_handler`, all routes of a kind), list every member in the merged tree and confirm the other side's additions match.
>
> If there are many overlapping files, you may dispatch helper subagents in parallel — for example, one per conflicting file or per area — to inspect each in detail, then consolidate their findings into a single coherent report.

Wait for all three reports. If one subagent fails, retry that one only — don't restart all three.

### Step 4: Synthesize findings

Read all three subagent reports together and synthesize them into **one final, detailed report** — the consolidated artifact the user actually sees. Cross-reference findings across the three reports (a file that appears in both the source and target analyst reports *and* shows up in the cross-diff analyst's conflict list is almost certainly an issue worth flagging), deduplicate, and structure as a unified issue list. Look for:

**Direct conflicts** (will produce conflict markers during merge):

- Overlapping line edits in the same file
- File added on both sides at the same path with different content
- File modified on one side, deleted on the other
- Rename conflicts

**Semantic conflicts** (will NOT produce conflict markers but will silently break things — this is the most valuable thing this skill catches):

- Function/method signature changed on one branch; new callers added on the other
- Function renamed or removed on one branch; still called from new code on the other
- Constant, enum, or type definition changed on one side; used by new code on the other
- Configuration key renamed on one side; referenced by new code on the other
- Database migration added on both sides — ordering matters
- Dependency upgraded to an incompatible version on one side; new usage of the old API on the other
- Concurrent refactors of the same logical area (e.g., both branches restructure auth)
- API / protocol / route changes that affect new callers added on the other side
- Both branches independently implementing the same feature (divergent approaches to the same goal)
- **Parallel-implementation / convention drift (the sneaky one).** One branch changes a convention shared across a *family* of similar things — every `execute_*` tool drops a parameter, a base class gains a required field, a config key is renamed everywhere, all handlers of a kind switch to computing a value internally — while the OTHER branch adds a *brand-new member of that same family* that still follows the OLD convention. The new member is not a caller of the changed code and lives in its own region, so it produces **no textual conflict and merges cleanly**. But at runtime it is inconsistent with its now-changed siblings (wrong signature, wrong call pattern, wrong base) and breaks. Detection rule: whenever one branch changes a *repeated pattern*, enumerate every member of that family in the merged tree (grep for the shared prefix/decorator/base) and confirm the other branch's new members match the NEW convention — not just the ones that textually conflicted. A signature/convention change flagged by one branch analyst must be cross-referenced against every *new symbol of the same kind* reported by the other, even when no file overlaps.

**Test conflicts:**

- Tests on one branch assume old behavior; the other branch changes that behavior
- Test fixtures changed incompatibly
- Snapshot tests touching the same files

**Configuration / infrastructure drift:**

- `.env.example`, CI config, build config divergence

Classify each issue by severity:

- **Critical** — high chance of broken runtime behavior or data loss if not addressed
- **Warning** — likely to cause bugs but recoverable; reviewer should decide
- **Info** — worth mentioning but probably fine

### Step 5: Present findings and gather decisions

The findings are always delivered as a **merge review artifact**: a published HTML page with tabs, one view per tab — **Source**, **Target**, **Combined**, **Issues**, one **Verification N** tab per verification round, and **Decisions** last. Decisions is the only tab with option pickers; it always reflects the latest (most verified) round, and the copy-your-reply bar reads only from it. The other tabs are a read-only record (Step 5b). The terminal gets a short summary and the link (Step 5c). Decide the content of each issue and each decision first (Step 5a), then build the page.

#### Step 5a: Write each issue and each decision

The terminal summary opens with this block:

```
Merge plan: <source-branch>  →  <target-branch>
Merge base: <merge-base> (<short commit summary>)
Commits on <source-branch> since merge base: <count>
Commits on <target-branch> since merge base: <count>

Findings:
  Critical: <count>
  Warning:  <count>
  Info:     <count>
Decisions for you: <count>
```

Order the issues **critical first, warnings next, info last**. Each **issue** becomes one row (plus its detail row) in the Issues tab's table:

```
### Issue <number>: <short title>  [severity]

What's happening:
<2–4 sentences with file:line references>

Example (sha3bolly — required):
<the real code line / error text / payload / filename from this merge that shows the problem>

Flow (sha3bolly — required when the failure chains through steps):
<a mermaid flowchart, e.g.  planner picks X --> registry lookup --> not registered --> skipped>
or: "Single step: no flow to draw"

Decided in: <D-number | "Small fixes" | "No decision needed">
```

Then group the issues into **decisions**. One decision (`D1`, `D2`, …) covers every issue settled by the same choice. An issue with only one sensible fix goes to the Decisions tab's "Small fixes" table, not to a card. An info note needs no decision. Each decision becomes one card on the Decisions tab:

```
### D<number>: <decision title in plain words>  [severity]

The point: <one or two sentences, before any detail>
What's going on: <what each branch did, with file:line references; which issues it covers>
Why it's a problem: <concrete scenario of what could break if ignored>
Example: <real code / error / payload>
Flow: <mermaid flowchart, or "Single step: no flow to draw">

Options:
  1) <what you do> — <what you get> — risk: <…> — effort: S | M | L
  2) <…>
  Other — describe your approach

Recommendation: option <n>, because <reason>
```

Bugs found along the way that this merge didn't cause become **follow-ups** (`F1`, `F2`, …) with the actions "Fix in the merge", "Write up" or "Skip". Each has an `id`, an `origin` (`Pre-existing`, `New on <source>` or `New on <target>`, with the real branch name), a `title`, a `what` (html) and a `rec` (`fix`, `yes` or `skip`).

Rules for options:

- Always offer at least two concrete options where a real choice exists
- **Always include a free-form "Other" choice** — the user's situation may not fit any pre-baked answer. In the artifact it is the picker's `Other` value, not a numbered option
- Number the options so the user can answer with a number; never label them with bare letters
- Make options concrete: say what code or behavior would result, not just "keep the source branch's version"
- For semantic conflicts, options often include "update the new callers to match the new signature" vs. "revert the signature change" — be specific about the work each entails
- Give each card a recommendation with its reason, and mark it in the options table. The page's picker starts on it (see Step 5b), so the user only changes the picks they disagree with. The user still makes every call: nothing is applied until they send the reply and say go in Phase 2

#### Step 5b: Build and publish the merge review artifact

**Always do this, on every run.** Even a small merge with only info findings gets a page.

**Start from the template, and edit only its data.** `merge-review-template.html` (next to this SKILL.md) holds the full `<style>` block, one **`REVIEW` data block** (`<script id="review-data">`) and the drawing script (`<script id="review-render">`). Copy it to the scratchpad as `<target>-<source>-merge-review.html` and replace the sample `REVIEW` with this merge's: branches, hashes, the git counts, each branch's areas, the combined view, conflicts, risky clean merges, issues, verification rounds and decisions. The comments in the block name every field, which ones take inline HTML and which values each takes. Delete the block's `sample: true` line once the sample is replaced: the check fails while it is there. Then set the `<title>`. **Nothing else in the file is edited.** The script draws everything else from `REVIEW`, so each fact is written once:

- the header stats (critical issues, warnings, decisions, files with conflict markers) and every tab's count are counted, never typed;
- the Issues tab's "Decided in" comes from each issue's `decision`, and each decision card lists the issues it covers by itself (plus any in its `covers`); a withdrawn issue reads "Withdrawn in Verification N" and a replaced one "Replaced by Issue M";
- the glance table, the ✓ on the recommended option, "Recommendation: option N", the picker's options and its `data-rec` all come from the card's `options` and `rec`;
- the Combined flowchart is built from the branch names, the counts, `combined.sourceDid`, `combined.targetDid` and `combined.clean` (the number of clean merges); its "still need checking" count is `risky.length`. The "What happens after you decide" flowchart comes from `decisions.after` (`tests`, `handoff`). All five are required;
- the Decisions tab's "Based on …" names the last verification round.

**Check, then publish.** Run `node <this skill's folder>/check-review.mjs <page.html>` (the script sits next to this SKILL.md) before every publish. It runs the page's own checks and fails on the template's sample left in (`sample: true`), an issue decided in a card that does not exist, a critical issue no decision covers, a critical or warning issue with neither `flow` nor `single`, a `rec` that is not a whole number naming one of its options, two decisions or follow-ups with one id, an unknown severity, verdict, chip value or follow-up `origin`, a conflict, claim, `covers` or `replaces` pointing at a missing issue, a claim marked `wrong` that names no `issue`, a missing input to the two flowcharts the script draws (`combined.sourceDid`, `combined.targetDid`, `combined.clean`, `decisions.after.tests`, `decisions.after.handoff`), a hand-written link naming the wrong tab, or a missing or wrong version stamp. An issue's or a card's own `flow` goes to Mermaid as written and is not checked, so quote every label in it. It warns, without failing, on an Escalated finding with no `replaces`. The page shows the data's problems in a red banner; the check also checks the file itself (the stamp, a data block cut short by `</script`). When the block has a syntax error or a `</script` inside a field, the page shows a red "data block did not run" banner instead. Fix what it names, then publish. `--template` is only for checking the template itself: it lets the sample through.

Never restyle the page or rewrite its script. Don't add a Mermaid `<script>`: the Artifact host renders every `pre.mermaid` itself, and the drawing script writes them before the host looks.

Before writing the file, make one `Artifact` call with `action: "quickstart"` and `intent: "other"`, as the Artifact tool requires for a new page. Its page-design guidance is already met by the template, so you don't need to load `artifact-design` separately.

**Tabs — in this order.** The tab bar sticks to the top of the page; the header with the branch chips and the summary stats sits above it. The page opens on Decisions, which carries a "Decide here" badge. The table below says what each tab shows; every part of it is drawn from the `REVIEW` field named in the template's comments. Inside an HTML field, link between tabs with `<a href="#issue-3" data-goto="issues">Issue 3</a>` (or `#decision-D1` with `data-goto="decisions"`): the script opens the tab and scrolls to the element. An issue found in a verification round sits on that round's tab, so its link takes `data-goto="verify-N"`: `<a href="#issue-7" data-goto="verify-2">Issue 7</a>`. The check names a link to the wrong tab. The links the script draws itself (Covered by, Decided in, Covers) already point at the right tab.

| Tab | When | Content |
|---|---|---|
| **Source** (labelled with the source branch name) | Always | What the source branch changed: `#` (S1…), Area, What changed, In plain words, Collides with target (chip High / Medium / Low / None plus a one-line reason). From the source analyst. |
| **Target** (labelled with the target branch name) | Always | The same table (T1…), from the target analyst. |
| **Combined** | Always | **Big picture**: a paragraph on the merge base and pull result, a mermaid flowchart of the two branches diverging and colliding, and a `.point` box with **the one thing to understand**. **Conflict map**: File, Type chip (UU / AA / DU / UD, with hunk count), What collides, Covered by. **Clean merges that still need checking**: the cross-diff analyst's clean-but-dangerous auto-merges (File, Risk, Why it is not safe, Covered by). |
| **Issues** | Always | The first pass. Severity filters, then `#`, Severity, Issue, What's happening, Decided in; each row has `id="issue-<n>"` and a `tr.detail` under it holding the **Example** (`pre.code`) and the **Flow** (`pre.mermaid`) or a "Single step" note. Then the severity legend. No pickers. |
| **Verification N** | Optional, one per verification round | Stats, a "How this round was checked" box saying what was really run, and an optional "What changed most" box. **New findings** (issue numbers continue from earlier tabs; chip New or Escalated; "Decided in" column). **Every earlier claim, checked**: Claim, Verdict chip (Holds / Corrected / Partly / Wrong / Not checked), What we found. **Refuted** suspicions with their evidence. Optional **Found on the way, not caused by this merge**. **What we could not check**. No pickers. |
| **Decisions** | Always, last | A "Based on …" box (the script fills in the latest round's name) saying this list supersedes the earlier tabs, plus an optional red box for anything to settle before the merge. Optional glossary. **Recommendations at a glance** (`#`, Decision, Recommended, Effort, Risk) and the "Reset to recommendations" button. The **decision cards** with severity filters: the point, What's going on, Why it's a problem, Example, Flow, an options table (Option, What you do, What you get, Risk, Effort; the recommended row has `class="rec"` and a ✓), and the recommendation box with the picker; each card has `id="decision-D<n>"`. **Small fixes and notes, no decision needed**. Optional **Follow-ups** with pickers. **What happens after you decide**: the Phase 2 flowchart and the git box naming the project's test commands and saying, from the `commit` and `push` preferences, what happens after the checks. |

**Adding a verification round.** When the user asks for another check, or a follow-up analysis changes the findings, never edit the data behind the Source, Target, Combined, Issues or earlier Verification tabs (`sourceAreas`, `targetAreas`, `combined`, `conflicts`, `risky`, `issues`, earlier `rounds`): they stay as the record of what each pass said. Append one entry to `rounds`; its tab, its counts and its place before Decisions are drawn. New findings continue the issue numbering, and a claim that marks an earlier issue `wrong` (with its number in `issue`) withdraws it: it leaves the header counts, needs no card, and its "Decided in" reads "Withdrawn in Verification N". A finding that escalates an earlier issue (tag `up`) names it in `replaces: <n>`, so the header counts only the finding and the old issue reads "Replaced by Issue M". When a rebuilt card takes over an earlier issue whose `decision` names a card that is gone, list the issue in that card's `covers: [n]`; never edit the issue. Then **rebuild `decisions`** so it reflects every round so far, keeping the D- and F-numbers of decisions that still stand, and set each card's `status` (confirmed, corrected, new). Picks are saved per round, so the user starts the new round with every picker back on its (new) recommendation.

**Revision and the reply header.** `REVIEW` holds `source`, `target`, `rev` and `updated`. On the first publish `rev` is 1. **On every republish, increment `rev` and set `updated`** (UTC, `YYYY-MM-DD HH:MM UTC`), and remember the `rev` you published. The copied reply starts with a header built from it:

```
[merge-review feature/payments → main · rev 3 · updated 2026-10-04 21:10 UTC · based on "Verification 2"] D1:1 D2:2 F1:yes
```

When a reply with this header arrives, check it before acting on the picks (see Step 5d).

**The option picker and copy feature (drawn by the script; don't change their contract):**

- Each decision card gets `<select class="pick" data-issue="D<n>" data-rec="<rec>">`, with options `—` (empty value), one per numbered option, and `Other` (`value="other"`). Follow-ups get `data-issue="F<n>"` with the values `fix`, `yes` (write up) and `skip`, starting on their `rec`. Pickers exist only on the Decisions tab.
- The script builds the reply as the revision header followed by `ID:value` pairs joined by spaces (for example `D1:1 D2:2 D3:other (…describe) F1:yes`), shows "(k still open)" while picks are missing, and saves the picks in `localStorage` inside try/catch. **Every picker starts on its `data-rec`**, so the reply bar holds a complete reply on first load: the user copies it as is or changes only what they disagree with. A saved pick wins over the recommendation. Saved picks are keyed by the round the decisions are based on and by `data-issue`, so they survive a republish that adds or reorders cards (a new card starts on its recommendation), and a new round starts again from the recommendations. A card's pick is saved with its option's `name` and found again by it, so reordering a card's options keeps the user's choice; when no option has that name any more, the picker starts on its recommendation. Every card and follow-up needs a `rec`. The open tab is remembered per `rev`; a new `rev` opens on Decisions. "Reset to recommendations" sets every pick back to its `data-rec`. The copy button uses `navigator.clipboard.writeText` inside the click handler and falls back to selecting the text.
- The localStorage key is unique per merge: the script builds it from `source` and `target` in `REVIEW`, so one merge's saved picks never show up on another merge's page.
- After the header, the reply is the same `ID:value` string the terminal asks for, so the user can paste it straight back or type the picks by hand.

**Content rules:** follow sha3bolly (see the top of this skill). Use real branch names, never placeholders. Write each `example` as the real code, unescaped: it is plain text and the script escapes it. The fields marked (html) in the data comment are drawn as written: both summaries; an area's `what`, `plain` and `reason`; `basePara` and `point`; a conflict's `what` and a risky merge's `why`; an issue's or finding's `what` and `single`; a round's `how` and `changed`, a claim's `found`, a refuted `basis` and an on-the-way `what`; `basisNote`, a before box's `html` and a glossary `def`; a card's `point`, `going`, `problem`, `why` and `single`; an option's `do`, `get` and `risk`; a small fix's and a follow-up's `what`; and `gitLine`. In an (html) field write `&lt;` and `&amp;` for a literal `<` and `&`. In a `flow`, labels are quoted, on one line, and never use `<br/>`. Never write `</script` in any field.

**Publish:**

- Use the `Artifact` tool with `icon: "merge"` and a one-sentence `description` naming both branches and the decision count.
- Keep `<title>` as `<Target short name> <Source short name> Merge` (for example "Main Payments Merge" for `feature/payments` into `main`).
- When decisions change, or a verification round adds a tab, edit `REVIEW` in the same file, bump `rev`, run `check-review.mjs`, and republish it to the same URL. Omit `icon` on a republish.
- Before editing a page made in an earlier session, read its version (*Page version* below).

#### Step 5c: Terminal summary

In the terminal, don't repeat the full walk-through. Show:

1. The summary block from Step 5a.
2. The one or two sentences of "the one thing to understand".
3. A compact index: one line per decision, giving the D-number, severity, title and recommended option.
4. The artifact link. Say that every choice is on the Decisions tab, that its pickers start on the recommendations and build the reply (copy it as is, or change any pick first), and that the user can also type it by hand, for example `D1:1 D2:2 F1:yes`.
5. A reminder that nothing has been merged yet, and what will happen to git after the merge, from the `commit` and `push` preferences ("nothing is committed or pushed until you say so" by default).

#### Step 5d: Gather decisions

Gather a pick for every decision and follow-up. The user may want to:

- Answer all at once
- Discuss specific decisions further (be ready to elaborate, show more code, dig deeper)
- Ask for another verification round — add a Verification tab and rebuild the Decisions tab (Step 5b)
- Change earlier answers — track decisions in a running list and allow revision at any point
- Abort entirely — return to the original branch cleanly

**When a reply starts with a `[merge-review … rev N …]` header**, check it before using the picks:

1. Re-read the live page with the `Artifact` tool (`action: "read"`) and take `rev` from its `REVIEW` block (on a version 1 page, from `#review-meta`).
2. If the live `rev` is higher than the one you last published, the page was updated in another session. Read the new version, find what changed (new rounds, new or renumbered decisions), merge it into your understanding, and tell the user before acting.
3. If the header's `rev` or "based on" round doesn't match the live page's `rev` and latest round, the user picked on an older version. Say which decisions changed since then and ask them to re-pick on the live tab, or to confirm their picks still apply.
4. Only when the header's `rev`, the live `rev` and the one you published all match, record the picks as given.

When all decisions are collected, **show a summary table of decisions** and ask for explicit confirmation to proceed to Phase 2.

---

## Phase 2: Execution

Only enter this phase after the user has explicitly confirmed.

### Step 1: Create a safety backup

Before touching anything, create a backup ref so the user can recover from any mistake:

```bash
git update-ref refs/backup/before-merge-$(date +%Y%m%d-%H%M%S) HEAD
```

Tell the user: "If anything goes wrong, you can reset with `git reset --hard refs/backup/<name>`. Run `git for-each-ref refs/backup/` to list them."

### Step 2: Check out the target branch

```bash
git checkout <target-branch>
```

If the target branch has a remote tracking branch and the user agreed to update during preflight, optionally fast-forward it now (`git pull --ff-only`). Only do this if the target branch is genuinely behind and there are no unpushed local commits on it.

### Step 3: Start the merge

```bash
git merge --no-commit --no-ff <source-branch>
```

`--no-commit` is essential so semantic fixes can be applied before committing. `--no-ff` preserves the merge commit — skip it only if the user explicitly wants fast-forward and one is possible.

Capture state:

```bash
git status
git diff --name-only --diff-filter=U   # files with textual conflicts
```

### Step 4: Resolve textual conflicts using the user's decisions

For each conflicted file:

1. Read the file and locate the `<<<<<<<` / `=======` / `>>>>>>>` markers
2. Find the issue(s) from the decision log that map to this file
3. Apply the chosen resolution by editing the file directly
4. Stage with `git add <file>`

If you encounter a conflict that wasn't in the decision log (the dry-run can miss subtle cases), **stop and ask the user before resolving**. Do not improvise.

For binary file conflicts: do not auto-resolve. Offer `git checkout --theirs <file>` (the source branch's version) or `git checkout --ours <file>` (the target branch's version) and let the user decide.

### Step 5: Apply semantic fixes

These are the changes that don't appear as conflict markers but were identified in Phase 1 — e.g., updating new callers to match a changed function signature, reordering migrations, deduplicating two implementations of the same feature. Apply each one according to the user's decision and stage the changes.

### Step 6: Verify and hand off

Run sanity checks:

- `git status` — all conflicts resolved, expected files staged
- `git diff --cached --stat` — summary of what will be committed

**Re-scan the clean auto-merges before trusting them.** List the files changed on both sides that merged without conflict markers (`git diff --cached` against each side's tip, or the cross-diff analyst's "clean-but-dangerous" list). For each, read the merged result and confirm the two sides' changes are *consistent*, not merely non-overlapping: no new sibling left on the old convention, no call to a now-changed signature, no import of a moved/renamed symbol. This is where silent breakage hides — a clean merge is not a correct merge.

**Exercise the merged code path, not just lint.** Lint and type-checks pass happily through signature/convention mismatches because the offending call only happens at runtime (e.g. an LLM tool-call, a request handler, a job). So, where feasible, identify the main entry point of the source branch's work and actually *run* it — a targeted test, a smoke invocation, or driving the app through that path — and offer this to the user even when lint/tests already pass. If you cannot run it, say so explicitly and name the path that remains unverified.

If you see a recognizable project test or lint command (`package.json` scripts, `Makefile`, `pyproject.toml`, `pre-commit-config.yaml`, etc.) and it's quick, offer to run it. Don't run anything heavy without asking.

Show the user a summary:

```
Merge ready to commit.
  Files changed:              <count>
  Insertions:                 +<count>
  Deletions:                  -<count>
  Textual conflicts resolved: <count>
  Semantic fixes applied:     <count>
```

**Commit as the `commit` preference says** (*Your preferences*), and never when a check failed:

- **never**: don't commit and don't offer to. Give the command: `git commit --no-edit` (default merge message) and say the user can review `git diff --cached` first.
- **ask**: "Ready to commit? (1) commit now with the default merge message, (2) commit with a custom message, (3) let me review the staged changes first, or (4) abort and roll back." If they choose to commit, use `git commit --no-edit` or `git commit -m "<message>"` if they provided one.
- **auto**: `git commit --no-edit`, then show `git log -1 --stat`. If the user asked to review first, wait for that.

**Push as the `push` preference says.** never: leave it to the user ("Push when you're ready with `git push`."). ask: "Push `<target-branch>` to origin?" and push on a yes. auto: push after the commit Claude made. Pushing never follows a commit the user made themselves unless they ask.

---

## Stack mode (called from plan-build-board)

The `plan-build-board` skill keeps a stacked PR in sync **one PR at a time**, by
**merging**, or by **rebasing** only when the user asked for a rebase. Every link runs
through this skill. The caller tells you the **link**: the source branch, the target
branch, which kind of run it is, and merge or rebase. One link per run, bottom-up.
Everything above still applies unless this section says otherwise.

**Base merge**: the base (`origin/main`, or a new base) into PR 1's branch. **It is a full
run with no shortcuts.** The base's changes are unknown, so all three analysts run and the
review page is published as usual. The caller has just fetched, so skip the fetch question
and say when it was fetched. Keep the decision log, because the propagation runs above
reuse it.

**Propagation**: PR N's branch (or the base, after PR N landed by squash or rebase merge)
into PR N+1's branch. The incoming change is already known, which is what makes it
cheaper. **The checks are not cheaper.**

1. **The known change.** `git merge-base` of the two branches is the commit PR N+1 was
   last synced with, so `git diff <merge-base>..<source-branch>` is exactly what is
   coming in. For the squash case, compare `git diff $(git merge-base origin/main <PR N
   branch>) <PR N branch> | git patch-id --stable` with `git show <squash commit> | git
   patch-id --stable`. If the ids match, PR N landed as it was last pushed, and the only
   new code is the base's other commits. If they differ, whatever changed at landing is
   part of the known change, so name it.
2. **Source analyst.** If the known change came from a base merge or propagation run in
   this session (or recorded on the board), reuse that run's source report and decision
   log instead of dispatching. Otherwise run it, scoped to the known change.
3. **Target analyst.** Scope it to PR N+1's own work, `git diff <merge-base>..<target-branch>`.
   The board's job reviews give the intent, but check them against the diff. If the diff
   is small you may do this yourself instead of dispatching.
4. **Cross-diff analyst: always, in full.** That means the dry-run in a detached
   worktree, the conflict map, and the clean-but-dangerous scan, because that is where a
   propagation goes wrong. Add a **carry-forward check**: for every decision in the
   previous link's log, ask whether PR N+1 touches the same files or adds a new member of
   the same family. A changed convention in the base that meets a new sibling in PR N+1
   is exactly the convention drift above.
5. **Decisions.** A conflict PR N+1 doesn't touch, resolved the same way as the previous
   link, is **carried**. List it under small fixes as "carried from <link> D<n>". The user
   still confirms it in the summary table. Anything new is a decision card as usual.
6. **Page.** Publish the review page when the run has at least one decision or any
   Critical or Warning finding. Otherwise give the terminal summary block, the dry-run
   result, every clean-but-dangerous file you checked and what you found, and "No
   decisions". Then ask for confirmation to go to Phase 2.
7. **Phase 2 is unchanged**, and Step 6 adds **the PR's whole suite and the task checks
   from that PR's job reviews** on the board, each quoted. A propagation run that skips
   these is not verified.

**Rebase links** (only when the user asked for a rebase). Phase 1 is the same. In
Phase 2, the backup ref is taken on the target branch (PR N+1) before anything else, and
the rebase moves only that one branch:

```bash
git update-ref refs/backup/before-rebase-<branch>-$(date +%Y%m%d-%H%M%S) <branch>
git rebase --onto <source-branch> <old-source-tip> <branch>
```

`<old-source-tip>` is where PR N's branch was before its own rebase in this cascade (its
backup ref), or the merge-base when PR N was not rebased. Use it in place of the
merge-base in step 1 above too, because after a rebase the merge-base no longer marks the
last sync. Resolve each stop with the decision log as in Steps 4 and 5, `git add`, then
`git rebase --continue`. Never `--update-refs`, and never a rebase that moves more than
this one branch. Step 6's checks run on the rebased tip. It is force-pushed as the `force_push`
preference says: by the user (never), or by Claude after a yes (ask), always with
`git push --force-with-lease`.

**A new commit mid-stack.** If PR N+1 needs a commit of its own (a review fix, a fix this
run's checks called for, new work), the sync is finished and committed first. The new
commit then goes on top as its own commit, verified and committed, and only after that
does the caller start the link above. Never fold the fix into the merge commit, and never
start the next link with the fix still pending.

For every link: commit and push as the preferences say, as in Phase 2; a merge needs no
force-push. Finish with one line per link for the
board's sync line: what was merged or rebased onto, the base commit it is now synced
with, the decision count, any commit added after the sync, and the checks with their
results. If a check fails, stop and say so. The caller does not start the next link.

---

## Review loop mode (large stacked PRs)

Use it when a large change, split into stacked PRs, is complete and tested, and the user
wants each PR rebased on its base and put through Claude's PR review, one PR at a time
from the bottom. Phrasings: "run the stack through Claude's review", "rebase and review
each PR", "review loop".

**Before the first PR**, check all of these, and stop and say which one fails:

- Every PR in the stack is open on GitHub (it has a number) and has had its handoff, and
  its whole suite passed on its current tip. Take these from the board's PR rows, or ask
  the user to confirm them. Don't assume them.
- The working tree is clean.
- Each branch's upstream is none or `origin/<its own name>`
  (`git rev-parse --abbrev-ref <branch>@{upstream}`).
- You know the PR numbers and their order. Read each PR's target from GitHub:
  `gh pr view <n> --json number,headRefName,baseRefName`.

Record each branch's tip **before** the loop starts. PR N+1's rebase needs PR N's old tip.

**How the review is requested is the user's call, saved per repo.** Never add a review
label on your own. Read this repo's section of `~/.claude/integration-assistant/review.md`
(outside the repo, never committed). The section key is the repo's `origin` URL reduced to
`host/owner/repo` and lowercased (`git@github.com:Acme/Shop.git` →
`github.com/acme/shop`):

```markdown
## github.com/owner/repo
- request: ask        # ask | auto | user
- label: claude-review
- updated: 2026-11-12
```

- **ask**: before each PR's review, ask "Add the `<label>` label to PR #n to request
  Claude's review?" and add it only after a yes.
- **auto**: add the label without asking, every PR.
- **user**: the user requests the review themselves; you never touch the label.

No section (first loop in this repo) → ask once, before the first PR, in one question:
these three choices (recommend **ask**) and, for ask or auto, the label. Propose the label
from the workflow in `.github/workflows/` that runs Claude's review on a `labeled`
pull-request event; if none is found, ask for it. Write the section as soon as the user
answers and say in one line: *"Saved to `~/.claude/integration-assistant/review.md`. Say
'always add the review label', 'ask me first' or 'I'll request reviews myself' to change
it."* When the user says one of those at any time, update the section the same turn.

**The loop, for PR k = 1, 2, … in stack order:**

1. **Rebase PR k on its base.** The base is whatever PR k targets on GitHub right now:
   the stack's base for PR 1, PR k−1's branch otherwise (or the stack's base if PR k−1
   has merged). Fetch first. If the base is already in the branch
   (`git merge-base --is-ancestor origin/<base> <branch>` exits 0, or for PR k > 1 PR
   k−1's current tip is in it), skip the rebase and the force-push and go to step 3.
   Otherwise run it as a **Stack mode rebase link**: a base merge's full Phase 1 for PR 1,
   a propagation run's Phase 1 for the PRs above. Rebase onto `origin/<base>` after the
   fetch, the tip GitHub has, not a local branch. `<old-source-tip>` is PR k−1's tip from
   before the loop, which you recorded (the same commit as its backup ref when it was
   rebased). The decisions, the review page, the confirmation before Phase 2 (it is the
   go for the rebase; a rebase has no separate commit step), the backup ref and Step 6's
   checks (the PR's whole suite plus its job-review task checks, each quoted) all stay.
   **Stop if a check fails.**
2. **Force-push, the saved way** (`force_push`). never: give the command in its own
   block and wait for the user. ask: ask "Force-push `<branch>` (with lease)?" and run it
   on a yes.
   ```bash
   git push --force-with-lease origin <branch>
   ```
   Once it is pushed, check that GitHub has it. This must print the local tip:
   ```bash
   gh pr view <n> --json headRefOid -q .headRefOid
   ```
3. **Request Claude's review, the saved way** (*How the review is requested*). For
   **ask**, get the yes first. For **ask** and **auto**: the review runs when the label is
   *added*, so if the PR already has it, remove it first, then add it. Note the time the
   first line prints: it is `<T0>` below (shell variables don't survive between calls).
   ```bash
   date -u +%Y-%m-%dT%H:%M:%SZ
   gh pr view <n> --json labels -q '.labels[].name' | grep -qx '<label>' \
     && gh pr edit <n> --remove-label '<label>'
   gh pr edit <n> --add-label '<label>'
   ```
   For **user**: run only the `date` line for `<T0>`, tell the user PR #n is ready for
   their review request, and wait until they say it is requested.
4. **Wait for the review.** Find the run the label started on PR k's branch:
   ```bash
   gh run list --branch <branch> --json databaseId,workflowName,status,createdAt \
     --jq '.[] | select(.createdAt > "<T0>")'
   ```
   Then wait for it in the background with `gh run watch <id> --exit-status`. You are told
   when it ends, so don't poll it. If no run appears within about 3 minutes, or the run
   fails, stop and tell the user, with the run's link. When it succeeds, check that
   claude[bot] posted a review or comment after `<T0>`. If it posted nothing new, say so
   and stop.
5. **Resolve the review** with the `resolve-pr-reviews` skill, scoped to
   claude[bot]'s review (other reviewers' threads are left for later). Load it and
   follow it. Its gates stay: proposals approved as the user's `approval` preference
   says, fixes test-first, the fixes committed **and pushed** as the `commit` and `push`
   preferences say, then you check the head on GitHub, answer and
   resolve each thread, and post the closing comment. When this loop rebased the PR,
   the closing comment's **Branch** item names the rebase, with
   `git range-diff <old-base>..<old-tip> <new-base>..<new-tip>` as proof. The old tip is
   PR k's tip from before the loop. The old base is the commit it sat on then: PR k−1's
   pre-loop tip, or for PR 1 its merge-base with the base. The new base and tip are what
   step 1 rebased onto and produced. A review that ran but found nothing still gets the
   closing comment (step 4 stops only when the bot posted nothing at all).
6. **Record PR k and move to PR k+1.** Give one line: rebased onto `<base>@<sha>` (or
   "no rebase needed"), its decision count, the review's finding count, the fix commit,
   and the checks with their results. With a board, update PR k's sync line and its
   review tasks in the same turn. PR k+1 rebases onto PR k's tip **after** the review
   fixes, so the fixes go up the stack with it.

**The user's gates stay the same as outside this mode:** every merge decision, the go to
Phase 2, and every review proposal; commits, pushes and force-pushes as the preferences
say. The user may waive one in
words ("take all recommendations", "fix every finding that holds"). That covers only
what they named, and only for this loop. Requesting the review in step 3 follows the saved
preference, never more; waiting in step 4 needs no extra yes.

**Stop the loop** on any failed check, a failed or missing review run, a push GitHub does
not show, or the user saying stop. Say which PR and which step it stopped at. The PRs
above it are untouched; when the loop resumes, it starts at that step.

---

## Page version

Every merge review page carries a version stamp on the line after its `<title>`:
`<meta name="skill-page" content="integration-assistant@2">`. A page without one is version 1.

| Version | Date | Cutoff | What changed |
|---|---|---|---|
| 1 | before 2026-12-02 | — | Hand-filled page: `{{PLACEHOLDER}}`s, repeated rows and cards, `#review-meta`, counts typed in. |
| 2 | 2026-12-02 | yes | One `REVIEW` data block; the script draws every tab, count, glance row, card and picker from it. `check-review.mjs`. |

**Before editing an existing page**, read its stamp (none = version 1).

- **Current:** edit as usual.
- **Older, with no cutoff above it:** bring it up on this republish without asking, and set the stamp to the current
  version. Replace everything in the page except its `<title>` and its `REVIEW` data block. **A page that shows
  `pixonal-wordmark.svg` was made by the llumen copy**: only the llumen copy replaces its style; any other copy replaces
  only its drawing script.
- **Older, across a cutoff:** look in `~/.claude/youssef-skills/page-versions.md` under `## integration-assistant` for
  the page's URL `by-hand at <that cutoff>`, or `- every-old-page: by-hand at <that cutoff>`. A line naming an older
  cutoff doesn't count. Found → follow it without asking. Not found → say in one sentence what the new version changes,
  then ask once, one question with three choices: **Update it** · **Keep editing it by hand** · **By hand for every old
  page of this skill**. Write a by-hand answer in the same turn:
  - this page: add `- <artifact url>: by-hand at <cutoff>   # <YYYY-MM-DD>`
  - every old page: replace the section's `- every-old-page: …` line with `- every-old-page: by-hand at <cutoff>   # <YYYY-MM-DD>`

  If the file or its `## integration-assistant` section doesn't exist yet, create it (one header line, then the section)
  and add the line. An updated page is current and needs no entry. To undo a by-hand answer ("update that page after all"), delete its
  line and update the page; for the every-old-page line, put back `- every-old-page: ask`.
- **A page kept by hand** keeps its old stamp (or none) and is edited the old way, below. The check script warns and exits
  0 on a version 1 page (no stamp, no data block); check a page with an older stamp with `--by-hand`, which turns the
  stamp check into a warning and still checks its data. The rules that demand a clean check or forbid editing drawn markup
  don't apply to it.

**Updating a page to version 2** (the **Update it** answer): rebuild it from the template at the same URL and move every
field into `REVIEW`: `source`, `target`, `rev` (from `#review-meta`, plus one) and `updated`; `date`; `sourceHash`,
`targetHash` and `mergeBase`; `sourceCommits`, `sourceFiles`, `targetCommits`, `targetFiles` and `filesBoth`;
`sourceSummary` and `targetSummary`; `sourceAreas` and `targetAreas`; `combined` (`basePara`, `sourceDid`, `targetDid`,
`clean` as the number of clean merges only, `point`); `conflicts`; `risky`; `issues`; every round in `rounds` (`checks`,
`how`, `changed`, `findings`, `claims`, `refuted`, `onTheWay`, `unchecked`); and `decisions` (`basisNote`, `before`,
`glossary`, `cards`, `small`, `followups`, `after`). Unescape `&lt;` `&gt;` `&amp;` when moving an example or other text
into a plain-text field (an `example`, a `title`); HTML fields keep their markup. Then run `check-review.mjs`.

**Editing a page kept by hand:**

- Each row, card and picker is written out in the HTML. Change every count in the header and on the tabs by hand,
  wherever it shows, and put a new decision in the glance table, its card, its ✓ row and its `<select>` (`data-rec`)
  together.
- `rev` and `updated` live in `#review-meta`.
- Escape `<` and `&` inside `pre.code`.
- Leave no `{{` in the file.
- A new verification round can't be added by hand: the `<template>` blocks it was copied from are gone. Update the page
  to version 2 first, and say so in one line.

**Releasing a new version** (when changing this skill): bump the stamp in the template and `CURRENT` in
`check-review.mjs`, and add a row. Mark it a cutoff only when old pages cannot take the rest of the new template around
their `REVIEW` block as it is (the data's shape changed, or the page must be rebuilt).

---

## Aborting safely

At any point during Phase 2, if the user wants to abort:

```bash
git merge --abort
git checkout <original-branch>
```

The backup ref from Step 1 remains for additional safety.

If the user aborts during Phase 1 (before the merge has started), nothing needs undoing — just confirm and stop.

---

## Edge cases

- **Fast-forward only.** If the target branch has no new commits since the merge base, the merge is a fast-forward and there are no conflicts. Still run Phase 1 — semantic interactions are rare but possible. Mention it's a fast-forward and ask whether the user wants `--ff` (default), `--no-ff` (preserve a merge commit), or to rebase the source branch onto the target instead.
- **Already merged.** If `git merge-base --is-ancestor <source-branch> <target-branch>` returns true, the source branch is already in the target. Tell the user and stop.
- **Unrelated histories.** If `git merge-base` is empty, ask whether the user really wants `--allow-unrelated-histories` before doing anything.
- **Submodules.** If `.gitmodules` exists and the diff touches submodules, flag this in Phase 1 — submodule conflicts need separate handling and are easy to miss.
- **Very large diff.** If `git diff --stat` shows more than ~500 files or ~50k lines changed, warn the user and ask whether to do full analysis or focus on specific subdirectories.
- **Long-running analysis.** Don't go silent. If a subagent is taking a while, surface progress to the user.

---

## What to avoid

- Do not refer to the branches, the merge base, the analysis subagents, or the resolution options by bare single letters. Use the real branch names and the vocabulary above — "source branch", "target branch", "merge base", "cross-diff analyst" — so the user never has to hold a legend in their head.
- Do not auto-resolve conflicts via a blanket rule like "prefer the source branch" without asking — the entire point of this skill is that the user makes each call.
- Do not start the merge during Phase 1.
- Do not commit, push or force-push beyond what the user's preferences (or their words, that once) allow. Never `--force` without `--with-lease`, and never commit after a failed check.
- Do not skip semantic analysis — textual conflicts are the easy part; silent breakage is what causes regressions to slip through code review.
- Do not treat a clean auto-merge as a correct merge. The most dangerous breakage lives in files that merged *without* conflict markers — especially a new function/route/class added on one side that still follows a convention the other side changed across its whole family. Re-scan them and exercise the runtime path.
- Do not run the dry-run merge anywhere but a detached temporary worktree. If the worktree can't be created, stop — never merge in the live tree to "just check."
- Do not delete the backup ref. Leave cleanup to the user.
- Do not skip the merge review artifact or the sha3bolly style, and do not deliver the findings as a long wall of terminal text instead. Every run ends Phase 1 with a published page built from `merge-review-template.html`, with every choice on its Decisions tab. The only exception is a stack-mode propagation run with no decisions and no Critical or Warning findings (see *Stack mode*).
- Do not shorten a stack-mode propagation run's checks because the incoming change is known. The cross-diff analyst, the clean-but-dangerous scan and the PR's tests always run.
- In Review loop mode, do not push beyond the preferences, and do not label a PR before GitHub shows its rebased tip, or ever without the saved preference (or the user's yes) allowing it. Do not start PR k+1 before PR k's threads are resolved and its closing comment is posted. Do not rebase PR k+1 onto PR k's tip from before its review fixes.
- Do not restyle the template or rewrite its scripts. Only the `REVIEW` data and the `<title>` change from merge to merge. (Not for a page kept by hand: see *Page version*.)
- Do not edit the drawn markup (a count, a glance row, a picker, a "Decided in" cell) instead of `REVIEW`; and do not publish without running `check-review.mjs`. (Not for a page kept by hand: see *Page version*.)
