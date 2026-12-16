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
`haiku`, and `fable`. Each alias resolves to the model ID in its
`ANTHROPIC_DEFAULT_<ALIAS>_MODEL` environment variable when one is set, with or
without a gateway, and otherwise to Claude Code's current model for that
family. Run `printenv | grep ANTHROPIC_DEFAULT_` to read the variables, and
check the `env` block of the settings file too. Resolve a role's
`<model-id> <effort>` value in this order:

1. If an `ANTHROPIC_DEFAULT_<ALIAS>_MODEL` value matches the model ID, pass
   that alias as `model` and the effort as `effort`. Ignore a bracketed suffix
   such as `[1m]` when you compare.
2. If no variable is set for the alias of the model's family, such as `opus`
   for `claude-opus-5-5`, and the model ID is that family's current model,
   pass the alias. The session's environment names the current model of each
   family. A different version of the family, such as `claude-opus-5` while
   `opus` means `claude-opus-5-5`, doesn't match: go to step 3, and say that
   the role runs headless to keep its exact version. Pass the effort as
   `effort` too. If you can't tell which model the alias means, pass it and
   say that the exact version is unconfirmed.
3. Otherwise, the model needs a headless run. Give the brief the same paths
   and report shape you'd give an `Agent` call. A headless run has no
   `svv-stack:<name>` agent to load, so if the verb names an agent, put the
   body of `<svv-stack>/agents/<name>.md` at the top of the brief. Write the
   brief to a temporary file outside the repository, such as one from
   `mktemp`, and pass it on standard input, never as a quoted argument. Run
   the command on its own, with literal paths, not chained with `&&` or `;`
   and not through shell variables, so that permission rules can match it.
   Run it in the background with the first of these that applies:
   - A Claude model, whose ID starts with `claude-`:
     `claude -p --model <model-id> < <brief-file>`, and read its output.
   - Any other model:
     `codex exec -m <model-id> -c model_reasoning_effort=<effort> -o <result-file> - < <brief-file>`,
     then read `<result-file>`. Codex sends any model ID to the provider in
     its config, so this works for every model that provider serves, not only
     OpenAI's.
   - If `codex` isn't installed, or its provider doesn't serve the model, and
     `opencode models` lists it as `<provider>/<model-id>`:
     `opencode run -m <provider>/<model-id>#<effort> < <brief-file>`, and read
     its output.

   A headless run can't ask the user to approve an action, and doesn't share
   this session's permissions, so keep it to read-only work unless the user
   approved edits for it. Both CLIs start read-only or prompting, so an
   approved edit run needs a flag: add `-s workspace-write` to `codex exec`,
   and `--permission-mode acceptEdits` to `claude -p`. Don't run the
   `implementer` agent headless without that approval: it has to edit files.
   Ask once per session. If the user declines, spawn it with `model` omitted,
   and say that it ran on the session model.
4. If no CLI can run the model, omit `model` and say that the role ran on the
   session model.

For an `inherit` value, omit `model` and `effort`.

Only steps 1 and 2 pick an alias. Never choose one because it seems close to
the role's model. The resolution holds for every spawn of the role, including
later review rounds and spawns from a skill that another skill runs.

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

### Map the roles' models to aliases

A role whose model no alias resolves to runs headless, with the limits in
step 3 of the Models section. Setting an alias's variable keeps such a role in
a normal subagent. Without a gateway, a variable can name any Claude model,
such as an older version a role pins. Behind a gateway, it can name any model
the gateway serves. Claude Code runs behind a gateway when
`ANTHROPIC_BASE_URL` is set, in the environment or in the `env` block of the
settings file.

After the user confirms the roles:

1. List the distinct models the roles use, which roles use each, and which
   ones step 1 or 2 of the Models section already resolves to an alias.
2. For the rest, propose an alias each, at most four aliases in all. Without a
   gateway, only Claude models can get one. Give the first alias to the model
   of `implement`, because its work needs edits that a headless run can't make
   without approval. Then cover the models of the roles that run most often,
   such as `review` and `verify`. Put a Claude model on its own family's
   alias where you can, such as `claude-opus-5` on `opus`. Keep an alias the
   settings file already maps unless the user agrees to change it. If two
   roles want different versions of one family, give the alias to one and
   say which runs headless.
3. Name each model left without an alias and the roles that stay headless.
   Prefer read-only roles, such as `explore` or `inventory`, for those. If
   `implement` is one of them, warn the user that fixes would run headless
   and can't edit files without approval, and suggest putting `implement` on
   a model an alias can reach.
4. Say that a mapping changes the alias everywhere in Claude Code, including
   `/model` and Claude Code's built-in subagents.
5. If the user accepts, write each mapping as `ANTHROPIC_DEFAULT_<ALIAS>_MODEL`
   in the `env` block of the settings file, and keep its other keys as they
   are. Say that it takes effect in a new session, and that the probe should
   run there.

Claude Code can prompt for or refuse reads outside the working directories.
That includes svv-stack's own docs and the files in `~/.config/svv-stack/`.
Read `permissions.additionalDirectories` in `~/.claude/settings.json`, or in
`$CLAUDE_CONFIG_DIR/settings.json` if that variable is set. If the list lacks
the absolute path of one of these folders, offer to add it:

- The folder Claude Code reads the plugin from, which `claude plugin list`
  shows. For the npm installer, that's `~/.svv-stack`, or `$SVV_STACK_HOME`.
- The plugin cache: `~/.claude/plugins/cache/svv-stack`, which covers every
  version a marketplace install keeps.
- The config folder: `~/.config/svv-stack`.

Read svv-stack's docs from the folder the plugin is read from, which is two
folders above the running skill's `SKILL.md`. A plugin cache can also hold
older versions, whose docs are out of date.

Write absolute paths, not `~`. Change the settings file only if the user
agrees, and keep its other keys as they are. The installer's
`npx @viktorsomogyi/svv-stack allow-reads` command makes the same change.

## Paths

| Neutral | Claude Code |
| --- | --- |
| Always-applied instructions | `CLAUDE.md`, which can import `AGENTS.md` with `@AGENTS.md`. |
| Session transcripts | `~/.claude/projects/<slug>/<session>.jsonl`, where the slug is the workspace path with each `/` and `.` changed to `-`. |
