# Models and roles

svv-stack picks a model per role, not per skill. A role names a kind of work.
The models file maps each role to a model ID, so every harness that can run
that model resolves the same role to the same model.

## Models file

The `svv-stack:setup` skill writes `~/.config/svv-stack/models.toml`. Read it
when a skill tells you to spawn a subagent on a role. If the file or the role's
line is missing, use the role's default from the following table.

```toml
# svv-stack model routing. Written by svv-stack:setup. Rerun it to change.
# defaults: 2
# budget: large

unverified = ["review"]

[roles]
implement = "claude-opus-5-5 medium"
review = "claude-opus-5-5 high"
cleanup = "claude-opus-5-5 medium"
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

## Roles

| Role | Work | Default |
| --- | --- | --- |
| `implement` | Writes code and tests from a brief: reproducing tests, fixes, and review-round fixes. | `claude-opus-5-5 medium` |
| `review` | Reviews a diff or checks another agent's findings against the code. Use the strongest model. | `claude-opus-5-5 high` |
| `cleanup` | Mechanical passes over a diff, such as stripping comments. | `claude-opus-5-5 medium` |

To add a role, add a row here, bump the `# defaults` version in this file and
in the setup skill, and reference the role from the skill that needs it.

## Budgets

The budget moves every role's default effort along the ladder. `large` keeps
it, `medium` lowers it one step, and `small` lowers it two steps. An effort at
`low` stays at `low`. `inherit` values don't change.
