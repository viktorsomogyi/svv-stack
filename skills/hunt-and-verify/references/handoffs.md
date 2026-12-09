# Agent handoffs and reporting contract

## Coordinator ledger

Use equivalent structured native outputs, JSON, or Markdown. Where permitted,
give each worker its own file, and keep the manifest and ledger
coordinator-owned. Concurrent workers never share a writable file. Use one
revision or explicitly identified workspace snapshot throughout.

The ledger lives in a file outside the tracked tree, by default
`$(git rev-parse --git-dir)/svv-stack/<run_id>/ledger.json`. Write it after
every wave, every verification batch and every fix. After a context compaction
or a resumed session, read it before anything else and continue from it; don't
rebuild it from memory or the transcript.

A later invocation over the same scope continues the run when the ledger's
`revision` is an ancestor of `HEAD` and every commit since is in its
`fix_queue`, or when the caller says so. It keeps `revision` as the run's
starting point, appends to `waves` with each wave's own `revision` and
`invocation` number, and counts the stop rule over all of `waves`.

```json
{
  "run_id": "audit-001",
  "revision": "actual revision or unavailable",
  "scope": "user-defined scope",
  "mode": "balanced",
  "verification_mode": "independent-agents",
  "bug_context": {"contracts": [], "trusted_inputs": [], "optional_components": [], "out_of_scope": [], "assumptions": []},
  "inventory": [
    {"module": "path/or/build-target", "language": "Java", "files": 0, "slices": [], "excluded": false, "reason": null}
  ],
  "slices": [
    {"id":"H01", "primary_files":[], "boundary_files":[], "lens":"logic", "status":"planned", "reviewed_files":[], "partial_files":[], "unreviewed_files":[], "limitations":[]}
  ],
  "waves": [
    {"wave": 1, "invocation": 1, "revision": "revision this wave hunted", "hunters": 0, "candidates": 0, "new_confirmed": 0, "new_reviewed_files": 0}
  ],
  "exclusions": [],
  "candidate_groups": [],
  "families": [],
  "fix_floor": "critical|high|medium|low|none",
  "fix_floor_source": "caller|workflow.toml|default",
  "fix_queue": [
    {"group_or_family": "G01", "severity": "high", "status": "queued|fixing|fixed|skipped|below-floor", "commit": null}
  ],
  "tests_run": [],
  "stop_reason": null
}
```

Statuses: `planned`, `running`, `completed`, `partial`, `failed`, `skipped`.
An opened file isn't automatically a reviewed one: distinguish complete from
partial inspection against the assigned lens. A completed slice means its
assigned review ran, not that correctness is proven. A candidate group is one
distinct root cause after deduplication. A family is several groups that repeat
one mistake at different sites.

## Deduplication

Two candidates are duplicates when fixing one would also fix the other. They're
distinct when their root causes are independent, even if they share a file,
a class or a category.

Treat as duplicates:

- A faulty shared helper reported once per caller.
- A missing global guard reported once per entry point that lacks it, when the
  fix is the one shared guard.
- A cause and its consequence on the same code path, such as a wrong unit
  conversion and the timeout it produces.

Treat as distinct:

- Two independent mistakes in the same method or class.
- The same mistake at two sites where each site needs its own fix. Those form a
  variant family, not one group.
- Different effects in the same file region with different causes.

Group mechanically first (same file, same symbol, lines within 10), then judge
the rest. Never merge a candidate that cites no location into one that does.

## Hunter prompt

> You are a read-only bug hunter. Inspect the assigned slice at the specified
> revision and follow repository constraints and the bug context. Trace
> reachable failures from real inputs, events, or states, and name the real
> caller or configuration path that reaches each one. Review the primary files
> and relevant boundary contracts, including existing tests. Look for actual
> behavioral violations, not stylistic issues. For every candidate, cite exact
> code locations, trigger and preconditions, expected behavior, actual
> behavior, affected path, and impact. Include evidence a separate reviewer
> can inspect. Don't modify the repository, speculate about uninspected code,
> or invent test output. Run any command with a time limit. Do the work
> yourself; don't spawn subagents. Return your reviewed and unreviewed files,
> tests actually run, limitations, and up to the assigned number of strongest
> candidates. Return zero if you find no concrete candidates. Flag any
> credible candidates the cap deferred.

Candidate record (one per claim):

```json
{
  "id": "H01-C01",
  "title": "Specific behavior violation",
  "locations": [{"path":"relative/path", "start_line":1, "end_line":1, "symbol":"actual symbol"}],
  "trigger": "Concrete input/event/state and preconditions",
  "expected": "Expected behavior and its basis",
  "actual": "Observed or statically derived behavior",
  "trace": ["real caller or entry point", "branch", "failure"],
  "impact": "Who/what is affected and under which conditions",
  "severity_proposed": "high|medium|low|critical",
  "evidence": ["Relevant source/test references"],
  "tests_run": [],
  "unknowns": []
}
```

Omit unavailable line numbers rather than inventing them.

## Skeptic prompt

> Independently evaluate this candidate at the specified revision. Assume the
> claim is wrong until the code shows otherwise, and try to refute it, not to
> agree with its author. Read the code at the cited location yourself instead
> of starting from the claim's description. Trace reachability backwards from
> the faulty line, and quote the `file:line` of the first real, non-test caller
> or configuration path that reaches it. Unreachable code is the most common
> false positive. Read the relevant callers, configuration, tests, and
> documentation, and check every guard, unreachable state, compensating
> behavior, or assumption that would invalidate the claim, on every path to
> the faulty code. Try a safe, focused reproduction where feasible, with a
> time limit and in the foreground; if it hangs, record that as a result and
> stop waiting. State whether the claim is confirmed, refuted, or
> inconclusive and why, with exact code references and actual test results.
> Confirm only if you reproduced the failure or the reachable trace is
> decisive. A missing refutation alone isn't confirmation. If you refute it,
> pick the reason from the closed list. List the preconditions the bug needs,
> then derive its severity from them as the severity criteria say. Don't
> modify tracked files or run live or destructive tests. Flag scope and
> environment limits. Evaluate only this one candidate.

Verification record:

```json
{
  "candidate_group_id": "G01",
  "reviewer_id": "actual worker identifier or sequential-pass",
  "revision": "actual revision or unavailable",
  "verification_mode": "independent-agents|single-context-fallback",
  "verdict": "confirmed|refuted|inconclusive",
  "method": "reproduction|static-trace|counterevidence|insufficient-evidence",
  "first_link": "path:line of the first real, non-test caller, quoted, or none",
  "refute_reason": "doesnt_exist|misread_code|already_handled|unreachable|implausible_trigger|intentional_behavior|duplicate|not_actionable|n/a",
  "confidence": 0,
  "reason": "Decisive explanation",
  "evidence": [],
  "counterevidence_checked": [],
  "tests_run": [{"command":"actual command", "exit_code":0, "result":"observed relevant output, or hung after N seconds"}],
  "preconditions": [],
  "severity_final": "high|medium|low|critical or null",
  "limitations": []
}
```

`confidence` runs from 0 to 10. A confirmed verdict needs a `first_link`.
`refute_reason` is `n/a` unless the verdict is refuted. Use `unreachable` for a
real defect that no caller or realistic configuration reaches, and
`implausible_trigger` when it's reachable only under conditions that can't
occur in practice.

Use an empty tests array when no tests ran. A passing test suite doesn't
disprove an untested trigger. If the test harness is missing or fails for an
unrelated reason, report that as a limitation.

## Severity criteria

- Critical: demonstrated catastrophic impact, such as broad unauthorized
  access, systemic data loss, or widespread service failure, under realistic
  triggering conditions.
- High: major functional failure, serious integrity or availability impact, or
  a meaningful authorization-boundary violation under plausible conditions.
- Medium: significant but bounded incorrect behavior, data inconsistency, or
  degraded operation.
- Low: smaller concrete defects with limited impact. Exclude style-only issues.

Derive the severity in this order, and record each step:

1. List every precondition the bug needs: configuration, enabled components,
   deployment shape, timing or ordering, prior operations, and who must act.
2. Rate the impact alone, against the criteria, as if the bug triggers.
3. Lower that one step for each precondition that's uncommon in practice: a
   non-default setting or component, a narrow race window, an operator mistake,
   or a path only tools or tests use. With three or more such preconditions,
   the severity is at most low.
4. The bug context may raise the result by one step at most, such as when the
   project relies on the affected component, and the record says why.

A real bug isn't a severe one: decide verification and severity separately.
Adjust for the actual deployment context, not theoretical worst cases. When
impact depends on missing context, state the condition.

## Final report template

1. **Summary:** revision and scope, audit mode, actual agent independence, the
   bug context and its assumptions, and counts of distinct candidates
   (confirmed + refuted + inconclusive = total).
2. **Confirmed findings, at or above the fix floor:** severity with its
   preconditions, `path:line`, affected symbol, `first_link`, trigger,
   expected and actual behavior, impact, verification method and evidence,
   suggested minimal fix, and regression test. Show variant families as one
   entry that lists every site.
3. **Backlog:** confirmed findings below the fix floor, ranked, with the same
   fields in brief.
4. **Latent defects:** real defects refuted as `unreachable`, with why nothing
   reaches them.
5. **Inconclusive:** what's suspected and what evidence is missing.
   **Refuted:** counts per refute reason, and a concise reason or a ledger
   reference for each. Neither is a confirmed bug.
6. **Coverage:** a table per inventory module with its files reviewed,
   partial and unreviewed, or its exclusion and the reason; completed,
   partial, and failed slices; cross-module boundaries; tests run and their results; the
   waves and what each added; the stop reason.
7. **Next action:** prioritized fixes or further investigation, without
   executing unauthorized changes.
