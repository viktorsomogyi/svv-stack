# svv-stack

svv-stack is a set of agent skills and agents for reviewing, fixing, and
delivering code. It runs in any harness that reads Agent Skills, and it routes
each kind of work to a model.

## How it works

- Skills in [`skills/`](skills/) and agents in [`agents/`](agents/) use the
  neutral verbs in [`docs/conventions.md`](docs/conventions.md), such as "spawn
  a subagent on role `review`." They never name a harness tool or a model.
- Each harness has an adapter in [`docs/harness/`](docs/harness/) that maps
  those verbs to its own tools.
- Roles map to model IDs in `~/.config/svv-stack/models.toml`. One file serves
  every harness that can run those models. For the roles and the file format,
  see [`docs/models.md`](docs/models.md).

## Skills

| Skill | Use it to |
| --- | --- |
| `svv-stack:setup` | Pick a model per role from what your harness can spawn and write the models file. |
| `svv-stack:code-review` | Review a branch or PR and have an independent reviewer validate every finding. |
| `svv-stack:review-loop` | Run review and fix rounds until a review comes back clean. |
| `svv-stack:deliver-bugfix` | Take a bug from an issue tracker to a draft PR: reproduce, fix, review, and open the PR. |

## Agents

| Agent | Role | Does |
| --- | --- | --- |
| `comment-sicko` | `cleanup` | Strips needless comments from a diff and flags code that needs a comment to make sense. |

## Install

Run the installer with `npx`. It installs into the harnesses it finds, or into
the ones you name:

```bash
npx @viktorsomogyi/svv-stack install
npx @viktorsomogyi/svv-stack install --harness codex,opencode --scope project
```

The installer:

- Copies the package to `~/.svv-stack`. Set `SVV_STACK_HOME` to change that.
- Claude Code: Registers `~/.svv-stack` as a marketplace and installs the
  plugin, so skills appear as `svv-stack:<name>`.
- Codex and opencode: Copies each skill to `~/.agents/skills` or
  `~/.config/opencode/skills` as `svv-stack-<name>`. For `--scope project`, it
  uses `.agents/skills` or `.opencode/skills` in the current directory. The
  copies point at `~/.svv-stack` for the docs they read.
- Skips a folder it didn't create. It never overwrites one.

Use `status` to see what's installed, `uninstall` to remove it, and
`--dry-run` to preview any command. `uninstall --purge` also deletes
`~/.svv-stack`. Rerun `install` to update.

Claude Code prompts before a skill reads a file outside your working
directories, and svv-stack's docs live in the plugin cache. After it installs
for Claude Code, the installer offers to add the plugin cache
(`~/.claude/plugins/cache/svv-stack`) and `~/.config/svv-stack` to
`permissions.additionalDirectories` in `~/.claude/settings.json`. Pass
`--allow-reads` to skip the question, or run `allow-reads` on its own later.
`uninstall` removes both entries.

For Cursor, link the repo with
`ln -s <repo> ~/.cursor/plugins/local/svv-stack`.

Then run `svv-stack:setup` once to write the models file. In Codex and
opencode, run the `svv-stack-setup` skill.

To work on svv-stack itself, load it without installing: in Claude Code, run
`claude --plugin-dir <repo>`. In Codex or opencode, link a skill folder into
the skills folder yourself.

## Layout

```text
bin/install.mjs              The npx installer
package.json                npm package manifest
plugin.json                 Harness-neutral manifest (agent-plugins.org schema)
.claude-plugin/             Claude Code manifest and single-plugin marketplace
.cursor-plugin/             Cursor manifest
skills/<name>/SKILL.md      Skills
agents/<name>.md            Agent definitions, with a role field instead of a model
docs/conventions.md         Neutral verbs that skills use
docs/models.md              Roles, defaults, and the models file format
docs/harness/<harness>.md   Per-harness adapters
```

## Credits

The structure follows [pstack](https://github.com/cursor/plugins/tree/main/pstack).
The `comment-sicko` agent is adapted from pstack under the MIT License. See
[`licenses/pstack-MIT.txt`](licenses/pstack-MIT.txt).
