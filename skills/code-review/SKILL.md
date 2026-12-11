---
name: code-review
description: Review the changes on the current branch, or on a given pull request, for correctness, consistency, design, security, and tests, then have an independent reviewer validate every finding before reporting. Use when asked to do a code review, to review HEAD or a branch, or when another skill such as review-loop calls for a review.
argument-hint: "[pr-number]"
---

# Code review

Read `<svv-stack>/docs/conventions.md` first. It defines the verbs this skill
uses.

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

## Step 2: Review against these criteria

### Correctness

- Existing invariants the change violates. Highlight these.
- Logic bugs, off-by-one errors, wrong conditions.
- Unhandled edge cases, null or undefined values, empty collections.
- Missing, swallowed, or inconsistent error handling.
- A fix that covers only some of the paths to the bad state, such as another
  caller or entry point, a direct hand-off that skips the changed check, or a
  sibling copy of the same logic.

### Consistency

- Match with established patterns in the surrounding code.
- Naming of variables, functions, files, and components.
- Abstraction level consistent with the module.

### Design and maintainability

- Run the `software-design` skill in review mode with the purpose, base, and
  diff range from step 1. Include its cross-module assessment and candidate
  findings in this review; pass the findings through step 3 with the others.
- Obvious performance issues, such as N+1 queries or blocking calls.

### Security

- Hardcoded secrets or credentials.
- Unsafe handling of user input.
- Missing or inconsistent authentication or authorization checks.

### Tests

- Test coverage of the changes.
- Existing tests that the change invalidates.
- Obvious missing edge cases.
- Tests that can pass or fail by chance: sleeps, races, unordered collections,
  shared state, or timing margins of zero.
- Tests placed apart from the class's existing tests without a reason.

## Step 3: Independent validation

Spawn a subagent on role `verify`. Give it the step 2 findings, the base, and
the diff range. Ask it to check each finding against the code and drop those
that don't hold up. The surviving findings form the output.

If the caller says it validates the findings itself, skip this step. Output
the step 2 findings, mark them unvalidated, and give the base and the diff
range. A caller that runs this skill in a subagent does this, because some
harnesses don't let a subagent spawn another one.

## Step 4: Output

Keep comments concise.

List the commits first, with `git log --oneline <base>..HEAD`.

Then report issues by category, in this order: Correctness, Consistency,
Design and maintainability, Security, Tests.

Include the short module-structure assessment from `software-design` under
Design and maintainability, even if it has no actionable findings.

#### Short issue summary

- **Severity**: `Critical` | `Warning` | `Suggestion`
- **Location**: filename and function or line reference
- **Issue**: what the problem is
- **Recommendation**: how to fix it
