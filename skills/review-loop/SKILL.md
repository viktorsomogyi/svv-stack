---
name: review-loop
description: Run code review and fix rounds on the current branch until a review comes back clean. Each round runs the code-review skill in a fresh subagent, has an implement subagent fix every correctness finding, every outdated or stale finding, and every warning or worse, and commits. The loop stops to ask the user when a fix would leave the chosen approach, such as touching upstream Kafka code. Use when the user asks to review and fix a branch until it's clean, to "loop the review", to address review findings until none are left, or when another skill such as deliver-bugfix calls for the review loop.
argument-hint: "[requirements or ticket]"
---

# Review loop

Read `<svv-stack>/docs/conventions.md` before you start. It defines the verbs
this skill uses.

Run review and fix rounds on `HEAD` until the requirements are met. Then report
what happened to every finding.

## Inputs

The loop needs these inputs. A calling skill passes them. If you were invoked
directly, collect them from the conversation, the commit messages, the PR body,
or the linked ticket. Ask the user only for what you can't find.

- The requirements: the behavior the change must deliver, such as the expected
  behavior from the ticket.
- The chosen approach and its scope: which code the change is meant to touch.
- The rejected alternatives, if any.
- The tests that prove the change: the reproducing or feature tests, plus the
  other tests for the touched classes.

## Delegation

Spawn a subagent on role `implement` to make the fixes. Give it the
findings to fix, the chosen approach and its scope, the worktree path, and the
tests to run. Have it report back the changed files and the test results. Keep
the decisions, the stop points, the questions to the user, and the commits
yourself.

## The loop

Repeat until a review round comes back clean:

1. Spawn a subagent on role `review` that runs the `code-review` skill on
   `HEAD`. Use a new subagent each round, so the review isn't anchored on your
   own reasoning or on the previous round.
2. Collect the findings that must be addressed:
   - Every Correctness finding, at any severity.
   - Every finding about something outdated or stale, at any severity and in
     any category. Examples are a comment, Javadoc, doc, log message, test
     name, or config description that no longer matches the code. Stale text
     misleads the next reader as much as a logic bug does.
   - Every `Warning` or `Critical` finding in the other categories.
3. If there are none, the loop ends. Otherwise, check each one against the
   approach (see the next section), have the fix subagent fix the rest, run the
   tests, and commit (see "Commits"). Then start the next round.

The requirements are met when all of these hold:

- The latest review round has no findings that must be addressed.
- The tests that prove the change and the other tests for the touched classes
  pass.
- The change still delivers the requirements.

## Findings that the chosen approach can't fix

Before you hand a must-fix finding to the fix subagent, check whether it can be
fixed within the chosen approach. If a fix would require any of the following,
stop the loop and ask the user:

- Switching to a rejected alternative.
- Changing code outside the chosen approach's scope, such as vendored or
  upstream code the team doesn't own. The project's ownership file, such as
  `CODEOWNERS`, or its `AGENTS.md` says which paths those are.
- Changing the agreed scope or behavior in another way, such as a shutdown-order
  change or a new cross-component dependency.

Tell the user which finding it is, why the chosen approach can't address it, and
what the fix would take. Then offer these options:

- Accept it as a known limitation. Keep the finding open, describe the gap in
  the PR's risks or known-limitations section, and suggest a follow-up ticket.
- Switch the approach. End the loop and hand back to the caller, or to the user
  if you were invoked directly, so the new approach is chosen and estimated
  first.

Don't fix such a finding by quietly expanding the change. For example, if a
crash case can only be closed by editing a vendored library that the chosen
approach deliberately left alone, document that gap instead of editing the
library.

## Findings you disagree with

If you think a finding is wrong, don't skip it silently. Record why in the
report. Don't count it, or a finding the user accepted as a known limitation,
against the exit condition in later rounds. List the remaining `Suggestion`
findings in the report without applying them.

## Non-convergence

If the same finding comes back after you fixed it, or a round introduces as
many must-fix findings as it resolved, stop after the third such round. Show
the user the findings that keep recurring, and ask how to proceed, rather than
looping forever.

## Commits

Commit with `git commit` and the `commit_args` from
[`workflow.md`](../../docs/workflow.md).

- If the branch isn't pushed, or `HEAD` isn't on the remote yet, amend the
  fixes into the last commit with `git commit --amend` with the same `commit_args`, so the
  branch stays one clean commit.
- If `HEAD` is already pushed, add a new commit for each round instead of
  amending. Amending would need a force-push, which the loop never does.

## Report

End with:

- The outcome: clean, stopped for a finding the approach can't fix, or stopped
  for non-convergence.
- The number of review rounds.
- The findings: fixed, declined (with the reason), accepted as known
  limitations, and suggestions left open.
- Any known limitation that the PR's risks or known-limitations section must describe.
