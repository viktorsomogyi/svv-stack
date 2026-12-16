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

These rows apply to roles on OpenAI's models. Run a spawn on a role whose model
is from another provider with the `codex exec` fallback below instead, as the
Models section explains.

Always pass `fork_turns: "none"`. The default, `all`, hands the subagent this
whole conversation, and svv-stack's subagents start fresh from their brief.

Codex can run multi-agent work in explicit-request mode, which allows a spawn
only when the user, `AGENTS.md`, or a skill asks for one. A spawn verb in an
svv-stack skill is that request, as [`conventions.md`](../conventions.md)
says. Spawn the agent rather than doing its step inline.

`spawn_agent` is a direct tool call, even when the session runs commands
through a scripting tool, and it doesn't appear in that tool's namespace.
Check the direct tools before you decide that the session has none.

If the session offers no `spawn_agent` tool, write the brief to a temporary
file outside the repository, such as one from `mktemp`, and run
`codex exec -m <model-id> -c model_reasoning_effort=<effort> -o <result-file> - < <brief-file>`
in the background. Then read `<result-file>`. Pass the brief on standard input,
never as a quoted argument, and run the command on its own with literal paths,
so that permission rules can match it. Put the agent's body at the top of the
brief if the verb names one. `codex exec` starts read-only, so add
`-s workspace-write` for a run that has to edit files, such as the
`implementer` agent's.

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

Codex hands `spawn_agent`'s message to the child as an encrypted payload that
only OpenAI's models can read. A child on another provider's model, such as a
Claude model behind a gateway, starts without its brief and can't do the work.
So `sync-agents` writes no agent for a role whose model ID doesn't start with
`gpt-`, `o` and a digit, or `codex-`, and says so. Run that role, and every
agent on it, with the `codex exec` fallback, which passes the brief on
standard input as plain text. Don't pass such a model as a `spawn_agent`
override either. If a child says its brief is unreadable or encrypted, rerun
the step with `codex exec` on the same model. Don't move it to another model.

To report which model an agent ran on, read the `model` and
`model_reasoning_effort` fields of its file in `~/.codex/agents/`.

The `install` and `setup` steps run `sync-agents`. If `spawn_agent` rejects an
`svv-stack-` agent type for a role on an OpenAI model, tell the user once to run
`npx @viktorsomogyi/svv-stack sync-agents` and start a new session. For this
session, pass the role's model as `model` and its effort as `reasoning_effort`
if `spawn_agent` lists the model. Otherwise use the `codex exec` fallback.

An agent role fixes its model and effort. For the `<name>` agent one step
higher, on its own role, check for `~/.codex/agents/svv-stack-<name>-up.toml`,
or the same file under `$CODEX_HOME/agents/`. `sync-agents` writes that copy,
at the higher effort, for each agent a skill steps:

- If the copy exists, spawn it with `agent_type: "svv-stack-<name>-up"`.
- If it doesn't and the role's model is from another provider, use the
  `codex exec` fallback with the stepped effort.
- Otherwise, the role is already at `xhigh` or is `inherit`. Spawn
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
