---
name: code-review
description: Review the changes on the current branch, or on a given pull request, for correctness, consistency, design, security, and tests. A code-reviewer agent reviews the diff, and an independent review-verifier agent validates every finding before reporting. Use when asked to do a code review, to review HEAD or a branch, or when another skill such as review-loop calls for a review.
argument-hint: "[pr-number]"
---

# Code review

Read `<svv-stack>/docs/conventions.md` first. It defines the verbs this skill
uses. Then read the harness adapter and the models file that `conventions.md`
points to, and don't spawn anything before you have: together they say which
model each spawn runs on. If a read fails, retry it another way.

## Step 1: Understand the change

- If given a PR number, check it out with `gh pr checkout <pr_number>`.
- If the caller gives a base commit, use it as the base and skip the next two
  steps.
- Pick the remote with the `remote` setting in
  [`workflow.md`](../../docs/workflow.md). Find its default branch with
  `git symbolic-ref --short refs/remotes/<remote>/HEAD`. If that fails, try
  `main`, `master`, then `trunk`.
- Find the base with `git merge-base <remote>/<default-branch> HEAD`.
- Run `git diff <base>...HEAD` to see the branch's changes.
- Get the purpose from `git log <base>..HEAD --oneline` or the user's
  description.

Don't review the diff yourself. The next steps hand the review and its
validation to separate agents, so each runs on its own role's model and starts
from its brief instead of your reasoning.

## Step 2: Review

Spawn the `code-reviewer` agent. Give it the base, the diff range
`<base>...HEAD`, the purpose, the commits, and the worktree path. Add the
requirements and any context the user or the caller gave, such as what to
focus on: the agent sees only its brief. It returns numbered findings with
evidence, and a module-structure assessment.

## Step 3: Independent validation

If the review has no findings, skip this step.

Spawn the `review-verifier` agent. Give it the findings, the base, the diff
range, the purpose, and the worktree path. It keeps the findings that hold up
and drops the rest. Apply any corrected severity or location it gives. The
kept findings form the output.

## Step 4: Output

Keep comments concise.

List the commits first, with `git log --oneline <base>..HEAD`.

Then report the kept findings by category, in this order: Correctness,
Consistency, Design and maintainability, Security, Tests.

Include the reviewer's module-structure assessment under Design and
maintainability, even if it has no actionable findings. End with how many
findings the verifier dropped.

#### Short issue summary

- **Severity**: `Critical` | `Warning` | `Suggestion`
- **Location**: filename and function or line reference
- **Issue**: what the problem is
- **Recommendation**: how to fix it
