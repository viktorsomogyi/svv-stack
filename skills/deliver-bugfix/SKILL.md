---
name: deliver-bugfix
description: Take a bug from an issue-tracker ticket all the way to an open pull request. Read the ticket, set up a worktree, check the upstream project for an existing fix when the repo is a fork, run the fix-bug skill to validate, reproduce, fix, and review it, then open the PR. Use whenever the user asks to fix, take, pick up, or deliver a bug or a ticket (for example "fix PROJ-123", "take this bug to a PR", "deliver a fix for this ticket"), even if they don't list the steps.
argument-hint: "[ISSUE-KEY-OR-URL]"
---

# Deliver a bugfix

Read `<svv-stack>/docs/conventions.md` and `<svv-stack>/docs/workflow.md`
first. They define the verbs and the optional workflow settings.

This skill wraps the `fix-bug` skill with a ticket at the start and a pull
request at the end. Keep a short running log for the final report: the
ticket, the `fix-bug` report, and the PR URL.

## 1. Get the ticket

If the user gave no issue key or link, ask and wait. The ticket is the source of
truth for expected behavior, so don't infer the bug from the branch name.

Read the ticket as the issue-trackers section of `workflow.md` describes: the
description, comments, and linked issues. Note the expected and observed
behavior, versions, and any logs or stack traces.

Also note the options the user gave with the request, as "Options you give in
the request" in `workflow.md` describes: commit options, such as unsigned
commits, and the upstream project if the repo is a fork.

## 2. Set up the worktree

Work in a new git worktree, not the current checkout. Name the folder
`<issue-key-lowercase>-<short-slug>` and the branch `bug/<same name>`. Always
use `bug/`, not `branch_prefix`. Take `remote` and `worktree_root` from
`workflow.md`. `worktree_root` is relative to the project root. If it isn't
set, ask the user for a folder inside the project, such as `.worktrees`, and
offer to save it as `worktree_root`. Make sure git ignores the folder, as the
"Worktree folder" section of `workflow.md` says.

```bash
git fetch <remote>
git worktree add -b <branch> <project-root>/<worktree_root>/<name> <remote>/<default-branch>
cd <project-root>/<worktree_root>/<name>
```

Pin the toolchain as the project's instructions say, such as a Java, Node, or
Python version, and check it before any build or test. Leave version-manager
files out of the change unless the project tracks them.

If a worktree or branch for this ticket already exists (`git worktree list`),
ask the user whether to reuse it instead of creating a second one. Run every
later step inside the worktree.

## 3. Look for an upstream fix

If the repo forks another project, a bug in the fork is often fixed upstream
already. Applying that fix is usually safer than writing a new one, and it keeps
the fork closer to upstream.

Take the upstream remote from the user's request, or from the project's
instructions. If neither names one, skip this step and say so in the report.
Don't guess it from the remote names. Otherwise fetch it and look for a fix on
its default branch and on its maintained release branches:

- Search commit messages for the ticket's terms and the affected class and
  method names: `git log <upstream>/<branch> --grep=<term> -i`.
- Search for changes to the faulty expression: `git log -S'<expression>'` or
  `-G'<regex>'` on the affected files, following renames.
- Compare the faulty code with the upstream version:
  `git show <upstream>/<branch>:<path>`.

Record one outcome:

- **Fixed upstream:** the commit, its PR or issue, and the branches that have
  it. Pass it to `fix-bug` as a candidate fix, applied with
  `git cherry-pick -x <commit>`.
- **Still upstream:** the bug is also on upstream's default branch, or on a
  maintained release branch. The fix is a candidate for an upstream
  contribution or backport; say which branches have the bug.
- **Not applicable:** the code differs too much to tell, or the fork's own
  code has the bug.

## 4. Fix the bug

Run the `fix-bug` skill in the worktree with these inputs:

- The bug: the ticket's expected and observed behavior, versions, logs, and
  stack traces.
- The ticket as the source of the expected behavior.
- The issue key as the ID.
- The upstream fix from step 3 as a candidate fix, if there is one.
- The commit options the user gave, if any.
- Ask the user at the stop points.

If `fix-bug` ends with any outcome but fixed, stop and pass its report to the
user. Otherwise keep the report for the PR.

## 5. Open the PR

If the project's instructions name a prose linter or other pre-PR check, run it
and fix what it reports.

Push with `git push -u <remote> <branch>`. Write the PR body with a PR-writing
skill if one is installed, otherwise follow the repo's PR template. Use the
failing-then-passing reproducing test as the Evidence section. Describe every
known limitation from the `fix-bug` report in the risks or known-limitations
section. Write the title in the repo's conventional format, with the issue key.

If `fix-bug` found more than one fix, add an `## Alternatives` section after the
template's sections, however easy the choice was. Briefly list each alternative
and why it wasn't chosen. Name the chosen approach and the reason, including
when the user picked it.

Say what step 3 found. If the fix is an upstream cherry-pick, link the upstream
commit and its PR. If upstream still has the bug, say so and name the affected
upstream branches, so the team can contribute the fix upstream.

Open the PR as a draft with `gh pr create --draft`.

## Final report

End with:

- The ticket and a one-sentence root cause.
- The upstream check: fixed upstream (with the commit), still upstream (with
  the branches), not applicable, or skipped.
- The reproducing test (`path:line`).
- The alternatives and the chosen one, if there was more than one.
- The complexity estimate.
- The number of review rounds, and the findings: fixed, declined (with the
  reason), accepted as known limitations, and suggestions left open.
- The PR URL.
