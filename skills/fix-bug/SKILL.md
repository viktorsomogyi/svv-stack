---
name: fix-bug
description: Fix one known bug in the current checkout. Verify the bug is real, reproduce it with a failing unit test, choose the approach and gate on complexity, fix it, strip needless comments, commit, and run the review-loop skill until the review is clean. Takes a bug description, such as a confirmed hunt-and-verify finding, and needs no ticket, branch, or pull request. Use when asked to fix a bug that's already been found, when hunt-and-verify fixes what it confirms, or when another skill such as deliver-bugfix calls for the fix.
argument-hint: "[bug description]"
---

# Fix a bug

Read `<svv-stack>/docs/conventions.md` and `<svv-stack>/docs/workflow.md`
first. They define the verbs and the optional workflow settings.

Work through the stages in order. Each either moves the fix forward or stops
with a clear report. The stop points exist because a wrong or oversized fix
costs reviewers more than an early question costs the user.

## Inputs

A calling skill passes these. If invoked directly, collect them from the
conversation, and ask the user only for what you can't find.

- The bug: where it is, what triggers it, the expected and the actual
  behavior, and the evidence, such as a trace or a failing run. A confirmed
  `hunt-and-verify` finding has all of these. A variant family is one bug with
  several sites: the same mistake repeated where the same fix applies.
- Optional: candidate fixes the caller already found, such as an existing
  commit that fixes the bug. Step 3 weighs them with the other alternatives.
- Where the expected behavior comes from, such as documentation, a contract, or
  a ticket.
- Optional: commit options for this run, such as unsigned commits. See
  "Options you give in the request" in `workflow.md`.
- An ID for the commit message, such as an issue key. If there's none, use a
  short ID such as `HV-1`.
- Whether to decide on your own. By default, ask the user at the stop points.
  If the caller says to decide on your own, as in a headless run, follow the
  "deciding on your own" rule at each stop point instead.

Work in the current checkout and on the current branch. Creating branches or
worktrees, pushing, and opening pull requests are up to the caller. Before you
change anything, record `git rev-parse HEAD` as the base. The steps that follow
use it.

## Delegation

Delegate implementation to a subagent on role `implement`: the reproducing test
in step 2 and the fix in step 4. The `review-loop` skill in step 7 delegates its
fixes the same way. Give the subagent the bug, the root cause, the chosen
approach, the checkout path, and the tests to run, and have it report the
changed files and test results. Keep the decisions, stop points, user
questions, and commits yourself.

Spawn the `implement` subagent one step higher when its work touches one of
the risk areas that step 3 lists. For the step 2 test, judge from the cause you
traced in step 1. For the step 4 fix, use the step 3 estimate.

Run every test, build and reproduction in the foreground with a time limit
well above how long the command normally takes, such as
`timeout <seconds> <command>`, and have subagents do the same. A
command that hangs is a result: record the command and how long it ran, then
stop waiting. Treat a hang as reproducing the bug only when the bug is a hang.

Keep a short running log for the report: the bug, the reproducing test, the
alternatives and the chosen one, the estimate, the bypass check and the
variant sites, and the review findings and what you did with each.

## 1. Verify the bug is real

Trace the code path the bug description gives before writing anything. Decide
whether it's a bug, or intended behavior, a misconfiguration, or already fixed
(check `git log` for the area).

If it isn't valid or you can't find a plausible cause, stop. Report what you
checked, the evidence, and your conclusion. Don't write a speculative fix.

## 2. Reproduce it with a unit test

Write a test that fails on the current code for the reason the bug description
gives. Run it and confirm the failure matches the bug, not an unrelated setup
error. A test that fails for the wrong reason proves nothing.

Prefer the smallest scope that shows the bug: a unit test next to the class's
existing tests. If the bug only shows at a higher level, such as an integration
test, say why and use the lowest level that works.

If you can't reproduce it after a real attempt, stop and report what you tried.

## 3. Choose the approach and estimate the complexity

List the realistic ways to fix the root cause, including any candidate fixes
the caller passed. If there's more than one, stop
and present them. For each, give a sentence on what it changes and its
trade-offs, such as scope, risk, and behavior change. Say which you recommend
and why, then wait for the user's choice. Don't pick one yourself, even when it
looks obvious.

Deciding on your own: pick the one you recommend and log why.

Record every alternative, and which was chosen and why. The report lists them.

For the chosen approach, estimate:

- The files and modules touched, at every site of a variant family.
- The approximate changed lines, including tests.
- The risk areas, such as concurrency, on-disk or wire formats, public configs,
  metadata or protocol changes, and behavior shared across many callers.

If the fix looks complex, or exceeds about 500 changed lines, stop and tell the
user. Give the exact reasons (files, risks, size), propose how to split it into
smaller changes if possible, and ask whether to continue. Otherwise state the
estimate in one line and carry on.

Deciding on your own: don't fix a complex bug. Revert the reproducing test,
and report the bug as skipped with the reasons and the proposed split.

If the chosen approach changes module responsibilities, shared interfaces,
dependency direction, or state ownership, run the `software-design` skill in
design mode before step 4. Include its design brief in the implementation
handoff and have the implementer check for drift as it makes the fix. Keep the
chosen approach and approval gates from this step.

## 4. Fix the bug

Fix the root cause, not the symptom the test checks. Keep the change minimal and
match the surrounding code's conventions and the repo's `AGENTS.md` or
`CLAUDE.md`.

Then check that the fix is complete:

- **Bypass check.** Name one input, caller or code path that reaches the same
  bad state without going through the changed code, such as another entry
  point, a direct hand-off that skips the patched check, or a second copy of
  the logic. If you can name one, the fix is at the wrong layer or covers only
  part of the bug: extend it, or move it to where every path passes, and
  rerun the reproducing test.
- **Variant search.** Search the codebase for the same mistake elsewhere: the
  same copied pattern, the same API misuse, or the sibling method that should
  behave alike. Fix the sites where the same fix applies in this change, with
  a test for each, as long as the step 3 estimate still holds. List the
  others in the report as follow-ups.

Run the reproducing test (it now passes) and the other tests for the touched
classes. Run the repo's formatter or linter, if any. Don't move on with failing
tests.

## 5. Strip unnecessary comments

Skip this step if `git diff <base>` adds no comment lines.

Otherwise spawn the `comment-sicko` agent on `git diff <base>`. Apply its
proposed removals. If it removed anything inside code, rerun the tests.

## 6. Commit

Commit the test and fix together with `git commit`, adding the commit options
the caller gave. Follow the repo's commit conventions and put the ID in the
message. Include the attribution trailers the repo or session asks for.

## 7. Run the review loop

Run the `review-loop` skill on `HEAD` with these inputs:

- The base commit you recorded, so the review covers only this fix.
- The commit options the caller gave, if any.
- The requirements: the expected behavior from the bug description.
- The chosen approach from step 3, its scope, and the rejected alternatives.
- The paths to the bad state that the bypass check covered, and the variant
  sites fixed.
- The reproducing test and the other tests for the touched classes.

Handle the outcome:

- Clean: continue with step 8.
- A finding the user accepted as a known limitation: continue, and list the
  gap in the report.
- The user chose to switch approach: go back to step 3 with the new approach and
  estimate again.
- Stopped for non-convergence: follow the user's answer.

Deciding on your own: answer review-loop's stop points yourself. Accept a
finding the approach can't fix as a known limitation. If the loop doesn't
converge, keep the last commit whose tests pass and list the recurring findings
as known limitations.

Keep the loop's report for your report.

## 8. Strip comments again

If `git diff <base>` adds no comment lines, skip this step. Otherwise run
`comment-sicko` again on `git diff <base>`, apply its removals, rerun the
tests if code changed, and amend the commit.

## Report

End with:

- The outcome: fixed, not a bug, not reproduced, skipped as too complex, or
  stopped for a user decision.
- The bug and a one-sentence root cause.
- The reproducing test (`path:line`) and its failing and passing runs.
- The alternatives and the chosen one, if there was more than one.
- The complexity estimate.
- The bypass check, the variant sites fixed, and the follow-up sites left.
- The base and the commit.
- The number of review rounds, and the findings: fixed, declined (with the
  reason), accepted as known limitations, and suggestions left open.
