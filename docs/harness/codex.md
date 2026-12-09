# svv-stack in Codex

Map each neutral verb from [`conventions.md`](../conventions.md) with these
tables.

## Verbs

| Verb | Codex |
| --- | --- |
| Spawn a subagent on role `<role>` | If the session offers a subagent tool, use it with the role's model. Otherwise run `codex exec -m <model-id> -c model_reasoning_effort=<effort> "<brief>"` in the background and read its final message. |
| Spawn the `<name>` agent | Same as a role subagent, on `<role>` when the skill names one and on the agent's role otherwise. Put the body of `<svv-stack>/agents/<name>.md` at the top of the brief. |
| Run the `<name>` skill | Read `<svv-stack>/skills/<name>/SKILL.md` and follow it. |
| Ask the user | Ask in plain text and wait. |
| Keep a todo list | The plan tool, if offered. Otherwise keep the list in your reply. |

## Models

Codex sends every model ID to the provider in `~/.codex/config.toml`. Any model ID
that provider serves works as-is. For an
`inherit` value, omit `-m` and `-c model_reasoning_effort`.

## setup

Treat the `model` value in `~/.codex/config.toml` as `listed`. Codex has no
local command that lists other models, so ask the user to paste any other ID
and mark it `unverified`. Offer the probe in the setup skill to check it. Don't
read the provider's credentials.

## Paths

| Neutral | Codex |
| --- | --- |
| Always-applied instructions | `AGENTS.md`, and `~/.codex/AGENTS.md` for user-wide instructions. |
| Skills | `~/.agents/skills/` for the user, and `.agents/skills/` in a repository. |
