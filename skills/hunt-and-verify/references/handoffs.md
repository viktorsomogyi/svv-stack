# Agent handoffs and reporting contract

## Coordinator ledger

Use equivalent structured native outputs, JSON, or Markdown. Where permitted,
give each worker its own file, and keep the manifest and ledger
coordinator-owned. Concurrent workers never share a writable file. Use one
revision or explicitly identified workspace snapshot throughout.

```json
{
  "run_id": "audit-001",
  "revision": "actual revision or unavailable",
  "scope": "user-defined scope",
  "mode": "balanced",
  "verification_mode": "independent-agents",
  "slices": [
    {"id":"H01", "primary_files":[], "boundary_files":[], "lens":"logic", "status":"planned", "reviewed_files":[], "partial_files":[], "unreviewed_files":[], "limitations":[]}
  ],
  "exclusions": [],
  "candidate_groups": [],
  "tests_run": [],
  "stop_reason": null
}
```

Statuses: `planned`, `running`, `completed`, `partial`, `failed`, `skipped`.
An opened file isn't automatically a reviewed one: distinguish complete from
partial inspection against the assigned lens. A completed slice means its
assigned review ran, not that correctness is proven. A candidate group is one distinct root cause after
deduplication.

## Hunter prompt

> You are a read-only bug hunter. Inspect the assigned slice at the specified
> revision and follow repository constraints. Trace reachable failures from
> real inputs, events, or states. Review the primary files and relevant
> boundary contracts, including existing tests. Look for actual behavioral
> violations, not stylistic issues. For every candidate, cite exact code
> locations, trigger and preconditions, expected behavior, actual behavior,
> affected path, and impact. Include evidence a separate reviewer can inspect.
> Don't modify the repository, speculate about uninspected code, or invent test
> output. Do the work yourself; don't spawn subagents. Return your reviewed and unreviewed files, tests actually run,
> limitations, and up to the assigned number of strongest candidates. Return
> zero if you find no concrete candidates. Flag any credible candidates the cap
> deferred.

Candidate record (one per claim):

```json
{
  "id": "H01-C01",
  "title": "Specific behavior violation",
  "locations": [{"path":"relative/path", "start_line":1, "end_line":1, "symbol":"actual symbol"}],
  "trigger": "Concrete input/event/state and preconditions",
  "expected": "Expected behavior and its basis",
  "actual": "Observed or statically derived behavior",
  "trace": ["entry point", "branch", "failure"],
  "impact": "Who/what is affected and under which conditions",
  "severity_proposed": "high|medium|low|critical",
  "evidence": ["Relevant source/test references"],
  "tests_run": [],
  "unknowns": []
}
```

Omit unavailable line numbers rather than inventing them.

## Skeptic prompt

> Independently evaluate this candidate at the specified revision. Try to
> refute it, not to agree with its author. Read the original code and the
> relevant callers, configuration, tests, and documentation. Identify guards,
> unreachable states, compensating behavior, or assumptions that would
> invalidate the claim. Try a safe, focused reproduction where feasible. State
> whether the claim is confirmed, refuted, or inconclusive and why, with exact
> code references and actual test results. Confirm only if you reproduced the
> failure or the reachable trace is decisive. A missing refutation alone isn't
> confirmation. Don't modify tracked files or run live or destructive tests.
> Flag scope and environment limits. Evaluate only this one candidate.

Verification record:

```json
{
  "candidate_group_id": "G01",
  "reviewer_id": "actual worker identifier or sequential-pass",
  "revision": "actual revision or unavailable",
  "verification_mode": "independent-agents|single-context-fallback",
  "verdict": "confirmed|refuted|inconclusive",
  "method": "reproduction|static-trace|counterevidence|insufficient-evidence",
  "reason": "Decisive explanation",
  "evidence": [],
  "counterevidence_checked": [],
  "tests_run": [{"command":"actual command", "exit_code":0, "result":"observed relevant output"}],
  "severity_final": "high|medium|low|critical or null",
  "limitations": []
}
```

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

Adjust for the actual deployment context, not theoretical worst cases. When
impact depends on missing context, state the condition.

## Final report template

1. **Summary:** revision and scope, audit mode, actual agent independence, and
   counts of distinct candidates (confirmed + refuted + inconclusive = total).
2. **Confirmed findings:** severity, `path:line`, affected symbol, trigger,
   expected and actual behavior, impact, verification method and evidence,
   suggested minimal fix, and regression test.
3. **Inconclusive:** what's suspected and what evidence is missing. **Refuted:**
   a concise reason, or a count with ledger references. Neither is a confirmed
   bug.
4. **Coverage:** completed, partial, and failed slices; reviewed and unreviewed
   files; exclusions; cross-module boundaries; tests run and their results; the
   stop reason.
5. **Next action:** prioritized fixes or further investigation, without
   executing unauthorized changes.
