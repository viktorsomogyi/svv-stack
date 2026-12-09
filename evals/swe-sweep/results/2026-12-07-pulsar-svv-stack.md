# SWE-sweep Pulsar: svv-stack, 12 hours, 2026-12-07

Claude Code with the svv-stack plugin ran the `swe-sweep__pulsar` task for its
full 12-hour agent budget. It resolved 4 of the task's 19 hidden bugs with no
regressions, for $308.08 at the Aiven AI Gateway's prices.

| Result | Value |
| --- | --- |
| Reward | **0.2105** (4 of 19 hidden bugs resolved, 0 partial) |
| Regressions | 0; the visible suite passed (`visible_ok = 1`) |
| Fixes committed | 81 at the last check before the limit (HV-1 to HV-83; HV-59 and the first HV-64 were dropped) |
| Cost | $308.08 at gateway prices: Opus $300.65, Sonnet $7.21, Haiku $0.23 |
| Duration | 12:18 to 00:23 UTC; the agent hit its 12-hour limit (`AgentTimeoutError`) |
| Patch | `model.patch`, 503 KB, the working tree against the `baseline` tag |

## Hidden bugs resolved

| Hidden bug | Hidden test | Fix |
| --- | --- | --- |
| `pulsar-6f5cbf60b19f` | `PrometheusMetricsGeneratorUtilsTest.testGenerateSystemMetricsWithSpecifyCluster` | HV-9: emit valid Prometheus labels for system metrics with a cluster label |
| `pulsar-e5d8c0f15a3a` | `OffloadPoliciesTest.brokerPropertyCompatibleTest` | HV-33: honor the `managedLedgerDataReadPriority` broker setting in offload policies |
| `pulsar-be998c9871e5` | `FunctionConfigUtilsTest.testConvertBatchBuilder` | HV-56: apply the function `batchBuilder` setting to its producer |
| `pulsar-0bc77e07e110` | `ManagedLedgerTest.testStartReadOperationOnLedgerWithEmptyLedgers` | HV-78: don't fail an uninitialized read op when the read position is past the last ledger (three review rounds) |

Two fixes in `SinkConfigUtils.java`, HV-55 and HV-71, touched the file of
`pulsar-0ed2bfbcd046` but not the behavior its hidden test checks. The other 77
fixes are outside the task's 19 accepted bugs. Their verifiers confirmed them,
but this benchmark can't tell whether they're real bugs.

## Reproduce it

### Versions

| Component | Version |
| --- | --- |
| svv-stack | `2589e40` on branch `worktree-swe-sweep-eval`, plugin 0.2.4. Later commits up to `ced14a2` change only `cost.py` and docs. |
| SWE-sweep | `facebookresearch/swe-sweep` at `3cd65a2d8dd9275da8ec24963aa807ebff9243f2` |
| Harbor | `58789aad577f`, pinned by SWE-sweep's `uv.lock` |
| Claude Code in the sandbox | 2.1.337, the latest from the bootstrap installer |
| Model access | Aiven AI Gateway, `https://ai.aiven.io`, through `avn-aig`'s key file |

The branch was rebased onto `main` on 2026-12-09. The hashes here are the
commits the run used, kept on branch `worktree-swe-sweep-eval-pre-rebase`.
On the rebased branch, the same changes are `cfbc555` and `56c8987`, on top of
`main`'s newer commits.

### Machine

An Apple-silicon Mac with Colima at 12 CPUs, 48 GiB of memory, and a 100 GiB
disk, so the Docker images are arm64. `run.sh` sized the sandbox to the VM: 12
CPUs and 44 GiB. Building the Pulsar image took about 15 hours the first time;
later runs reuse Docker's build cache.

### Configuration

- **Hunt mode:** `balanced` (`HUNT_MODE`, the default).
- **Roles** (`roles.toml` over `~/.config/svv-stack/models.toml`):

  | Role | Model and effort |
  | --- | --- |
  | Main session | Opus 5.5 (`claude-opus-5-5[1m]`) |
  | `investigate` | Opus 5.5, high (the gateway has no Fable model) |
  | `explore` | Sonnet 5.5, high |
  | `verify` | Opus 5.5, high; xhigh for high-severity claims |
  | `implement` | Opus 5.5, low; medium for risky fixes |
  | `review` | Opus 5.5, medium |
  | `cleanup` | Haiku 5.5, high |
  | `inventory` | Haiku 5.5, high |

- **Claude Code limits:** background wait, subagent stall, command default, and
  command maximum all at 5,400,000 ms (1.5 hours). See "Claude Code limits" in
  the eval README.
- **Disallowed tools:** `ScheduleWakeup`, `CronCreate`, `WebSearch`, `WebFetch`.
- **Budget cap:** `--max-budget-usd 500`. It wasn't reached.
- **Prompt:** `prompt.md.j2`. Hunt with `hunt-and-verify`, fix each confirmed
  bug with `fix-bug` one at a time, and hunt again over uncovered areas while
  time remains.
- **Task adaptations on arm64** (`run.sh`): the verifier image uses the aarch64
  build of the grader's Python, and the visible suite skips
  `ConnectionTimeoutTest` (`env/pulsar.toml`). The oracle scored 1.0 with both
  in place.

### Commands

From the svv-stack checkout:

```bash
# Check the environment: expect a reward of 1.0. Free; about 4 minutes once the image is built.
evals/swe-sweep/run.sh oracle

# The run. The gateway is used when no API key is set and avn-aig's key file exists.
evals/swe-sweep/run.sh svv --ak max_budget_usd=500

# Cost while it runs, and afterwards.
python3 evals/swe-sweep/cost.py "$(ls -td evals/swe-sweep/jobs/*/ | head -1)"

# Grade the saved patch. Free; about 4 minutes.
evals/swe-sweep/run.sh grade evals/swe-sweep/jobs/<job>/swe-sweep__pulsar__<trial>/artifacts/logs/artifacts/model.patch
```

Run it from a separate terminal, not through Claude Code's `!`, so an interrupt
there can't kill Harbor. After stopping a run early, check `docker ps`: the
sandbox can outlive Harbor and keep calling the model.

## How the run went

| UTC | Phase |
| --- | --- |
| 12:18 | Start. Hunt wave 1: 6 hunters, 5 Opus and 1 Sonnet. |
| 12:30 | Verification, one verifier per candidate, then fixing from HV-1. |
| 13:58 to 14:32 | **Stall.** The main session's wait loop used `pgrep -f "pl pulsar-proxy"`, which matched its own command line and never ended. Stopped by hand. |
| 14:5x | Hunt wave 2, `balanced`'s follow-up wave. |
| 16:44 | The main session's context was compacted. It went on from a summary. |
| 17:17 | Hunt wave 3 and its verification, launched through Claude Code's Workflow tool. |
| 19:24, 20:43 | Two batches of deferred leads, 8 and 9, verified through workflows. |
| 21:59 | Hunt wave 4 through a workflow, about 20 candidates. |
| 22:09 to 23:42 | **Stall.** A wave-4 verifier's reproduction, a Java program, hung. The verification workflow waited for it until the 1.5-hour command limit stopped it. |
| 23:42 to 00:23 | Wave-4 fixes HV-82 and HV-83, then the 12-hour limit. |

The two stalls cost about 2 hours and no tokens.

### Cost by part

At gateway prices, approximately. Workflow agents can't be attributed to a role
from the logs, so the hunting and verification line includes waves 3 and 4.

| Part | Cost | Share |
| --- | --- | --- |
| Hunting and verification | about $200 | 65% |
| Main session | about $61 | 20% |
| Fixing: `implement`, `review`, `cleanup` | about $46 | 15% |

Fixing cost about $0.57 per committed fix, and the run cost about $77 per
hidden bug resolved. A hunt wave cost $25 to $45, mostly Opus `investigate`
hunters. Between waves the run spent $11 to $25 an hour.

### How closely the agent followed the skills

- Every fix had a reproducing test, a fix, a comment-stripping pass, and a
  review loop of one to three rounds. Correctness findings were fixed at any
  severity, as `review-loop` requires.
- Before calling a test failure new, the main session reran the test on the
  unmodified code, and it dropped fixes that broke tests.
- Verification gave each candidate its own verifier, without the hunter's
  confidence, and moved high-severity claims to xhigh.
- After the compaction at 16:44, the main session followed the skills from
  memory instead of invoking them, and drifted in small ways:
  - It skipped `comment-sicko` when it judged a diff had no comments.
  - It verified 10 candidates in one batch, above `balanced`'s maximum of 6.
  - It ran waves 3 and 4 through the Workflow tool, which svv-stack's Claude
    Code adapter doesn't describe.
  - It had no saved coverage ledger, so it rebuilt the earlier waves' coverage
    by searching its own transcript.

## Earlier attempts

Each fixed a problem before this run.

| Job | What it found |
| --- | --- |
| `2026-12-06__18-22-25` (oracle) | The verifier image's x86_64 Python can't run on arm64 |
| `2026-12-07__09-59-46`, `10-17-49` (oracle) | 134 base `pulsar-client` tests never ran, because `ConnectionTimeoutTest` failed offline and started a fail-fast cascade |
| `2026-12-07__09-51-54` | `hunt-and-verify` didn't read the models file defaults, so every hunter ran on the session model |
| `2026-12-07__10-31-24` | `deep` mode with Opus hunters spent $66 in 12 minutes |
| `2026-12-07__11-02-49` | The main session batched bugs instead of running `fix-bug`, and a 10-minute print-mode limit killed a fix in progress |
| `2026-12-07__11-48-49` | 1-hour trial: 6 fixes and 0 of 19, at about $6 an hour while fixing |
