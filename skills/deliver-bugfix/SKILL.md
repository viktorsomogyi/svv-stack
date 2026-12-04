---
name: deliver-bugfix
description: Take a bug from an issue-tracker ticket all the way to an open pull request. Validate the bug, reproduce it with a failing unit test, gate on complexity, fix it, strip needless comments, commit, run the review-loop skill until the review is clean, then open the PR. Use whenever the user asks to fix, take, pick up, or deliver a bug or a ticket (for example "fix PROJ-123", "take this bug to a PR", "deliver a fix for this ticket"), even if they don't list the steps.
argument-hint: "[ISSUE-KEY-OR-URL]"
---

# Deliver a bugfix

Read `<svv-stack>/docs/conventions.md` and `<svv-stack>/docs/workflow.md`
before you start. They define the verbs this skill uses and the optional
workflow settings.

Work through these stages in order. Each stage either moves the fix forward or
stops with a clear report. The stop points exist because a wrong or oversized
fix costs reviewers more than an early question costs the user.

Delegate the implementation work to a subagent on role `implement`. That work
is writing the reproducing test in step 3 and the fix in step 5. The
`review-loop` skill in step 8 delegates its fixes the same way. Give the
subagent the ticket summary, the root cause, the chosen approach, the worktree
path, and the tests to run. Have it report back the changed files and the test
results. Keep the orchestration yourself:
the decisions, the stop points, the questions to the user, the commits, and the
PR.

Keep a short running log for the final report: the ticket, the reproducing test,
the fix alternatives and the chosen one, the estimate, the review findings and
what you did with each, and the PR URL.

## 1. Get the ticket

If the user didn't give an issue key or link, ask for it and wait. The ticket
is the source of truth for the expected behavior, so don't infer the bug from
the branch name alone.

Read the ticket as the issue-trackers section of `workflow.md` describes. Read
the description, the comments, and linked issues. Note the expected behavior,
the observed behavior, the versions, and any logs or stack traces.

Do the work in a new git worktree, not in the current checkout, so that parallel
fixes don't step on each other. Name the worktree folder
`<issue-key-lowercase>-<short-slug>` and the branch `bug/<same name>`, for
example folder `proj-123-file-leak` and branch `bug/proj-123-file-leak`. Always
use `bug/`, not `branch_prefix`. Take `remote` and `worktree_root` from
`workflow.md`.

```bash
git fetch <remote>
git worktree add -b <branch> <worktree_root>/<name> <remote>/<default-branch>
cd <worktree_root>/<name>
```

Pin the toolchain the way the project's instructions say, such as a Java, Node,
or Python version, and check the version before you run any build or test.
Leave version-manager files out of the change unless the project tracks them.

If a worktree or branch for this ticket already exists (check
`git worktree list`), ask the user whether to reuse it rather than creating a
second one. Run every later step from inside the new worktree.

## 2. Verify the bug is real

Trace the code path the ticket describes before writing anything. Decide whether
the behavior is a bug, or whether it's intended behavior, a misconfiguration, or
something already fixed on the default branch (check `git log` for the area).

If the bug isn't valid or you can't find a plausible cause, stop. Report what you
checked, the evidence, and your conclusion. Don't write a speculative fix.

## 3. Reproduce it with a unit test

Write a test that fails on the current code for the reason the ticket describes.
Run it and confirm that the failure message or assertion matches the bug, not an
unrelated setup error. A test that fails for the wrong reason proves nothing.

Prefer the smallest scope that shows the bug: a unit test next to the existing
tests for the class. If the bug can only show up at a higher level, such as an
integration test, say why and use the lowest level that works.

If you can't reproduce it after a real attempt, stop and report what you tried.

## 4. Choose the approach and estimate the complexity

List the realistic ways to fix the root cause. If there's more than one, stop
and present them to the user. For each one, give a sentence on what it changes
and its trade-offs, such as scope, risk, and behavior change. Say which one you
recommend and why, then wait for the user's choice. Don't pick one yourself,
even when the choice looks obvious.

Record every alternative you considered, and which one was chosen and why. The
PR lists them in step 10.

For the chosen approach, estimate:

- The files and modules the fix touches.
- The approximate number of changed lines, including tests.
- The risk areas, such as concurrency, on-disk or wire formats, public configs,
  metadata or protocol changes, and behavior shared across many callers.

If the fix looks complex, or larger than about 500 changed lines, stop and tell
the user. Give the exact reasons (which files, which risks, why the size),
propose how to split it into smaller PRs if possible, and ask whether to
continue. Otherwise state the estimate in one line and carry on.

## 5. Fix the bug

Fix the root cause, not the symptom the test happens to check. Keep the change
minimal and match the conventions of the surrounding code and the repo's
`AGENTS.md` or `CLAUDE.md`.

Run the reproducing test (it now passes) and the other tests for the touched
classes. Run the formatter or linter the repo uses, if any. Don't move on with
failing tests.

## 6. Strip unnecessary comments

Spawn the `comment-sicko` agent on the current diff against the default
branch. Apply the removals it proposes. If it removed anything inside code, run
the tests again.

## 7. Commit

Commit the test and the fix together with `git commit` and the `commit_args`
from `workflow.md`. Follow the repo's commit conventions and put the issue key
in the message. Include the attribution trailers the repo or session asks for.

## 8. Run the review loop

Run the `review-loop` skill on `HEAD`. Pass it these inputs:

- The requirements: the expected behavior from the ticket.
- The chosen approach from step 4, its scope, and the rejected alternatives.
- The reproducing test and the other tests for the touched classes.

The branch isn't pushed yet, so the loop amends its fixes into the single
commit.

Handle the loop's outcome:

- Clean: continue with step 9.
- A finding the user accepted as a known limitation: continue, and describe the
  gap in the PR's risks or known-limitations section in step 10.
- The user chose to switch the approach: go back to step 4 with the new
  approach and estimate it again.
- Stopped for non-convergence: follow the user's answer.

Keep the loop's report for the final report.

## 9. Strip comments again

The review fixes often add comments. Run `comment-sicko` again on the full diff,
apply its removals, run the tests if code changed, and amend the commit.

## 10. Open the PR

If the project's instructions name a prose linter or other pre-PR check, run
it and fix what it reports.

Push the branch with `git push -u <remote> <branch>`. Write the PR body with a
PR-writing skill if one is installed. Otherwise follow the repo's PR template.
Use the failing-then-passing reproducing test as the Evidence section. Write
the title in the repo's conventional format, with the issue key.

If step 4 found more than one way to fix the bug, add an `## Alternatives`
section after the template's sections, whether the choice was easy or not. List
each alternative briefly: what it was and why it wasn't chosen. Name the chosen
approach and the reason for it, including when the user picked it.

Open the PR as a draft with `gh pr create --draft`.

## Final report

End with:

- The ticket and a one-sentence root cause.
- The reproducing test (`path:line`).
- The alternatives considered and the chosen one, if there was more than one.
- The complexity estimate.
- The number of review rounds, and the findings: fixed, declined (with the
  reason), accepted as known limitations, and suggestions left open.
- The PR URL.
