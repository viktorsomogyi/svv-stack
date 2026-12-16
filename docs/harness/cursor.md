# svv-stack in Cursor

Map each neutral verb from [`conventions.md`](../conventions.md) with these
tables. If a field has no row, drop it and say so. Never pass a field or value
the tool schema rejects.

## Verbs

| Verb | Cursor |
| --- | --- |
| Spawn a subagent on role `<role>` | `Task` with `subagent_type: "generalPurpose"` and `model` from the Models section. |
| Spawn the `<name>` agent | `Task` with `subagent_type: "<name>"` and `model` for the agent's role, or for `<role>` when the skill names one. |
| Run the `<name>` skill | Read `<svv-stack>/skills/<name>/SKILL.md` and follow it. |
| Ask the user | `AskQuestion`. |
| Keep a todo list | The todo list tool. |

## Models

The `Task` tool takes Cursor model slugs, shaped
`<model-id>-<effort>[-fast]`, such as `claude-opus-5-5-high`. The session
lists the slugs it accepts for subagents, which can be fewer than the model
picker or `cursor-agent --list-models` shows. Only that subagent list counts.
Cursor marks `inherit` as the default unless the user asks for a model. The
models file is that request, as [`conventions.md`](../conventions.md) says, so
pass the slug this section resolves. Resolve a role's `<model-id> <effort>`
value in this order:

1. Build `<model-id>-<effort>`. If the `Task` tool lists that slug, pass it.
2. Otherwise, pass the listed slug of the same model ID with the highest effort
   at or below the role's effort.
3. Otherwise, run the model headless. Don't skip this step because the slug
   is missing: it's the step for that case. The models file already chose
   the model, so a read-only headless run needs no approval. Cursor's rule to
   pick a `Task` model from the subagent list covers `Task` only. A headless
   run is a separate process on a model the user configured, so it doesn't
   break that rule.
   - Write the brief to a temporary file outside the repository, such as one
     from `mktemp`. If the verb names an agent, put the body of
     `<svv-stack>/agents/<name>.md` at the top of the brief.
   - Run one of these commands on its own, with literal paths, not chained
     with `&&` or `;` and not through shell variables, so that permission
     rules can match it:
     - A Claude model: `claude -p --model <model-id> < <brief-file>`.
     - Any other model:
       `codex exec -m <model-id> -c model_reasoning_effort=<effort> -o <result-file> - < <brief-file>`,
       then read `<result-file>`.
     - If `codex` isn't installed, or its provider doesn't serve the model,
       and `opencode models` lists it as `<provider>/<model-id>`:
       `opencode run -m <provider>/<model-id>#<effort> < <brief-file>`.
   - A headless run can't ask for approval and doesn't share this session's
     permissions, so keep it read-only unless the user approved edits for it.
     `codex exec` starts read-only, so an approved edit run needs
     `-s workspace-write`, and `claude -p` needs
     `--permission-mode acceptEdits`.
     Ask once per session before you run the `implementer` agent headless. If
     the user declines, go to step 4.
4. If none of that works, omit `model` and say that the role ran on the session
   model.

For an `inherit` value, omit `model`.

Cursor routes `Task` models through its own backend, so a model ID that works
in another harness might not appear in the slug list. Say so once per session
when a role falls back.

## setup

List the slugs that the session's subagent model list offers, and treat them
as `listed`. Don't use the model picker's list: it can name models that
subagents can't use. Derive each model ID by removing the trailing
effort and `-fast` tokens, and offer `inherit` as an extra option. If the tool
lists none, ask the user to paste slugs and mark them `unverified`.

## Paths

| Neutral | Cursor |
| --- | --- |
| Always-applied instructions | `.cursor/rules/*.mdc` with `alwaysApply: true`, or `AGENTS.md`. |
