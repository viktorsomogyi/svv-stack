# svv-stack in Codex

Map each neutral verb from [`conventions.md`](../conventions.md) with these
tables.

## Verbs

| Verb | Codex |
| --- | --- |
| Spawn a subagent on role `<role>` | `spawn_agent` with `agent_type: "svv-stack-<role>"`, `fork_turns: "none"`, a `task_name`, and the brief as `message`. Its final answer arrives when it finishes. |
| Spawn a subagent on role `<role>`, one step higher or lower | See the stepped spawn in the Models section. |
| Spawn the `<name>` agent | `spawn_agent` with `agent_type: "svv-stack-<name>"` and `fork_turns: "none"`. That agent already holds the body of `<svv-stack>/agents/<name>.md` and its role's model. |
| Spawn the `<name>` agent on role `<role>` | `spawn_agent` with `agent_type: "svv-stack-<role>"` and `fork_turns: "none"`. Put the body of `<svv-stack>/agents/<name>.md` at the top of the brief. |
| Run the `<name>` skill | Read `<svv-stack>/skills/<name>/SKILL.md` and follow it. |
| Ask the user | Ask in plain text and wait. |
| Keep a todo list | The plan tool, if offered. Otherwise keep the list in your reply. |

Always pass `fork_turns: "none"`. The default, `all`, hands the subagent this
whole conversation, and svv-stack's subagents start fresh from their brief.

If the session offers no `spawn_agent` tool, write the brief to a temporary
file outside the repository, such as one from `mktemp`, and run
`codex exec -m <model-id> -c model_reasoning_effort=<effort> -o <result-file> - < <brief-file>`
in the background. Then read `<result-file>`. Pass the brief on standard input,
never as a quoted argument. Put the agent's body at the top of the brief if the
verb names one.

## Models

The installer's `sync-agents` command writes one agent role per svv-stack role
and one per svv-stack agent to `~/.codex/agents/`, or to `$CODEX_HOME/agents/`
if that variable is set, from the models file:

- `svv-stack-<role>.toml` for each role in [`models.md`](../models.md).
- `svv-stack-<name>.toml` for each agent in `<svv-stack>/agents/`, on the model
  of its `role`.

Each file sets `model` and `model_reasoning_effort` from the role's value.
Codex sends every model ID to the provider in `~/.codex/config.toml`, so any ID
that provider serves works, even one that `spawn_agent` doesn't list as an
override. For an `inherit` value, the file sets neither, and the agent runs on
the session model.

To report which model an agent ran on, read the `model` and
`model_reasoning_effort` fields of its file in `~/.codex/agents/`.

The `install` and `setup` steps run `sync-agents`. If `spawn_agent` rejects an
`svv-stack-` agent type, tell the user once to run
`npx @viktorsomogyi/svv-stack sync-agents` and start a new session. For this
session, pass the role's model as `model` and its effort as `reasoning_effort`
if `spawn_agent` lists the model. Otherwise use the `codex exec` fallback.

An agent role fixes its model and effort. For the `<name>` agent one step
higher, on its own role, check for `~/.codex/agents/svv-stack-<name>-up.toml`,
or the same file under `$CODEX_HOME/agents/`. `sync-agents` writes that copy,
at the higher effort, for each agent a skill steps:

- If the copy exists, spawn it with `agent_type: "svv-stack-<name>-up"`.
- If it doesn't, the role is already at `xhigh` or is `inherit`. Spawn
  `svv-stack-<name>`, and say that the step had no higher effort to use.

For any other spawn one step higher or lower, such as a plain role,
call `spawn_agent` without `agent_type`, with the role's model as `model` and
the stepped effort as `reasoning_effort`, if `spawn_agent` lists that model.
Otherwise use the `codex exec` fallback with the stepped effort. Put the
agent's body at the top of the brief if the verb names one. A headless run
doesn't share this session's permissions, so keep it to read-only work unless
the user approved edits.

## setup

Treat the `model` value in `~/.codex/config.toml` and the models that
`spawn_agent` lists as overrides as `listed`. Codex has no local command that
lists the provider's other models, so ask the user to paste any other ID and
mark it `unverified`. Offer the probe in the setup skill to check it. Don't
read the provider's credentials.

The new models file takes effect in new sessions, after `sync-agents`
regenerates the agents. Codex loads agent roles when a session starts, so probe
a role headless instead of through its agent role:
`codex exec -m <model-id> -c model_reasoning_effort=<effort> "Reply with the word ok."`.

## Paths

| Neutral | Codex |
| --- | --- |
| Always-applied instructions | `AGENTS.md`, and `~/.codex/AGENTS.md` for user-wide instructions. |
| Skills | `~/.agents/skills/` for the user, and `.agents/skills/` in a repository. |
| Agents | `~/.codex/agents/`, or `$CODEX_HOME/agents/`. svv-stack generates its agents there. |
