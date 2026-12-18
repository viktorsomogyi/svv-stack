---
name: setup
description: Configure which model svv-stack uses per role and at what reasoning budget, and where skills create worktrees. Finds the models your harness can spawn and writes ~/.config/svv-stack/models.toml, which every svv-stack skill reads, and the worktree folder in ~/.config/svv-stack/workflow.toml. Use for svv-stack:setup, "configure svv-stack models", "svv-stack budget", or changing svv-stack's model choices or worktree folder.
---

# Set up svv-stack

Read `<svv-stack>/docs/conventions.md` and your harness adapter first. Then
write `~/.config/svv-stack/models.toml`, which maps each role in
`<svv-stack>/docs/models.md` to a model, and set the worktree folder in
`~/.config/svv-stack/workflow.toml`, which
[`workflow.md`](../../docs/workflow.md) describes.

## 1. Find the available models

Use the first source that gives you model IDs, and stop there:

1. **The spawn tool.** List the model IDs your harness's subagent tool accepts
   in this session. The adapter's setup section says whether it lists them.
2. **Local config or CLI.** Use the source the adapter names, such as a config
   file or a CLI subcommand that lists models. Don't call a network endpoint,
   and don't read or print a credential.
3. **The user.** Ask them to paste the model IDs they can use. Offer the
   defaults in `<svv-stack>/docs/models.md` as a starting point.

Mark each ID `listed` (source 1 or 2) or `unverified` (the user or the
defaults). Never write an ID that no source gave you and the user didn't
confirm. Aliases the adapter says are always valid count as `listed`.

## 2. Load the current state

If `~/.config/svv-stack/models.toml` exists, read it: its `# budget` line and
role values are the current choices. Otherwise start from the defaults in
`models.md`. Drop any role `models.md` no longer lists, and tell the user which.

If the file's `# defaults` version is lower than `models.md`'s, list each role
whose default changed. For roles still on the old default, offer the new one,
and keep the old value if the user declines. Never replace a value the user
chose.

## 3. Pick a budget

Ask the user for a budget, naming the current one if the file records it:

- `large — default efforts`
- `medium — one step lower`
- `small — two steps lower`

Apply it to every role taken from the defaults, as `models.md` describes. Keep
roles the user set to another model or to `inherit`.

## 4. Confirm the roles

Show every role with its model and effort, marking each `unverified` ID. Ask
whether to accept the table or change roles. Offer the `listed` models and
`inherit` as options.

## 5. Offer a probe

If any role is `unverified`, offer to check it. For each, spawn a subagent on
that role with the brief "Reply with the word ok." and nothing else. If your
adapter's setup section gives another way to probe, use that instead. A reply
means the ID works. A spawn error means it doesn't: show the error, ask for a
replacement, and probe again. Skip roles the user declines to probe, and keep
them `unverified`.

## 6. Write the file

Overwrite `~/.config/svv-stack/models.toml` in the shape `models.md` gives: the
header comments, the `# defaults` version from `models.md`, the `# budget`
line, one line per role, and an `unverified` list of roles no source or probe
confirmed. Create `~/.config/svv-stack/` if needed. The same answers always
produce the same file.

If your adapter's setup section names a way to let the harness read
svv-stack's files without a prompt, offer it now. If it names a way to let
the harness spawn more of the roles' models as normal subagents, such as
mapping them to aliases, offer that too.

## 7. Sync the native agents

Some harnesses take a subagent's model from an agent definition, not from the
spawn call. For them, the installer generates one agent per role and one per
svv-stack agent from the models file, so they need regenerating after every
change to it. Run:

```bash
node <svv-stack>/bin/install.mjs sync-agents
```

It writes agents only for the harnesses that have svv-stack's skills, and
does nothing for the rest. If it fails, or `node` isn't available, show the
output and ask the user to run `npx @viktorsomogyi/svv-stack sync-agents`.

## 8. Set the worktree folder

Skills that create worktrees, such as `deliver-bugfix`, put them in a folder
inside the project. Ask the user which folder to use, relative to the project
root, such as `.worktrees`. There's no default. If
`~/.config/svv-stack/workflow.toml` already sets `worktree_root`, name it and
offer to keep it. The user can skip this step; skills then ask when they first
need the folder.

Write the answer as `worktree_root` in `~/.config/svv-stack/workflow.toml`.
Keep the file's other keys as they are, and create the file if it's missing.
Accept only a relative path that stays inside the project: no leading `/`, no
`~`, and no `..`.

## 9. Offer the other harnesses

Ask which other harnesses should load svv-stack. For each one picked, give the
commands, or run them once the user agrees:

- Claude Code: `claude plugin marketplace add <svv-stack>`, then
  `claude plugin install svv-stack@svv-stack`.
- Cursor: `ln -s <svv-stack> ~/.cursor/plugins/local/svv-stack`, then restart
  Cursor.
- Codex or opencode: Run `npx @viktorsomogyi/svv-stack install --harness codex`
  or `--harness opencode`. The installer copies each skill as
  `svv-stack-<name>`, so it never collides with a same-named skill, and
  generates the harness's agents from the models file.

## 10. Report

Say the files were written, list the roles and models, name any role left
`unverified`, and give the worktree folder or say it was skipped. Pass on any
warning from `sync-agents`, such as a role that runs on the session model
because no provider serves its model. Say that opencode picks up the
regenerated agents right away, other harnesses in new sessions, and that
rerunning this skill updates the files.
