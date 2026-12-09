# Ledger, deduplication and report

## Coordinator ledger

Use equivalent structured native outputs, JSON, or Markdown. Where permitted,
give each worker its own file, and keep the manifest and ledger
coordinator-owned. Concurrent workers never share a writable file. Step 1 of
`SKILL.md` says where the ledger lives, when to write it, and when a run
continues.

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
