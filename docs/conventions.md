# svv-stack conventions

svv-stack skills never name a harness tool, a harness path, or a model. They
use the neutral verbs in this file. Each harness adapter in
[`docs/harness/`](harness/) maps those verbs to what the harness offers.

`<svv-stack>` means the folder that holds `skills/`, `agents/`, and `docs/`.
From a skill, it's two folders above that skill's `SKILL.md`. The npm
installer rewrites `<svv-stack>` in the skills it copies to the absolute path
of its own copy, so use that path when you see one.

## Find your adapter

Before you act on a verb in the following table, read the adapter for your
harness once per session:

- Claude Code: [`docs/harness/claude-code.md`](harness/claude-code.md)
- Cursor: [`docs/harness/cursor.md`](harness/cursor.md)
- Codex: [`docs/harness/codex.md`](harness/codex.md)
- opencode: [`docs/harness/opencode.md`](harness/opencode.md)
- Any other harness: [`docs/harness/generic.md`](harness/generic.md)

Before the first spawn, also read the models file,
`~/.config/svv-stack/models.toml`, as [`models.md`](models.md) describes. It
names the model and effort of every role, and the adapter says how to pass
them. A spawn without them runs on the session model, which isn't what the
user chose. Say which model each spawn ran on.

## Neutral verbs

| Verb in a skill | Meaning |
| --- | --- |
| Spawn a subagent on role `<role>` | Start a fresh agent with no context from this conversation, on the model that the `<role>` line in the models file names. See [`models.md`](models.md). Give it a complete brief: the goal, file paths, the base commit or diff range, and what to report back. |
| Spawn a subagent on role `<role>`, one step higher or one step lower | Spawn a subagent on role `<role>`, with the role's effort moved one step. See the effort steps in [`models.md`](models.md). |
| Spawn the `<name>` agent | Spawn a subagent whose instructions are `<svv-stack>/agents/<name>.md`. Its role is in that file's `role` frontmatter field. |
| Spawn the `<name>` agent on role `<role>`, optionally one step higher or lower | Spawn the `<name>` agent, but on `<role>` and its effort instead of the role in the agent's frontmatter. |
| Run the `<name>` skill | Follow `<svv-stack>/skills/<name>/SKILL.md`. Users invoke it as `svv-stack:<name>` where the harness namespaces plugin skills. |
| Ask the user | Ask one clear question and wait. Offer choices when the answer is one of a few options. |
| Keep a todo list | Track the steps in the harness's todo tool, or in your reply when there is none. |

A spawn verb in a skill is an explicit instruction to delegate that step,
and the models file is the user's explicit choice of model for each role.
Some harnesses tell the session to spawn only when the user asks, or to leave
a subagent on the session's model unless the user names one. svv-stack's
verbs and models file meet both conditions, so spawn and pass the model as
the adapter says. Don't do a spawned step yourself to save a spawn.

## Fallbacks

If the harness can't spawn subagents, do the subagent's work yourself as a
separate pass. Start the pass by rereading the brief, not your earlier
reasoning, and say in your report that the step ran inline.

If the harness can't run the role's model, follow the adapter's model
fallback. If the adapter has none, run on the session model and say so.
