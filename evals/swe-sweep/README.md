# Evaluate svv-stack with SWE-sweep

[SWE-sweep](https://github.com/facebookresearch/swe-sweep) drops an agent into a
repository at a buggy commit with no hints and scores how many of the planted
bugs it fixes. The score is the hidden tests that pass, and it drops to zero if
any visible test regresses. This folder runs a SWE-sweep task in
[Harbor](https://github.com/harbor-framework/harbor) with Claude Code, with the
svv-stack plugin loaded and the `hunt-and-verify` and `fix-bug` skills
driving the work.

The default task is `swe-sweep__pulsar`: Apache Pulsar at `v2.10.1`, 19
accepted bugs, a 12-hour agent budget, and a Maven test suite.

## Files

| File | Purpose |
| --- | --- |
| `run.sh` | Clones and syncs SWE-sweep, stages the plugin, and starts `harbor run`. |
| `svv_agent.py` | Two Harbor agents that extend Harbor's `claude-code` agent. `ClaudeCodeEval` installs Claude Code without npm and can authenticate to a gateway. `SvvStackClaudeCode` also uploads the plugin to `/opt/svv-stack`, starts `claude` with `--plugin-dir`, and installs your `models.toml`. |
| `prompt.md.j2` | Wraps the task's instruction. It tells the agent to run `hunt-and-verify`, then `fix-bug` on each confirmed bug, with the rules the benchmark needs. |

## Prerequisites

- Docker, through Colima on macOS. The task asks for 16 vCPU, 64 GiB of memory,
  and 100 GiB of disk per sandbox. `run.sh` caps the CPU and memory requests at
  what the Docker VM has. The Pulsar image is large, so give the VM room:

  ```bash
  colima stop
  colima start --cpu 12 --memory 48 --disk 200
  ```

  Colima can grow a disk but can't shrink it.
- [`uv`](https://docs.astral.sh/uv/). `run.sh` runs `uv sync` in the SWE-sweep
  checkout. That pins the Harbor revision SWE-sweep needs.
- Model access, one of:
  - The Aiven AI Gateway. Run `avn-aig setup claude` once. It saves the key to
    `~/.config/aiven/ai-gateway-key`, and `run.sh` uses it when neither of the
    following variables is set. See [Use the Aiven AI Gateway](#use-the-aiven-ai-gateway).
  - `ANTHROPIC_API_KEY`, exported in your shell.
  - `CLAUDE_CODE_OAUTH_TOKEN` from `claude setup-token`, plus
    `CLAUDE_FORCE_OAUTH=1`.

## Run it

Run every command from the svv-stack repository root.

1. Check the environment with the oracle. It applies each gold fix in turn and
   needs no credentials. The first run builds the Pulsar image, which takes an
   hour or more:

   ```bash
   evals/swe-sweep/run.sh oracle
   ```

   Expect a reward of `1.0`. A `grader_failed` of `1` means the environment
   drifted, not that a fix failed.

2. Run Claude Code with svv-stack:

   ```bash
   evals/swe-sweep/run.sh svv
   ```

3. Optional: run plain Claude Code on the same model as a baseline:

   ```bash
   evals/swe-sweep/run.sh vanilla
   ```

4. Optional: grade a patch again, such as the `artifacts/logs/artifacts/model.patch`
   of an earlier trial:

   ```bash
   evals/swe-sweep/run.sh grade path/to/model.patch
   ```

Extra arguments go straight to `harbor run`, such as `--dry-run` or
`--ak max_budget_usd=200`.

On an arm64 Docker VM, such as Colima on Apple silicon, `run.sh` grades from a
copy of the task in `evals/swe-sweep/tasks/`. Your SWE-sweep checkout stays
unchanged. The copy differs in two ways:

- The task's verifier image pins an x86_64 build of the grader's Python, which
  fails in arm64 images with
  `qemu-x86_64: Could not open '/lib64/ld-linux-x86-64.so.2'`. The copy pins the
  aarch64 build of the same release.
- `env/<task>.toml` adapts grading to the VM, and `adapt_task.py` applies it.
  It can make the visible suite skip Surefire patterns, or move tests from the
  regression gate to `ignored`. For Pulsar, the offline
  `ConnectionTimeoutTest.testLowTimeout` fails, and Pulsar's fail-fast listener
  then fails or skips every later test in its fork. Surefire runs classes in
  filesystem order, so on Colima that hid 134 base tests that SWE-sweep's own
  exclusions don't cover. The visible suite now skips the class, so all 170
  base `pulsar-client` tests run and gate regressions. The per-bug runs select
  their tests with `-Dtest`, which overrides the exclusion.

If the oracle reports regressions on another machine, find the first real
failure in the module's surefire output before you change `env/<task>.toml`.
Prefer skipping the test that starts a cascade to ignoring the tests it hides.

| Variable | Default | Meaning |
| --- | --- | --- |
| `TASK` | `pulsar` | The task name, without the `swe-sweep__` prefix. |
| `MODEL` | `anthropic/claude-opus-5-5`, or `claude-opus-5-5[1m]` through the gateway | The session model. |
| `AUTH` | `auto` | `api`, `gateway`, or `auto`. `auto` picks `api` when `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` is set, otherwise `gateway` when the key file exists. |
| `GATEWAY_URL` | `https://ai.aiven.io` | The gateway's Anthropic-compatible endpoint. |
| `GATEWAY_KEY_FILE` | `~/.config/aiven/ai-gateway-key` | The file that holds the gateway key. |
| `SVV_ROLES` | `evals/swe-sweep/roles.toml` | Role overrides applied over `SVV_MODELS_TOML` in the sandbox. Set it to empty to use only the models file and the roles' defaults. `run.sh` prints the resulting role for each model. |
| `HUNT_MODE` | `balanced` | The `hunt-and-verify` mode the prompt asks for: `quick` (1–3 slices), `balanced` (3–6), or `deep` (6–12). |
| `SWE_SWEEP_DIR` | `~/dev/github/facebookresearch/swe-sweep` | The SWE-sweep checkout. `run.sh` clones it if it's missing. |
| `JOBS_DIR` | `evals/swe-sweep/jobs` | Where Harbor writes results. |
| `CPUS`, `MEMORY_MB` | The Docker VM's, capped at 16 and 64 GiB | Sandbox resources. |
| `SVV_MODELS_TOML` | `~/.config/svv-stack/models.toml` | The role routing to install in the sandbox. If the file is missing, the skills use their defaults. |

## Use the Aiven AI Gateway

`avn-aig claude` starts Claude Code with the gateway's base URL, an
`apiKeyHelper` that reads the key file, and model aliases for the gateway's
models. `run.sh` sets up the same thing in the sandbox:

- It uploads the key file to `/opt/svv-gateway/key` with mode `0600` and passes
  `apiKeyHelper` through `--settings`. The key isn't in any environment
  variable, argument, or Harbor job file.
- It sets `ANTHROPIC_BASE_URL` and adds the gateway host to the sandbox's
  egress allowlist.
- It maps the `opus`, `sonnet`, `haiku`, and `fable` aliases as `avn-aig` does.
  It also removes the `CLAUDE_CODE_SUBAGENT_MODEL` that Harbor sets for a
  custom base URL, because that variable would put every subagent on the
  session model and ignore svv-stack's role routing.
- The gateway has no Fable model, the `investigate` role's default. Any role
  that would end up on Fable runs on `claude-opus-5-5 high` instead.

To check the setup without spending tokens, point `GATEWAY_KEY_FILE` at a
dummy key and run a small task. The trial should stop with a 401 from the
gateway:

```bash
printf 'dummy\n' > /tmp/dummy-key
GATEWAY_KEY_FILE=/tmp/dummy-key TASK=black evals/swe-sweep/run.sh svv
```

## Read the results

Each trial writes `verifier/reward.json` under `JOBS_DIR`, with `reward`,
`n_resolved`, `n_subtasks`, and `n_regressions`. The agent's transcript is in
`agent/claude-code.txt`, and the session files are under `agent/sessions/`.
Score a job folder with:

```bash
cd ~/dev/github/facebookresearch/swe-sweep
uv run sweep info /path/to/svv-stack/evals/swe-sweep/jobs --per-task
```

## How the skills run

`fix-bug` is the core of `deliver-bugfix` without the ticket, worktree, and pull
request, so it fits the benchmark as it is. `prompt.md.j2` adds only what the
benchmark needs:

- The verified `hunt-and-verify` finding is the bug, with `HV-<n>` as the ID.
- `fix-bug` decides on its own: it takes the recommended approach, and it skips
  a bug that trips the complexity gate.
- The work happens in place in `/pulsar`, with no branches, fetches, or pushes.
  The grader diffs the working tree against the `baseline` tag.
- Reproducing tests go in new test classes, because the benchmark forbids
  editing existing tests.

The run tests the bug-finding and fixing stages, not the ticket intake, the
user stop points, or opening the PR.

## Roles for eval runs

`roles.toml` trades some quality for cost: Sonnet 5.5 for the hunters
(`investigate`), fixes (`implement`), and review rounds (`review`), and Haiku
5.5 for comment stripping (`cleanup`). Opus 5.5 stays on `verify`, which
checks hunt candidates and review findings, and on the main session. Your own
`~/.config/svv-stack/models.toml` stays unchanged. To evaluate the skills with
your own routing, run with `SVV_ROLES=`.

## Measure the cost with a short trial

Run the agent for 1 hour without grading, then estimate a full run's cost from
the transcript:

```bash
evals/swe-sweep/run.sh svv --agent-timeout-multiplier 0.0833 --disable-verification --ak max_budget_usd=150
python3 evals/swe-sweep/cost.py evals/swe-sweep/jobs/<job>
```

`cost.py` prices every response in `agent/claude-code.txt`, from the main
session and its subagents, at list prices, and scales the hourly rate to the
12-hour budget. Claude Code writes its own `total_cost_usd` only when a session
ends on its own, so a trial that hits its timeout has none. The first hour is
mostly hunting, so the scaled figure is a rough guide.

Grading costs no tokens. It runs offline, with no network, and only builds and
tests the patched tree.

If you stop a run with Ctrl+C, check `docker ps`. The sandbox can keep running,
and its agent keeps calling the model, until you stop it.

## Cost and time

The agent phase can use the full 12 hours. Subagents from `hunt-and-verify`
and `review-loop` multiply the token use, so cap the spend with
`--ak max_budget_usd=<n>` on a first run. The visible Pulsar suite can take up
to 4 hours in the verifier.

The tasks ship their hidden tests and gold fixes. Don't let them leak into
svv-stack's skills.
