# Workflow settings

Some skills make choices that depend on the user or the project, such as the
git remote, the branch prefix, and where worktrees live. Read
`~/.config/svv-stack/workflow.toml` when a skill tells you to. Every key is
optional. If the file or a key is missing, or the harness refuses the read, use
the default in the following table. Options that change from one run to the
next aren't settings; the user gives them in the request (see "Options you
give in the request").

```toml
# svv-stack workflow settings. Edit by hand. Every key is optional.
remote = "upstream"
branch_prefix = "svv/"
worktree_root = ".worktrees"
fix_floor = "medium"
```

| Key | Meaning | Default |
| --- | --- | --- |
| `remote` | The remote that holds the project's default branch and receives pushes. | `upstream` if the repo has it, otherwise `origin`. |
| `branch_prefix` | Text that starts every branch a skill creates, except the ones that name their own prefix. | The user's GitHub name followed by a slash. See the following section. |
| `worktree_root` | The folder that holds new worktrees, relative to the project root: the folder of the main checkout, which holds `.git`. For example, `.worktrees`. The `setup` skill asks for it. | None. A skill that needs it asks the user, and offers to save the answer. |
| `fix_floor` | The lowest severity `hunt-and-verify` fixes when asked to fix what it confirms: `critical`, `high`, `medium`, or `low`. Bugs below it go to a backlog, and their candidates get cheaper verification. `none` turns the floor off: every confirmed bug is fixed, and every candidate gets full verification. A caller can set another floor for one run. | `medium` |

## Worktree folder

`worktree_root` lives inside the project, so the main checkout would list the
worktrees as untracked files. Before creating the first worktree there, check
`git check-ignore -q <worktree_root>`. If git doesn't ignore the folder, add
`/<worktree_root>/` to `.git/info/exclude`, which ignores it locally without
changing a tracked file.

## Options you give in the request

These change from one run to the next, so skills take them from the user's
request or from the calling skill, never from a settings file. Pass them on to
every skill you run for the request.

- **Commit options**, such as unsigned commits: add the matching `git commit`
  arguments, here `--no-gpg-sign`, to every commit and amend.
- **The upstream project**, for a repo that forks another one, such as "the
  upstream is the `apache` remote". Skills that look for an existing upstream
  fix use it. The project's instructions may name it instead.

## Branch prefixes

The `deliver-bugfix` skill always uses `bug/`, whatever `branch_prefix` says.
Every other skill that creates a branch uses `branch_prefix`.

If `branch_prefix` isn't set, use the user's GitHub name followed by a slash,
such as `octocat/`. Read the name from the `Logged in to github.com account
<name>` line in the output of `gh auth status`. If `gh` isn't installed, isn't
signed in, or prints no such line, ask the user for the value once, and offer
to save it as `branch_prefix` in `workflow.toml`.

## Project conventions

Skills don't hardcode a project's build, test, lint, or commit rules. Take them
from the project's own instructions, in this order: `AGENTS.md`, `CLAUDE.md`,
`CONTRIBUTING.md`, then `README.md`. That includes the toolchain version to
use, the formatter or prose linter to run, the commit and PR title format, and
which paths the team owns. If those files don't say, ask the user once and
reuse the answer for the rest of the run.

## Issue trackers

Skills that take an issue key or link read it with whatever the session
offers, in this order: a connector for the tracker, the tracker's CLI (such as
`gh issue view`), or the text the user pastes. If none works, ask the user to
paste the title, description, and comments.
