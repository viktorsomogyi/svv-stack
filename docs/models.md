# Models and roles

svv-stack picks a model per role, not per skill. A role names a kind of work.
The models file maps each role to a model ID, so every harness that can run
that model resolves the same role to the same model.

## Models file

The `svv-stack:setup` skill writes `~/.config/svv-stack/models.toml`. Read it
when a skill tells you to spawn a subagent on a role. If the file or the role's
line is missing, use the role's default from the following table. If the
harness refuses the read, also use the defaults, and tell the user once that
`svv-stack:setup` can let the harness read the folder.

```toml
# svv-stack model routing. Written by svv-stack:setup. Rerun it to change.
# defaults: 4
# budget: large

unverified = ["review"]

[roles]
implement = "claude-opus-5-5 medium"
review = "claude-opus-5-5 high"
verify = "claude-opus-5-5 high"
explore = "claude-sonnet-5-5 medium"
investigate = "claude-fable-5-2 high"
cleanup = "claude-opus-5-5 medium"
inventory = "claude-haiku-5-5 high"
```

Each role value is one of these:

- `<model-id> <effort>`: A model ID and a reasoning effort from the ladder
  `low`, `medium`, `high`, `xhigh`.
- `inherit`: The subagent runs on the session model. Don't pass a model.

The `# defaults` line records which version of the defaults table the file
started from. The `# budget` line records the budget the user chose in setup.

The `unverified` list names the roles whose model ID no harness source or probe
confirmed during setup. Use such an ID anyway. If the spawn fails, tell the
user which role failed and that `svv-stack:setup` can fix it, then run the
role on the session model.

Codex and opencode take a subagent's model from its agent definition, not from
the spawn call. For them, svv-stack generates one agent per role and one per
svv-stack agent from this file. `svv-stack:setup` regenerates them. If you edit
the file by hand, run `npx @viktorsomogyi/svv-stack sync-agents`. opencode
reloads the agents as soon as they change. Codex needs a new session.

## Roles

| Role | Work | Access | Default |
| --- | --- | --- | --- |
| `implement` | Writes code and tests from a brief: reproducing tests, fixes, and review-round fixes. | edits | `claude-opus-5-5 medium` |
| `review` | Reviews a diff and reports findings. Use a strong model. | read-only | `claude-opus-5-5 high` |
| `verify` | Checks another agent's findings or claims against the code and tries to refute them. Use a strong model. | edits | `claude-opus-5-5 high` |
| `explore` | Breadth-first, read-only discovery that returns candidates with evidence, such as routine bug hunts and codebase sweeps. | read-only | `claude-sonnet-5-5 medium` |
| `investigate` | Deep, read-only discovery in complex or high-risk code. Use the most capable model. | read-only | `claude-fable-5-2 high` |
| `cleanup` | Mechanical edits to a diff or a set of files, such as stripping comments. | edits | `claude-opus-5-5 medium` |
| `inventory` | Read-only bookkeeping, such as building file inventories and merging duplicate findings. Use a cheap model. | read-only | `claude-haiku-5-5 high` |

`review` and `verify` are separate roles so that the work can run on different
models. The same model that wrote a finding tends to confirm it. Where you can
route roles to more than one provider, put `review` and `verify` on different
ones. If you use only one provider, both default to the same model.

`Access` says whether the role's work may modify files. Where a harness can
enforce it, `sync-agents` denies the edit tools to a `read-only` role's agent.

To add a role, add a row here and bump the `# defaults` version in this file.
Reference the role from the skill that needs it. Keep the row's shape:
`sync-agents` reads each role's name, work, access, and default from this
table.

## Budgets

The budget moves every role's default effort along the ladder. `large` keeps
it, `medium` lowers it one step, and `small` lowers it two steps. An effort at
`low` stays at `low`. `inherit` values don't change.

## Effort steps

A skill can spawn a role one step higher or one step lower than its effort.
Start from the role's effort after the budget, then move it one step along the
ladder. The step stops at `low` and `xhigh`. The model doesn't change, and
`inherit` values don't change.

Wherever an adapter uses the role's effort, use the stepped effort instead.
