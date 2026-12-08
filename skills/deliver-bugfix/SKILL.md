---
name: deliver-bugfix
description: Take a bug from an issue-tracker ticket all the way to an open pull request. Validate the bug, reproduce it with a failing unit test, gate on complexity, fix it, strip needless comments, commit, run the review-loop skill until the review is clean, then open the PR. Use whenever the user asks to fix, take, pick up, or deliver a bug or a ticket (for example "fix PROJ-123", "take this bug to a PR", "deliver a fix for this ticket"), even if they don't list the steps.
argument-hint: "[ISSUE-KEY-OR-URL]"
---

# Deliver a bugfix

Read `<svv-stack>/docs/conventions.md` and `<svv-stack>/docs/workflow.md`
first. They define the verbs and the optional workflow settings.

Work through the stages in order. Each either moves the fix forward or stops
with a clear report. The stop points exist because a wrong or oversized fix
costs reviewers more than an early question costs the user.

Delegate implementation to a subagent on role `implement`: the reproducing test
in step 3 and the fix in step 5. The `review-loop` skill in step 8 delegates its
fixes the same way. Give the subagent the ticket summary, root cause, chosen
approach, worktree path, and tests to run, and have it report the changed files
and test results. Keep the decisions, stop points, user questions, commits, and
PR yourself.

Spawn the `implement` subagent one step higher when its work touches one of
the risk areas that step 4 lists. For the step 3 test, judge from the cause you
traced in step 2. For the step 5 fix, use the step 4 estimate.

Keep a short running log for the final report: the ticket, the reproducing
test, the alternatives and the chosen one, the estimate, the review findings and
what you did with each, and the PR URL.

## 1. Get the ticket

If the user gave no issue key or link, ask and wait. The ticket is the source of
truth for expected behavior, so don't infer the bug from the branch name.

Read the ticket as the issue-trackers section of `workflow.md` describes: the
description, comments, and linked issues. Note the expected and observed
behavior, versions, and any logs or stack traces.

Work in a new git worktree, not the current checkout. Name the folder
`<issue-key-lowercase>-<short-slug>` and the branch `bug/<same name>`. Always
use `bug/`, not `branch_prefix`. Take `remote` and `worktree_root` from
`workflow.md`.

```bash
git fetch <remote>
git worktree add -b <branch> <worktree_root>/<name> <remote>/<default-branch>
cd <worktree_root>/<name>
```

Pin the toolchain as the project's instructions say, such as a Java, Node, or
Python version, and check it before any build or test. Leave version-manager
files out of the change unless the project tracks them.

If a worktree or branch for this ticket already exists (`git worktree list`),
ask the user whether to reuse it instead of creating a second one. Run every
later step inside the new worktree.

## 2. Verify the bug is real

Trace the code path the ticket describes before writing anything. Decide
whether it's a bug, or intended behavior, a misconfiguration, or already fixed
on the default branch (check `git log` for the area).

If it isn't valid or you can't find a plausible cause, stop. Report what you
checked, the evidence, and your conclusion. Don't write a speculative fix.

## 3. Reproduce it with a unit test

Write a test that fails on the current code for the reason the ticket
describes. Run it and confirm the failure matches the bug, not an unrelated
setup error. A test that fails for the wrong reason proves nothing.

Prefer the smallest scope that shows the bug: a unit test next to the class's
existing tests. If the bug only shows at a higher level, such as an integration
test, say why and use the lowest level that works.

If you can't reproduce it after a real attempt, stop and report what you tried.

## 4. Choose the approach and estimate the complexity

List the realistic ways to fix the root cause. If there's more than one, stop
and present them. For each, give a sentence on what it changes and its
trade-offs, such as scope, risk, and behavior change. Say which you recommend
and why, then wait for the user's choice. Don't pick one yourself, even when it
looks obvious.

Record every alternative, and which was chosen and why. The PR lists them in
step 10.

For the chosen approach, estimate:

- The files and modules touched.
- The approximate changed lines, including tests.
- The risk areas, such as concurrency, on-disk or wire formats, public configs,
  metadata or protocol changes, and behavior shared across many callers.

If the fix looks complex, or exceeds about 500 changed lines, stop and tell the
user. Give the exact reasons (files, risks, size), propose how to split it into
smaller PRs if possible, and ask whether to continue. Otherwise state the
estimate in one line and carry on.

If the chosen approach changes module responsibilities, shared interfaces,
dependency direction, or state ownership, run the `software-design` skill in
design mode before step 5. Include its design brief in the implementation
handoff and have the implementer check for drift as it makes the fix. Keep the
chosen approach and approval gates from this step.

## 5. Fix the bug

Fix the root cause, not the symptom the test checks. Keep the change minimal and
match the surrounding code's conventions and the repo's `AGENTS.md` or
`CLAUDE.md`.

Run the reproducing test (it now passes) and the other tests for the touched
classes. Run the repo's formatter or linter, if any. Don't move on with failing
tests.

## 6. Strip unnecessary comments

Spawn the `comment-sicko` agent on the current diff against the default branch.
Apply its proposed removals. If it removed anything inside code, rerun the
tests.

## 7. Commit

Commit the test and fix together with `git commit` and the `commit_args` from
`workflow.md`. Follow the repo's commit conventions and put the issue key in
the message. Include the attribution trailers the repo or session asks for.

## 8. Run the review loop

Run the `review-loop` skill on `HEAD` with these inputs:

- The requirements: the ticket's expected behavior.
- The chosen approach from step 4, its scope, and the rejected alternatives.
- The reproducing test and the other tests for the touched classes.

The branch isn't pushed yet, so the loop amends its fixes into the single
commit.

Handle the outcome:

- Clean: continue with step 9.
- A finding the user accepted as a known limitation: continue, and describe the
  gap in the PR's risks or known-limitations section in step 10.
- The user chose to switch approach: go back to step 4 with the new approach and
  estimate again.
- Stopped for non-convergence: follow the user's answer.

Keep the loop's report for the final report.

## 9. Strip comments again

Run `comment-sicko` again on the full diff, apply its removals, rerun the tests
if code changed, and amend the commit.

## 10. Open the PR

If the project's instructions name a prose linter or other pre-PR check, run it
and fix what it reports.

Push with `git push -u <remote> <branch>`. Write the PR body with a PR-writing
skill if one is installed, otherwise follow the repo's PR template. Use the
failing-then-passing reproducing test as the Evidence section. Write the title
in the repo's conventional format, with the issue key.

If step 4 found more than one fix, add an `## Alternatives` section after the
template's sections, however easy the choice was. Briefly list each alternative
and why it wasn't chosen. Name the chosen approach and the reason, including
when the user picked it.

Open the PR as a draft with `gh pr create --draft`.

## Final report

End with:

- The ticket and a one-sentence root cause.
- The reproducing test (`path:line`).
- The alternatives and the chosen one, if there was more than one.
- The complexity estimate.
- The number of review rounds, and the findings: fixed, declined (with the
  reason), accepted as known limitations, and suggestions left open.
- The PR URL.
