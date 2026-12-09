# SWE-sweep Pulsar: precision audit of the svv-stack run, 2026-12-08

The [12-hour svv-stack run](2026-12-07-pulsar-svv-stack.md) committed 81
fixes, and only 4 of them matched SWE-sweep's 19 hidden bugs. The benchmark
can't say whether the other 77 are real bugs. This audit checks a random
sample of them independently, against the Pulsar code and upstream history.

**Result:** 0 of 12 sampled fixes are false positives. 11 are real, reachable
bugs, and 1 is a real defect in a class nothing in Pulsar calls.

A follow-up audit of all 81 fixes is in
[`2026-12-08-pulsar-all-fixes.md`](2026-12-08-pulsar-all-fixes.md).

## Why upstream history is a usable oracle

The task's baseline is unmodified upstream Pulsar at `v2.10.1` ("maximally
buggy", frozen at the release; see the task's `environment/Dockerfile`). The
run's `model.patch` applies cleanly to the `v2.10.1` tag. So for every fix, we
can ask whether upstream later changed the same code, and how. A line-for-line
upstream fix is evidence that doesn't depend on a model's judgment.

## Method

- **Sample:** 12 of the 77 fixes that didn't resolve a hidden bug, drawn with
  Python's `random.sample` and seed `20261208`: HV-5, 17, 23, 31, 36, 43, 49,
  61, 62, 71, 72, 74.
- **Auditors:** one fresh Opus 5.5 agent per fix, following
  [`sample/BRIEF.md`](2026-12-08-pulsar-precision-audit/sample/BRIEF.md).
  Each got the fix's commit subject and the bug description the run worked
  from, with the run's verification claims removed. None saw the run's
  verifier verdicts or each other's work.
- **Questions:** is it a real bug at `v2.10.1`, quoting the first real caller;
  what did upstream do after `v2.10.1`; severity from concrete preconditions;
  and whether the fix is mergeable.
- **Evidence:** static only. The auditors read source and tests and searched
  history with `git`, and ran no builds or tests.
- **Checkouts**, all read-only:
  - a blobless clone of `apache/pulsar` at `v2.10.1`
  - a worktree of upstream `master` as of 2026-12-08
  - a worktree of `v2.10.1` with `model.patch` applied as one commit

Each fix's input and verdict is in
[`2026-12-08-pulsar-precision-audit/sample/`](2026-12-08-pulsar-precision-audit/sample/),
and [`fixes.txt`](2026-12-08-pulsar-precision-audit/fixes.txt) lists all 81
commit subjects.

## Results

| Fix | Bug at `v2.10.1` | Upstream after `v2.10.1` | Severity | Fix |
| --- | --- | --- | --- | --- |
| HV-5 | real | fixed the same way (#18334) | low | mergeable |
| HV-17 | real, unreachable | unchanged on master | negligible | mergeable |
| HV-23 | real | code removed in 3.2 (PIP-312); bug in 2.10 to 3.1 | medium | mergeable |
| HV-31 | real | unchanged on master | low | mergeable |
| HV-36 | real | mechanism removed in 2.11 (#14371) | medium | mergeable |
| HV-43 | real | fixed the same way (#16266, 2.10.2) | medium | mergeable |
| HV-49 | real | fixed the same way (#15938, 2.10.4) | medium | mergeable |
| HV-61 | real | unchanged on master | low | mergeable |
| HV-62 | real | fixed the same way (#22458) | low | mergeable |
| HV-71 | real | fixed the same way (#27411) | low | mergeable |
| HV-72 | real | fixed the same way (#27130) | low | mergeable with changes: the test needs a guard against a rollover race |
| HV-74 | real | fixed differently: an async rewrite (#15603) | low | mergeable |

In summary:

- **Precision:** 11 of 12 fixes are real, reachable bugs, about 92%. With 12
  samples, the 95% Wilson interval is roughly 65% to 99%. Counting HV-17's
  unreachable defect, the code was wrong in 12 of 12.
- **Independent confirmation:** 7 of 12 match a later upstream fix, 6 of them
  line for line.
- **New upstream:** 3 fixes would be new upstream. HV-31 and HV-61 are still
  broken on master. HV-23 sends function state reads and writes to the wrong
  namespace in every release from 2.10 to 3.1.
- **Severity:** none is high. 4 are medium, 7 low, and 1 negligible.
- **Fix quality:** 11 of 12 fixes are mergeable as they are.

## What it means for the skills

- **Verification isn't lenient.** The false-positive rate the run left
  unknown is low, so precision isn't what limits `hunt-and-verify`.
- **Reachability is the gap.** HV-17 went through a full fix and review loop
  for a class nothing in Pulsar calls. If the verifier had to quote the first
  real caller, HV-17 would have failed verification.
- **Triage is the weak spot.** Most confirmed bugs are low severity, so a
  production run would hand reviewers many low-value changes. Severity derived
  from preconditions, and a severity floor for what goes to `fix-bug`, would
  focus the fixing budget.

## Limits

- 12 samples give a wide interval. Finding no false positives in 12 doesn't
  rule out a false-positive rate of up to about 22% (the 95% upper bound).
- The auditors are the same model family as the run's verifiers, so the 5
  verdicts without an upstream match could share the run's blind spots.
- The audit is static. No fix was rebuilt or retested.
