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

   It gets `prompt-vanilla.md.j2`: the svv prompt's steps and rules without
   the skills, so the two runs differ only in svv-stack. `VANILLA_PROMPT=task`
   gives it SWE-sweep's instruction alone.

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

For auditing, every commit the agent made is saved as its own patch file in
`artifacts/logs/artifacts/commits/`, with `INDEX.txt` listing each commit's
hash, time, and subject. `artifacts/logs/artifacts/model.patch` is the combined
diff that grading uses. Harbor removes the sandbox and its history after the
run, so these files are the only record of the individual commits. Each run
grades from its own task copy under `evals/swe-sweep/tasks/<timestamp>/`.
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
- Every bug goes through `fix-bug` on its own. A trial without this rule
  batched several bugs into one implementer and committed the results itself,
  so `fix-bug`'s review loop and comment stripping never ran.
- The `ScheduleWakeup` and `CronCreate` tools are disallowed, and the prompt
  says to wait for subagents within the turn. A trial's main session ended its
  turn and scheduled a wake-up, and headless Claude Code stopped the fix in
  progress 10 idle minutes later. See [Claude Code limits](#claude-code-limits).

## Claude Code limits

In print mode, Claude Code stops waiting for background work after 10 idle
minutes, gives a background command 10 minutes, and stops a subagent that
makes no progress for 10 minutes. `run.sh` raises all four limits to 1.5
hours, or to `CLAUDE_LIMIT_MS`. That's under the documented 2-hour maximum for
a background command.

| Variable | Limit |
| --- | --- |
| `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS` | Idle waiting for background subagents after the main session's turn ends. |
| `CLAUDE_ASYNC_AGENT_STALL_TIMEOUT_MS` | A subagent that makes no progress. |
| `BASH_DEFAULT_TIMEOUT_MS` | A command with no timeout of its own, which moves to the background when the time runs out. In print mode, also a background command's limit. |
| `BASH_MAX_TIMEOUT_MS` | The longest timeout a command can ask for. |

`BASH_DEFAULT_TIMEOUT_MS` stays at 1.5 hours, although a hung foreground
command then blocks the main session that long. A trial's wait loop matched its
own command line with `pgrep -f` and never ended. With the default at 10
minutes, an 11-minute background command was stopped at 10 minutes, with or
without `BASH_DEFAULT_BACKGROUND_TIMEOUT_MS` (Claude Code 2.1.337), so a
shorter default would also cut off long Maven runs. If a run stops making model
calls for more than about 15 minutes, check for a stuck command and stop it.

`run.sh probe` checks the limits on a short run instead of the task, on
Sonnet, for cents. `PROBE=wait` starts a busy background subagent and ends the
turn, which tests the idle wait. `PROBE=commands` runs foreground, background,
and subagent commands, with `PROBE_BG_SECONDS` setting the background one.
`CLAUDE_BG_WAIT_MS`, `CLAUDE_STALL_MS`, `CLAUDE_BASH_DEFAULT_MS`, and
`CLAUDE_BASH_MAX_MS` set the limits one by one:

```bash
# The subagent should stop 60 seconds after the turn ends.
PROBE=wait CLAUDE_LIMIT_MS=300000 CLAUDE_BG_WAIT_MS=60000 evals/swe-sweep/run.sh probe
# A command past the 10-minute default should complete.
PROBE=commands PROBE_BG_SECONDS=660 CLAUDE_LIMIT_MS=900000 evals/swe-sweep/run.sh probe --agent-timeout-multiplier 0.0278
```

The run tests the bug-finding and fixing stages, not the ticket intake, the
user stop points, or opening the PR.

## Roles for eval runs

`roles.toml` keeps Opus 5.5 for the work that needs judgment, at lower effort
where the review loop and the tests catch mistakes: `implement` at low effort
(medium for risky fixes), `review` at medium, and Haiku 5.5 for comment
stripping (`cleanup`). The routine hunters (`explore`) run on Sonnet 5.5 at
high effort. The other roles come from your models file or their defaults:
`investigate` and `verify` on Opus 5.5 high, and `inventory` on Haiku 5.5. Your own `~/.config/svv-stack/models.toml` stays
unchanged.

`roles-sonnet.toml` is a cheaper setup that moves `investigate`, `implement`,
and `review` to Sonnet 5.5. Use it with
`SVV_ROLES=evals/swe-sweep/roles-sonnet.toml`. To evaluate the skills with your
own routing only, run with `SVV_ROLES=`.

## Measure the cost with a short trial

Run the agent for 1 hour without grading, then estimate a full run's cost from
the transcript:

```bash
evals/swe-sweep/run.sh svv --agent-timeout-multiplier 0.0833 --disable-verification --ak max_budget_usd=150
python3 evals/swe-sweep/cost.py evals/swe-sweep/jobs/<job>
```

`cost.py` prices every message, from the main session and its subagents, and
scales the hourly rate to the 12-hour budget. It reads the final token counts
from Claude Code's session logs in `agent/sessions/`. The stream in
`agent/claude-code.txt` records usage when a message starts, so it undercounts
output tokens about 50 times. Claude Code writes its own `total_cost_usd` only
when a session ends on its own, so a trial that hits its timeout has none. The
first hour is mostly hunting, so the scaled figure is a rough guide.

When the gateway key file exists, `cost.py` uses the rates the gateway's
`/v1/models` publishes, which are 10% above Anthropic's list prices, and caches
them for an hour in `~/.cache/svv-stack-eval/`. `SVV_PRICES=list` uses the list
prices. The gateway publishes no usage or spend endpoint, so this is tokens
times the gateway's rates, not its billed total.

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
