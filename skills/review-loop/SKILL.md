---
name: review-loop
description: Run code review and fix rounds on the current branch until a review comes back clean. Each round runs the code-review skill in a fresh subagent, has a verify subagent check its findings, has an implement subagent fix every correctness finding, every outdated or stale finding, and every warning or worse, and commits. The loop stops to ask the user when a fix would leave the chosen approach, such as touching upstream Kafka code. Use when the user asks to review and fix a branch until it's clean, to "loop the review", to address review findings until none are left, or when another skill such as deliver-bugfix calls for the review loop.
argument-hint: "[requirements or ticket]"
---

# Review loop

Read `<svv-stack>/docs/conventions.md` first. It defines the verbs this skill
uses.

Run review and fix rounds on `HEAD` until the requirements are met, then
report what happened to every finding.

## Inputs

A calling skill passes these. If invoked directly, collect them from the
conversation, commit messages, PR body, or linked ticket. Ask the user only for
what you can't find.

- The requirements: the behavior the change must deliver, such as the ticket's
  expected behavior.
- The chosen approach and its scope: which code the change should touch.
- The rejected alternatives, if any.
- The tests that prove the change: the reproducing or feature tests, plus the
  other tests for the touched classes.
- Optional: the base commit. If the caller gives one, every round reviews only
  the changes from that commit to `HEAD`.
- Optional: commit options for this run, such as unsigned commits. See
  "Options you give in the request" in
  [`workflow.md`](../../docs/workflow.md).

## Delegation

Spawn a subagent on role `implement` to make the fixes. Give it the findings,
the chosen approach and scope, the worktree path, and the tests to run. Have it
report the changed files and test results. Keep the decisions, stop points,
user questions, and commits yourself.

Hand every fix to the fix subagent, even a one-line edit. The `implement` role
names the model for code changes, and an edit you make yourself bypasses it.

Spawn the review and verify subagents yourself, one after the other, as the
loop describes. Some harnesses don't let a subagent spawn another one, so a
review subagent can't start its own verifier.

## The loop

Repeat until a review round comes back clean:

1. Spawn a new subagent on role `review` that runs the `code-review` skill on
   `HEAD`, with the base commit if you have one. Tell it that you validate the
   findings yourself, so it returns them unvalidated. Use a new one each round,
   so the review isn't anchored on your reasoning or the previous round.
2. Spawn a new subagent on role `verify`. Give it the review's findings, the
   base, and the diff range. Ask it to check each finding against the code and
   drop those that don't hold up. The surviving findings are the round's
   findings. If the review found nothing, skip this step.
3. Collect the findings to address:
   - Every Correctness finding, at any severity.
   - Every outdated or stale finding, in any category and at any severity, such
     as a comment, Javadoc, doc, log message, test name, or config description
     that no longer matches the code.
   - Every `Warning` or `Critical` finding in other categories.
4. If there are none, the loop ends. Otherwise check each against the approach
   (next section), have the fix subagent fix the rest, run the tests, and
   commit (see "Commits"). Then start the next round.

The requirements are met when all of these hold:

- The latest round has no findings to address.
- The proving tests and the other tests for the touched classes pass.
- The change still delivers the requirements.

## Findings that the chosen approach can't fix

Before handing a finding to the fix subagent, check that it can be fixed within
the chosen approach. If the fix would require any of these, stop the loop and
ask the user:

- Switching to a rejected alternative.
- Changing code outside the approach's scope, such as vendored or upstream code
  the team doesn't own. The ownership file (such as `CODEOWNERS`) or `AGENTS.md`
  names those paths.
- Changing the agreed scope or behavior another way, such as a shutdown-order
  change or a new cross-component dependency.

Tell the user which finding it is, why the approach can't address it, and what
the fix would take. Offer these options:

- Accept it as a known limitation. Keep the finding open, describe the gap in
  the PR's risks or known-limitations section, and suggest a follow-up ticket.
- Switch the approach. End the loop and hand back to the caller, or to the user
  if invoked directly, so the new approach is chosen and estimated first.

Never fix such a finding by quietly expanding the change. Document the gap
instead.

## Findings you disagree with

Don't skip a finding you think is wrong. Record why in the report. In later
rounds, don't count it, or a finding accepted as a known limitation, against
the exit condition. List the remaining `Suggestion` findings in the report
without applying them.

## Non-convergence

If the same finding returns after you fixed it, or a round adds as many
must-fix findings as it resolved, stop after the third such round. Show the
user the recurring findings and ask how to proceed.

## Commits

Commit with `git commit`, adding the commit options the caller gave.

- If the branch isn't pushed, or `HEAD` isn't on the remote, amend fixes into
  the last commit with `git commit --amend` and the same commit options, so the
  branch stays one commit.
- If `HEAD` is already pushed, add a new commit per round. Amending would need
  a force-push, which the loop never does.

## Report

End with:

- The outcome: clean, stopped for a finding the approach can't fix, or stopped
  for non-convergence.
- The number of review rounds.
- The findings: fixed, declined (with the reason), accepted as known
  limitations, and suggestions left open.
- Any known limitation the PR's risks or known-limitations section must
  describe.
