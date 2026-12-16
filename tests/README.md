# Tests

svv-stack has two suites:

- `tests/unit/` checks the installer, the agent generator, and the repo's
  contracts. It runs offline in about 10 seconds, in temporary home folders,
  with a fake `opencode` on `PATH`. Run it before every commit.
- `tests/harness/` runs skills headless in Claude Code, Codex, opencode, and
  Cursor, and checks which agent, model, and effort each spawn used. It spends
  real model calls, so run it when you change a skill, an agent, an adapter,
  or the generator.

## Unit tests

```bash
npm test
```

The integration tests in `tests/unit/integration.test.mjs` also load the
generated agents in `opencode` and `codex` when those CLIs are on `PATH`, and
skip otherwise.

## Harness tests

1. Install the branch, so that every harness loads the copy you test:

   ```bash
   node bin/install.mjs install
   ```

   Cursor loads the plugin from `~/.svv-stack` with `--plugin-dir`, so it needs
   no link.

2. Make sure `~/.config/svv-stack/models.toml` exists. The checks derive each
   expected route from it, and from the generated agent files.

3. Run the scenarios:

   ```bash
   node tests/harness/run.mjs                       # every harness on PATH
   node tests/harness/run.mjs --harness codex,opencode --scenario role-explore
   node tests/harness/run.mjs --full                # adds fix-bug
   ```

The runner builds a fresh fixture repo for each harness and scenario: `main`
has a working `mean`, and the `feature` branch adds a `median` that sorts as
strings. Harnesses run in parallel, and each harness runs its scenarios in
turn. The runner writes each event stream, its result, and a `report.md` to the
folder it prints, and exits nonzero if any check fails.

| Scenario | What it checks |
| --- | --- |
| `role-explore` | A role spawn follows the adapter: a generated agent in Codex and opencode, an alias or a headless run in Claude Code, and a slug or a headless run in Cursor. |
| `stepped-implementer` | A spawn one effort step higher uses the `-up` agent where the generator wrote one, and otherwise the adapter's fallback. The implementer writes a file. |
| `code-review` | The skill spawns `code-reviewer`, then `review-verifier`, from the top-level session, reports the planted bug, and leaves the repo unchanged. |
| `fix-bug` | Runs with `--full`. The skill hands the fix to the `implementer`, and leaves passing tests that cover `median`. |

Every scenario also checks that each spawn of a named svv-stack agent, such as
a later review round's `code-reviewer`, ran on its role's route at the role's
effort or one step up.

To recheck an earlier run's streams after you change a check, without spending
model calls, pass its folder:

```bash
node tests/harness/run.mjs --rejudge <run-folder>
```

Each harness keeps its own permission checks. The runner passes no bypass
flag:

- Claude Code runs with `acceptEdits` and an allow list of read tools, `git`,
  `node --test`, and the headless CLIs.
- Codex runs in its `read-only` sandbox, or `workspace-write` for scenarios
  that edit files.
- opencode runs with its default permissions.
- Cursor trusts the fixture with `--trust`, and reads an allow list from the
  fixture's `.cursor/cli.json`.

The runner reads what each harness actually spawned from the harness's own
records:

| Harness | Source |
| --- | --- |
| Claude Code | `Agent` inputs and headless commands in the `stream-json` output. |
| Codex | The child sessions' rollouts in `~/.codex/sessions`, which record the agent role, model, and effort. |
| opencode | The child sessions in `~/.local/share/opencode/opencode.db`, read only from its session tables. |
| Cursor | `Task` arguments and shell commands in the `stream-json` output. |

Claude Code's current model per alias is hardcoded in
`tests/harness/scenarios.mjs`. When an alias moves to a newer model, set
`SVV_TEST_CLAUDE_CURRENT` to a JSON object that maps each of `opus`, `sonnet`,
`haiku`, and `fable` to its model ID, or update the default.
