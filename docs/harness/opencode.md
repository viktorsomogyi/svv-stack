# svv-stack in opencode

Map each neutral verb from [`conventions.md`](../conventions.md) with these
tables. If a field has no row, drop it and say so.

The installer copies each skill under the name `svv-stack-<name>`, because
opencode has no plugin namespace, and replaces `<svv-stack>` with an absolute
path. Where a skill says `svv-stack:<name>`, the installed skill is
`svv-stack-<name>`.

## Verbs

| Verb | opencode |
| --- | --- |
| Spawn a subagent on role `<role>` | `subagent` with `agent: "svv-stack-<role>"`, a short `description`, and a complete `prompt`. The call returns at once, and the result arrives later as a `<subagent>` message. |
| Spawn a subagent on role `<role>`, one step higher or lower | See the stepped spawn in the Models section. |
| Spawn the `<name>` agent | `subagent` with `agent: "svv-stack-<name>"`. That agent already holds the body of `<svv-stack>/agents/<name>.md` and its role's model. |
| Spawn the `<name>` agent on role `<role>` | `subagent` with `agent: "svv-stack-<role>"`. Put the body of `<svv-stack>/agents/<name>.md` at the top of the prompt. |
| Run the `<name>` skill | `skill` with ID `svv-stack-<name>`. If the tool refuses it, read `<svv-stack>/skills/<name>/SKILL.md` and follow it. |
| Ask the user | `question`. |
| Keep a todo list | Keep the list in your reply and update it at each step. |

## Models

The `subagent` tool takes no model field. A subagent's model comes from its
agent definition. The installer's `sync-agents` command writes one agent per
role and one per svv-stack agent to the `agents/` folder of opencode's config
folder, `$XDG_CONFIG_HOME/opencode/` or else `~/.config/opencode/`, from the
models file:

- `svv-stack-<role>.md` for each role in [`models.md`](../models.md).
- `svv-stack-<name>.md` for each agent in `<svv-stack>/agents/`, on the model
  of its `role`.

Each file sets `model` to `<provider>/<model-id>#<variant>`, with the role's
effort as the variant. `sync-agents` takes the provider from the models
opencode lists when asked from the home folder, and prefers the provider of
the `model` in the global config: `config.json`, `opencode.json`, and
`opencode.jsonc`, where a later file wins. A provider that only a project's
config defines isn't seen, because the agents are per user. If the model has
no variant for that effort, it uses the nearest lower one. If no provider
serves the model, or the role is `inherit`, the file sets no model, and the
agent runs on the session model. The file's comments say which of these
applied.

The files of `read-only` roles and of agents with `read-only: true` also deny
the `edit` permission, so those agents can't write or patch files. Their shell
access stays as the user's config sets it.

The `install` and `setup` steps run `sync-agents`. opencode reloads agents as
soon as their files change, so the current session sees the result. If
`subagent` reports that an `svv-stack-` agent doesn't exist, tell the user once
to run `npx @viktorsomogyi/svv-stack sync-agents`. Until it has run, spawn the
built-in `general` subagent, put the agent's body at the top of the prompt if
the verb names one, and say that the role ran on the session model.

An agent fixes its effort, so a spawn one step higher or lower can't use it.
For the `<name>` agent one step higher, on its own role, check for
`svv-stack-<name>-up.md` in the agents folder. `sync-agents` writes that
copy, at the higher effort, for each agent a skill steps, but only when the
model has a higher variant:

- If the copy exists, spawn `svv-stack-<name>-up`.
- If it doesn't, the model has no higher effort. Spawn `svv-stack-<name>`, and
  say that the step had no higher effort to use. Don't run it headless.

For any other stepped spawn, such as a plain role or a step lower, run the
model headless with
`opencode run -m <provider>/<model-id>#<stepped effort> < <brief-file>`, in the
background, taking `<provider>` from the role's agent file. Write the brief to
a temporary file outside the repository, such as one from `mktemp`, and pass it
on standard input, never as a quoted argument. Put the agent's
body at the top of the brief if the verb names one. A headless run
doesn't share this session's permissions, so keep it to read-only work unless
the user approved edits. If you can't, spawn the role's agent and say that the
step didn't apply.

The default nesting depth is one, so a subagent can't spawn another. svv-stack's
skills spawn from the top-level session: `code-review`, for example, spawns its
`code-reviewer` and `review-verifier` agents in turn, so neither spawns the
other. If a
skill that runs as a subagent still needs to spawn one, follow the inline
fallback in [`conventions.md`](../conventions.md) and say that the step ran
inline. Setting `experimental.subagent_depth` in `opencode.json` raises the
limit.

To report which model an agent ran on, read the `model` field of its file in
the agents folder: the part after `#` is the effort. Don't report the models
file's value without checking: the agent file can differ from it, such as when
no provider serves the model.

## setup

List the model IDs from the providers in the user's opencode config, and treat
them as `listed`. Run `opencode models` if it exists. If neither gives a list,
ask the user to paste IDs and mark them `unverified`.

The new models file takes effect once `sync-agents` regenerates the agents.
opencode reloads them right away, so probe a role through its agent, or
headless with
`opencode run -m <provider>/<model-id>#<effort> "Reply with the word ok."`.

## Paths

| Neutral | opencode |
| --- | --- |
| Always-applied instructions | `AGENTS.md`. |
| Config folder | `$XDG_CONFIG_HOME/opencode/` if set, otherwise `~/.config/opencode/`. |
| Skills | `skills/` in the config folder, and `.opencode/skills/`. |
| Agents | `agents/` in the config folder, and `.opencode/agents/`. svv-stack generates its agents in the first. |
