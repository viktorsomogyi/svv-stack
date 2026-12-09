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
`<model-id>-<effort>[-fast]`, such as `claude-opus-5-5-high`. Resolve a role's
`<model-id> <effort>` value in this order:

1. Build `<model-id>-<effort>`. If the `Task` tool lists that slug, pass it.
2. Otherwise, pass the listed slug of the same model ID with the highest effort
   at or below the role's effort.
3. Otherwise, run the model headless, as in the Claude Code adapter's step 3.
4. If none of that works, omit `model` and say that the role ran on the session
   model.

For an `inherit` value, omit `model`.

Cursor routes `Task` models through its own backend, so a model ID that works
in another harness might not appear in the slug list. Say so once per session
when a role falls back.

## setup

List the slugs that the `Task` tool's `model` field accepts in this session,
and treat them as `listed`. Derive each model ID by removing the trailing
effort and `-fast` tokens, and offer `inherit` as an extra option. If the tool
lists none, ask the user to paste slugs and mark them `unverified`.

## Paths

| Neutral | Cursor |
| --- | --- |
| Always-applied instructions | `.cursor/rules/*.mdc` with `alwaysApply: true`, or `AGENTS.md`. |
