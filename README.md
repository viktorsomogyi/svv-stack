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
| `svv-stack:setup` | Pick a model per role from what your harness can spawn, set the worktree folder, and write the settings files. |
| `svv-stack:code-review` | Review a branch or PR with a `code-reviewer` agent, and have an independent `review-verifier` agent validate every finding. |
| `svv-stack:review-loop` | Run review and fix rounds until a review comes back clean. |
| `svv-stack:fix-bug` | Fix a bug that's already been found, such as a `hunt-and-verify` finding: reproduce, fix, review, and commit. No ticket or PR needed. |
| `svv-stack:deliver-bugfix` | Take a bug from an issue tracker to a draft PR: read the ticket, check a forked project's upstream for an existing fix, run `fix-bug`, and open the PR. |
| `svv-stack:domain-modeling` | Sharpen domain language and relationships while designing, test concrete scenarios, and maintain the glossary and ADRs. |
| `svv-stack:software-design` | Guard module responsibilities, interfaces, and dependencies before and during larger changes, and assess holistic design during review. |

### Design guardrails

`software-design` centers on deep modules, leverage for callers, locality of
change, and a deletion test for abstractions. It uses KISS, YAGNI, DRY, separation
of concerns, cohesion and coupling, composition, Law of Demeter, and SOLID to
check the affected module graph, with optional dependency and testing guidance.
It calls for a short design brief before larger structural changes and checks
for drift during implementation. `fix-bug` invokes its design mode for
structural fixes, including when `deliver-bugfix` runs it; `code-review` invokes
its read-only review mode, including for reviews run by `review-loop`.

Invoke `svv-stack:software-design` to request it explicitly. Its description
also asks agents to use it proactively when work changes module responsibilities
or shared contracts. This is an in-session guardrail, not a background watcher;
automatic invocation depends on the harness and agent.

## Agents

| Agent | Role | Does |
| --- | --- | --- |
| `implementer` | `implement` | Makes one code change from a brief inside the chosen approach, runs the tests, and reports what changed. `fix-bug` and `review-loop` hand it every code change; it never commits. |
| `code-reviewer` | `review` | Reviews one diff for correctness, consistency, design, security, and tests, and returns findings with evidence. `code-review` runs it, so `review-loop` gets a fresh one each round. |
| `review-verifier` | `verify` | Checks each review finding against the code and drops the ones that don't hold up. `code-review` runs it after the reviewer. |
| `bug-hunter` | `explore` | Hunts one slice of a codebase for reachable bugs and returns candidates with evidence. `hunt-and-verify` runs it on `investigate` for high-risk slices. |
| `bug-skeptic` | `verify` | Tries to refute one bug claim, quotes the first real caller, and derives severity from preconditions. Works on its own on a single bug report. |
| `comment-sicko` | `cleanup` | Strips needless comments from a diff and flags code that needs a comment to make sense. |

## Install

### Requirements

- Node.js 18 or later, for the installer.
- The CLI of each harness you install into, on your `PATH`: `claude`, `codex`,
  or `opencode`.

### Quick install

1. Run the installer. It installs into every harness it finds on this machine:

   ```bash
   npx @viktorsomogyi/svv-stack install
   ```

   To choose the harnesses, or to install into the current project only, name
   them:

   ```bash
   npx @viktorsomogyi/svv-stack install --harness codex,opencode --scope project
   ```

   To install from a clone instead of npm, run the same command with
   `node bin/install.mjs` in the clone:

   ```bash
   git clone https://github.com/viktorsomogyi/svv-stack.git
   node svv-stack/bin/install.mjs install
   ```

2. If you install into Claude Code, answer `y` when the installer asks to let
   Claude Code read svv-stack's files. Otherwise Claude Code prompts each time
   a skill reads its docs. See [Claude Code read access](#claude-code-read-access).
3. Start a new session in your harness, and run the setup skill once to pick a
   model per role: `svv-stack:setup` in Claude Code, or the `svv-stack-setup`
   skill in Codex and opencode.
4. Check the result:

   ```bash
   npx @viktorsomogyi/svv-stack status
   ```

### What the installer does

- Copies the package to `~/.svv-stack`. Set `SVV_STACK_HOME` to change that.
- Claude Code: Registers `~/.svv-stack` as a marketplace and installs the
  plugin, so skills appear as `svv-stack:<name>`.
- Codex and opencode: Copies each skill to `~/.agents/skills` or
  `~/.config/opencode/skills` as `svv-stack-<name>`. For `--scope project`, it
  uses `.agents/skills` or `.opencode/skills` in the current directory. The
  copies point at `~/.svv-stack` for the docs they read.
- Codex and opencode: Generates one agent per role and one per svv-stack agent,
  as `svv-stack-<name>`, in `~/.codex/agents` or `~/.config/opencode/agents`.
  These harnesses take a subagent's model from its agent definition, so each
  agent carries its role's model from `~/.config/svv-stack/models.toml`, or the
  defaults until you run setup. The agents always go in your user config,
  whatever the scope. Claude Code and Cursor take the model on each spawn and
  need no generated agents.

  Codex seals the brief it hands a spawned agent, and other providers' models,
  such as a Claude model behind a gateway, can't read it. So each Codex agent
  first reads a plain-text copy that the coordinator writes to
  `${TMPDIR:-/tmp}/svv-stack-briefs/<task name>.md`.
- Records each skills folder it fills in `~/.config/svv-stack/installs.json`.
  `uninstall` keeps the agents while any recorded install still has
  svv-stack's skills, and `sync-agents` removes them once none does.
- Skips a folder or agent file it didn't create. It never overwrites one.

### Claude Code read access

Claude Code prompts before a skill reads a file outside your working
directories, and that includes svv-stack's own docs. After it installs for
Claude Code, the installer offers to add three folders to
`permissions.additionalDirectories` in `~/.claude/settings.json`:

- `~/.svv-stack`, or `$SVV_STACK_HOME`: the installer's copy, which Claude Code
  reads the plugin from.
- `~/.claude/plugins/cache/svv-stack`, where a marketplace install keeps every
  version.
- `~/.config/svv-stack`, which holds the models and workflow files.

Pass `--allow-reads` to skip the question, or make the change later:

```bash
npx @viktorsomogyi/svv-stack allow-reads
```

To make the change by hand, add both folders as absolute paths:

```json
{
  "permissions": {
    "additionalDirectories": [
      "/Users/<you>/.claude/plugins/cache/svv-stack",
      "/Users/<you>/.config/svv-stack"
    ]
  }
}
```

`uninstall` removes both entries.

### Install without the installer

- Claude Code: Add the marketplace and install the plugin, then allow the
  reads as the previous section describes. `svv-stack:setup` also offers to.

  ```bash
  claude plugin marketplace add viktorsomogyi/svv-stack
  claude plugin install svv-stack@svv-stack
  ```

- Cursor: Link a clone into Cursor's local plugins folder, then restart
  Cursor:

  ```bash
  ln -s <repo> ~/.cursor/plugins/local/svv-stack
  ```

- Other harnesses: Many harnesses that read Agent Skills look in
  `~/.agents/skills`. Install there with `--harness codex`. Otherwise copy each
  `skills/<name>` folder into the harness's skills folder, and replace
  `<svv-stack>` in each `SKILL.md` with the absolute path of your clone. The
  skills follow [`docs/harness/generic.md`](docs/harness/generic.md).

### Update and uninstall

- Update: Rerun `install`.
- Regenerate the Codex and opencode agents after you edit `models.toml` by
  hand: Run `sync-agents`. The setup skill runs it for you.
- Preview: Add `--dry-run` to any command.
- Remove: Run `uninstall`. `uninstall --purge` also deletes `~/.svv-stack`.

### Work on svv-stack

Load svv-stack without installing it. In Claude Code, run
`claude --plugin-dir <repo>`. In Codex or opencode, link a skill folder into
the skills folder yourself, and run `node bin/install.mjs sync-agents --harness
codex,opencode` to generate the agents.

## Layout

```text
bin/install.mjs              The npx installer
bin/native-agents.mjs        Generates the Codex and opencode agents from the models file
package.json                npm package manifest
plugin.json                 Harness-neutral manifest (agent-plugins.org schema)
.claude-plugin/             Claude Code manifest and single-plugin marketplace
.cursor-plugin/             Cursor manifest
skills/<name>/SKILL.md      Skills
agents/<name>.md            Agent definitions, with a role field instead of a model
docs/conventions.md         Neutral verbs that skills use
docs/models.md              Roles, defaults, and the models file format
docs/harness/<harness>.md   Per-harness adapters
tests/unit/                 Offline tests for the installer, generator, and contracts
tests/harness/              Scenarios that run the skills in each harness
```

See [`tests/README.md`](tests/README.md) for how to run them.

## Credits

The structure follows [pstack](https://github.com/cursor/plugins/tree/main/pstack).
The `comment-sicko` agent is adapted from pstack under the MIT License. See
[`licenses/pstack-MIT.txt`](licenses/pstack-MIT.txt).

The software-design vocabulary and dependency categories draw on Matt Pocock's
[`codebase-design`](https://github.com/mattpocock/skills/tree/main/skills/engineering/codebase-design)
skill. The workflow treats those ideas as contextual heuristics, including when
a single implementation warrants isolation behind a module boundary and which
tests to retain.
