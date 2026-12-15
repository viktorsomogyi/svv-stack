# svv-stack in Claude Code

Map each neutral verb from [`conventions.md`](../conventions.md) with these
tables. If a field has no row, drop it and say so. Never pass a field or value
the tool schema rejects.

## Verbs

| Verb | Claude Code |
| --- | --- |
| Spawn a subagent on role `<role>` | `Agent` with `subagent_type: "general-purpose"`, plus `model` and `effort` from the Models section. |
| Spawn the `<name>` agent | `Agent` with `subagent_type: "svv-stack:<name>"`, plus `model` and `effort` for the agent's role, or for `<role>` when the skill names one. |
| Run the `<name>` skill | `Skill` with `skill: "svv-stack:<name>"`. If the `Skill` tool refuses it, read `<svv-stack>/skills/<name>/SKILL.md` and follow it. |
| Ask the user | `AskUserQuestion`. In `-p` mode it's absent, so ask in plain text. |
| Keep a todo list | The session's task or todo tools, if offered. Otherwise keep the list in your reply. |

## Waiting for background work

- Wait for a subagent or a background command through its completion notice.
  Don't poll for it.
- If you must poll, check the command's output file or exit status. Never match
  a process with `pgrep -f` or `ps | grep`: the polling command's own command
  line contains the pattern, so the match never ends.
- Give any wait loop a time limit, and report a timeout as a result instead of
  waiting longer.

## Models

The `Agent` tool's `model` field takes only the aliases `opus`, `sonnet`,
`haiku`, and `fable`. When a custom endpoint is set, each alias resolves to the model ID in
its `ANTHROPIC_DEFAULT_<ALIAS>_MODEL` environment variable. Resolve a role's
`<model-id> <effort>` value in this order:

1. If an `ANTHROPIC_DEFAULT_<ALIAS>_MODEL` value matches the model ID, pass
   that alias as `model` and the effort as `effort`. Ignore a bracketed suffix
   such as `[1m]` when you compare. Run `printenv | grep ANTHROPIC_DEFAULT_` to
   read the values.
2. If the ID starts with the alias name, such as `claude-opus-5-5` for `opus`,
   and no variable is set for that alias, pass the alias.
3. Otherwise, the model needs a headless run. For an OpenAI-family model, run
   `codex exec -m <model-id> -c model_reasoning_effort=<effort> "<brief>"`. For
   a Claude model, run `claude -p --model <model-id> "<brief>"`. Run it in the
   background, and give the brief the same paths and report shape you'd give
   an `Agent` call. A headless run has no `svv-stack:<name>` agent to load, so
   if the verb names an agent, put the body of `<svv-stack>/agents/<name>.md`
   at the top of the brief. A headless run doesn't share this session's permissions,
   so keep it to read-only work unless the user approved edits.
4. If neither CLI is available, omit `model` and say that the role ran on the
   session model.

For an `inherit` value, omit `model` and `effort`.

A subagent can't spawn another subagent. svv-stack's skills spawn from the
top-level session: `code-review`, for example, spawns its `code-reviewer` and
`review-verifier` agents in turn, so neither spawns the other. If a skill that runs as a
subagent still needs to spawn one, follow the inline fallback in
[`conventions.md`](../conventions.md) and say that the step ran inline.

## setup

The `Agent` tool lists only the aliases `opus`, `sonnet`, `haiku`, and `fable`,
not full model IDs. Treat those aliases, and the values of the
`ANTHROPIC_DEFAULT_<ALIAS>_MODEL` variables, as `listed`. Claude Code has no
local command that lists other models, so ask the user to paste any other ID
and mark it `unverified`. Offer the probe in the setup skill to check it.

Claude Code can prompt for or refuse reads outside the working directories.
That includes svv-stack's own docs in the plugin cache and the files in
`~/.config/svv-stack/`. Read `permissions.additionalDirectories` in
`~/.claude/settings.json`, or in `$CLAUDE_CONFIG_DIR/settings.json` if that
variable is set. If the list lacks the absolute path of either folder, offer to
add it:

- The plugin cache: `~/.claude/plugins/cache/svv-stack`, which covers every
  installed version.
- The config folder: `~/.config/svv-stack`.

Write absolute paths, not `~`. Change the settings file only if the user
agrees, and keep its other keys as they are. The installer's
`npx @viktorsomogyi/svv-stack allow-reads` command makes the same change.

## Paths

| Neutral | Claude Code |
| --- | --- |
| Always-applied instructions | `CLAUDE.md`, which can import `AGENTS.md` with `@AGENTS.md`. |
| Session transcripts | `~/.claude/projects/<slug>/<session>.jsonl`, where the slug is the workspace path with each `/` and `.` changed to `-`. |
