---
name: setup
description: Configure which model svv-stack uses per role and at what reasoning budget. Finds the models your harness can spawn and writes ~/.config/svv-stack/models.toml, which every svv-stack skill reads. Use for svv-stack:setup, "configure svv-stack models", "svv-stack budget", or changing svv-stack's model choices.
---

# Set up svv-stack

Read `<svv-stack>/docs/conventions.md` and your harness adapter before you
start. Then write `~/.config/svv-stack/models.toml`, which maps each role in
`<svv-stack>/docs/models.md` to a model.

## 1. Find the available models

Use the first source that gives you model IDs, and stop there:

1. **The spawn tool.** List the model IDs your harness's subagent tool accepts
   in this session. The setup section of your harness adapter says whether the
   tool lists them.
2. **Local config or CLI.** Use the source the adapter names, such as a config
   file or a CLI subcommand that lists models. Don't call a network endpoint,
   and don't read or print a credential.
3. **The user.** Ask the user to paste the model IDs they can use. Offer the
   defaults in `<svv-stack>/docs/models.md` as a starting point.

Mark each ID as `listed` if it came from source 1 or 2, or `unverified` if it
came from the user or the defaults. Never write an ID that no source gave you
and that the user didn't confirm. The aliases the adapter says are always valid
count as `listed`.

## 2. Load the current state

If `~/.config/svv-stack/models.toml` exists, read it. Its `# budget` line and
role values are the current choices. Otherwise start from the defaults in
`<svv-stack>/docs/models.md`. Drop a role that `models.md` no longer lists, and
tell the user which ones you dropped.

If the file's `# defaults` version is lower than the one in `models.md`, list
each role whose default changed since then. For the roles that still hold the
old default, offer to adopt the new one, and keep the old value if the user
declines. Never replace a value the user chose.

## 3. Pick a budget

Ask the user for a budget. Offer these options with these labels, and name the
current budget if the file records one:

- `large — default efforts`
- `medium — one step lower`
- `small — two steps lower`

Apply it to every role you're taking from the defaults, as `models.md`
describes. Keep the roles the user set to a different model or to `inherit`.

## 4. Confirm the roles

Show every role with its model and effort. Mark each `unverified` model ID.
Ask whether to accept the table or change specific roles. Offer the `listed`
models and `inherit` as the options.

## 5. Offer a probe

If any role is `unverified`, offer to check it. For each such role, spawn a
subagent on that role with the brief "Reply with the word ok." and nothing
else. A reply means the ID works. A spawn error means it doesn't: show the
error, ask for a replacement, and probe again. Skip a role the user declines
to probe, and keep it `unverified`.

## 6. Write the file

Overwrite `~/.config/svv-stack/models.toml` with the shape in `models.md`: the
header comments, the `# defaults` version from `models.md`, the `# budget`
line, one line per role, and an `unverified` list with the roles that no source
or probe confirmed. Create `~/.config/svv-stack/` if it doesn't exist.
Rerunning this skill writes the same file for the same answers.

## 7. Offer the other harnesses

Ask the user which other harnesses should load svv-stack, and for each one they
pick, give the commands or run them once they agree:

- Claude Code: `claude plugin marketplace add <svv-stack>`, then
  `claude plugin install svv-stack@svv-stack`.
- Cursor: `ln -s <svv-stack> ~/.cursor/plugins/local/svv-stack`, then restart
  Cursor.
- Codex or opencode: Run `npx @viktorsomogyi/svv-stack install --harness codex`
  or `--harness opencode`. The installer copies each skill as
  `svv-stack-<name>`, so it never collides with a skill of the same name.

## 8. Report

Tell the user the file was written, list the roles and models, and name any
role left `unverified`. Say that new sessions pick up the changes and that
rerunning this skill updates the file.
