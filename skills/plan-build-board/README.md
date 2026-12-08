# plan-build-board

Plan first, then build, one approved piece at a time. Claude looks into the work, asks
you everything it needs in one go, and writes a short proposal for each task. You
approve in words before any code changes. A live web page (the **board**) shows where
every task, job and PR stands.

## How to use it

Say things like:

- "start a job" / "plan this out before you change anything" — builds the board, then
  waits for you to pick what to plan first
- "onto the next task" — plans one task
- "onto the next job" — plans every task in the next job
- "onto the next PR" — plans every task in every job of that PR
- "work through these issues"

## What you'll see

1. **One round of questions.** Which tasks to include, what to do with old code paths,
   approach choices, which folders Claude may touch (see *Lanes* below), and whether to split into PRs. It's
   all asked at once, before anything is planned. Every time you have a decision to make,
   Claude first explains everything you need for it, then asks the questions together,
   both in plain words with real examples (the sha3bolly style).
2. **A link to the board.** Tabs for Jobs, PRs, the work queue, every task, and Issues
   when the work comes from tracked issues. Each status has its own colour, except
   Refuted and By design, which share a quiet slate (see *The board* below). Claude stops
   there: nothing is proposed until you say "next task", "next job" or "next PR", unless
   you asked for it up front ("build the board and plan Job A").
3. **Proposals.** Each task gets the same seven parts: the issue, why it matters, the
   fix, what you gain, effort, risk, and legacy. Legacy (what happens to the old code)
   is always your call.
4. **One job at a time.** A *job* is a few related tasks done together. After each one
   you get a review you can read in one sitting: what changed where, the order to read
   it in, the test results, and a `git diff` per task. The next job starts only when you
   say so.

## The board

- **One place to edit.** Every task, job, issue, PR, manual test and history line lives in
  one data block at the top of the board's source. The page draws every tab from it, so a
  task's status is changed once and shows the same everywhere: its row, the queue, its job,
  its issue, its PR's job chip, the header tally and every count. Claude never edits the
  drawn tabs by hand.
- **Checked before publishing.** `check-board.mjs` (next to the skill) runs the board's own
  checks, such as a task pointing at a job that doesn't exist, two tasks on one queue rank,
  a branch command without `--no-track`, or a ready PR with no description. It also checks
  the file itself: the board's version, a PR description cut short, and sample data left in.
  The page shows the data's problems in a red banner if anything slips through.
- **PR progress counts only work still to do.** A job that was refuted, is by design,
  deferred or handed to someone else stays on its PR's card (dashed) but leaves the
  totals: "1 / 1 jobs fixed · 1 / 1 tasks · 1 job closed without a fix", or "0 / 0 jobs ·
  nothing left to fix". Hover or tap a job chip to see its status and each task's, as
  coloured badges. A PR shows In progress by itself once any of its tasks is approved.
- **Older boards.** Each board carries a version. When Claude meets a board made by an older
  version of the skill (one before the data block, for example), it asks you once whether
  to rebuild it or keep updating it by hand, and remembers your answer in
  `~/.claude/youssef-skills/page-versions.md`, so later sessions don't ask again until a
  newer version needs a rebuild. Small template updates reach old boards without a question.

## Lanes: folders Claude may edit

The first time you use it in a repo, Claude lists the repo's services and asks which ones
it may **always edit without asking** and which ones **need your OK each time** (a *lane
exception*, asked per job). Your answer is saved in `~/.claude/plan-build-board/lanes.md`, one
section per repo, so later sessions don't ask again. Change it any time: "always let me
edit `web/`" or "ask before touching `agent/`".

## What stays with you

Your [preferences](../../README.md#your-preferences) decide these, asked the first time
you use the skill. The defaults:

- **Approval** (`approval: wait`). Nothing is implemented until you approve it in words.
  Pick `proceed` and Claude starts right after showing the plans, except for a
  high-risk task, which always waits for your yes.
- **Review** (`review: each-job`). One job, then Claude stops for your review. Pick
  `each-pr` or `end` to get the reviews together at the end of the PR or of all the
  approved work.
- **Git** (`commit: never`, `push: never`). Claude never commits, pushes, creates branches
  or opens PRs unless you ask, and asking once doesn't cover the next time. Work is left
  uncommitted for you. With `ask` Claude asks each time; with `auto` it commits each job,
  and pushes and opens each PR at its handoff.

## PRs

- **Every job lands in a PR.** The PRs tab shows each PR as **independent** (merges into
  the base in any order) or **stacked** (builds on the PR below it, merged in order).
  Claude proposes a stack only for a big plan, and only makes one if you agree.
- **Copyable details.** Each PR has its details ready to copy: branch names, title, the
  command to create the branch, draft or not, and merge method. They sit collapsed under
  "PR config"; open the one you need.
- **Ready to open.** When a PR's work is done, chat gives you the short details, each in
  its own copy block. The full PR description is on the board, behind a Copy button.
- **Safe branches.** The create commands use `--no-track`, so pushing a new branch can
  never send its commits onto the branch it was started from.
- **When `main` moves,** the stack is left alone unless something actually needs a sync.
  Then it is updated one PR at a time, through
  [integration-assistant](../integration-assistant/README.md).
- **Claude's review of a finished stack.** Once every PR is done, tested and opened, say
  "run the stack through Claude's review". Each PR is then rebased, reviewed by Claude
  and fixed in turn (see integration-assistant's *Review loop*).

## Issues

When tasks come from tracked issues, the board maps each issue to its tasks, jobs and
PRs. A PR says `Closes #n` only when it fully fixes that issue. If a PR would close an
issue too early, Claude adds a warning to the Issues tab.

## Requirements

- Claude Code signed in to a claude.ai account with Artifacts enabled, to publish the
  board. Without it, the proposals and approvals still work, just without the board.
- The `gh` CLI, when the work involves GitHub issues or PRs.
