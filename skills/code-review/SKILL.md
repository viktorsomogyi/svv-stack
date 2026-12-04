---
name: code-review
description: Review the changes on the current branch, or on a given pull request, for correctness, consistency, design, security, and tests, then have an independent reviewer validate every finding before reporting. Use when asked to do a code review, to review HEAD or a branch, or when another skill such as review-loop calls for a review.
argument-hint: "[pr-number]"
---

# Code review

Read `<svv-stack>/docs/conventions.md` before you start. It defines the verbs
this skill uses.

## Step 1: Understand the change

- If a PR number was provided, check it out with `gh pr checkout <pr_number>`.
- Pick the remote with the `remote` setting in
  [`workflow.md`](../../docs/workflow.md). Find its default branch with
  `git symbolic-ref --short refs/remotes/<remote>/HEAD`. If that fails, try
  `main`, then `master`, then `trunk`.
- Identify the base by running `git merge-base <remote>/<default-branch> HEAD`.
- Run `git diff <base>...HEAD` to see all changes introduced by this branch.
- Identify the purpose of the change from the commit messages
  (`git log <base>..HEAD --oneline`) or the user's description.

## Step 2: Review against these criteria

### Correctness

- Existing invariants that the change violates. Highlight these.
- Logic bugs, off-by-one errors, and wrong conditions.
- Unhandled edge cases, null or undefined values, and empty collections.
- Error handling that is missing, swallowed, or inconsistent.

### Consistency

- Does the code match established patterns in the surrounding codebase?
- Naming conventions for variables, functions, files, and components.
- An abstraction level consistent with the rest of the module.

### Design and maintainability

- Single responsibility: are functions or components doing too much?
- Duplicated logic that should be extracted or reused.
- Obvious performance issues, such as N+1 queries or blocking calls.

### Security

- Hardcoded secrets or credentials.
- Unsafe handling of user input.
- Missing or inconsistent authentication or authorization checks.

### Tests

- Are the changes covered by tests?
- Are existing tests still valid given the change?
- Are obvious edge cases missing from the test suite?

## Step 3: Independent validation

Spawn a subagent on role `review`. Give it the findings from step 2, the base,
and the diff range. Ask it to validate each finding against the code and to
drop the ones that don't hold up. The validated findings form the output in
step 4.

## Step 4: Output

Keep comments concise and clear.

List the commits you considered first, with `git log --oneline <base>..HEAD`.

Then report each issue by category, in this order: Correctness, Consistency,
Design and maintainability, Security, Tests.

#### Short issue summary

- **Severity**: `Critical` | `Warning` | `Suggestion`
- **Location**: filename and function or line reference
- **Issue**: what the problem is
- **Recommendation**: how to fix it
