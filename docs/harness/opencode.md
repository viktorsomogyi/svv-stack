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
| Spawn a subagent on role `<role>` | `subagent` with the agent ID from the Models section, a short `description`, and a complete `prompt`. The call returns at once, and the result arrives later as a `<subagent>` message. |
| Spawn the `<name>` agent | Same as a role subagent, on `<role>` when the skill names one and on the agent's role otherwise. Put the body of `<svv-stack>/agents/<name>.md` at the top of the prompt. |
| Run the `<name>` skill | `skill` with ID `svv-stack-<name>`. If the tool refuses it, read `<svv-stack>/skills/<name>/SKILL.md` and follow it. |
| Ask the user | `question`. |
| Keep a todo list | Keep the list in your reply and update it at each step. |

## Models

The `subagent` tool takes no model field. A subagent's model comes from its
agent definition. Resolve a role in this order:

1. If an agent named `svv-stack-<role>` exists, such as
   `~/.config/opencode/agents/svv-stack-review.md`, spawn it. Its `model` field
   already holds the role's model.
2. Otherwise run the model headless with
   `opencode run -m <provider>/<model-id>#<effort> "<brief>"`, in the
   background. Take the provider from the user's opencode config. A headless run
   doesn't share this session's permissions, so keep it to read-only work
   unless the user approved edits.
3. Otherwise spawn the built-in `general` subagent and say that the role ran on
   its model.

For an `inherit` value, use the built-in `general` subagent.

An `svv-stack-<role>` agent fixes its effort, so it can't run one step higher or
lower. For a stepped spawn, use step 2 with the stepped effort. If you can't,
spawn the role's agent and say that the step didn't apply.

The default nesting depth is one, so a subagent can't spawn another. When a
skill that runs as a subagent needs to spawn one, such as `code-review` inside
`review-loop`, follow the inline fallback in
[`conventions.md`](../conventions.md) and say that the step ran inline.

## setup

List the model IDs from the providers in the user's opencode config, and treat
them as `listed`. Run `opencode models` if it exists. If neither gives a list,
ask the user to paste IDs and mark them `unverified`.

## Paths

| Neutral | opencode |
| --- | --- |
| Always-applied instructions | `AGENTS.md`. |
| Skills | `~/.config/opencode/skills/` and `.opencode/skills/`. |
| Agents | `~/.config/opencode/agents/` and `.opencode/agents/`. |
