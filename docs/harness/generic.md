# svv-stack in another harness

Use this file when no other adapter matches your harness.

| Verb | Any harness |
| --- | --- |
| Spawn a subagent on role `<role>` | Use the harness's subagent tool with the role's model if it has one. Otherwise write the brief to a temporary file outside the repository and run a headless CLI with the file on standard input, such as `codex exec -m <model-id> - < <brief-file>` or `claude -p --model <model-id> < <brief-file>`. Run the command on its own, with literal paths, so that permission rules can match it. Keep a headless run to read-only work unless the user approved edits. For an approved edit run, pass the CLI's flag for it, such as `-s workspace-write` for `codex exec` or `--permission-mode acceptEdits` for `claude -p`. If neither works, follow the inline fallback in [`conventions.md`](../conventions.md). |
| Spawn the `<name>` agent | Same as a role subagent, on `<role>` when the skill names one and on the agent's role otherwise, with the body of `<svv-stack>/agents/<name>.md` at the top of the brief. |
| Run the `<name>` skill | Read `<svv-stack>/skills/<name>/SKILL.md` and follow it. |
| Ask the user | Ask in plain text and wait. |
| Keep a todo list | Keep the list in your reply and update it at each step. |

Poll a background job through its output file or exit status, never by matching
its process name, and give the wait a time limit.

If you write an adapter for a new harness, copy this file to
`docs/harness/<harness>.md`, fill in each row, and add it to the list in
`conventions.md`.
