# SWE-sweep Pulsar: audit of all 81 fixes from the svv-stack run, 2026-12-08

This extends the [12-fix precision audit](2026-12-08-pulsar-precision-audit.md)
to every fix the [12-hour svv-stack run](2026-12-07-pulsar-svv-stack.md)
committed. For each fix it records whether the bug is real, its severity, what
upstream Pulsar did after `v2.10.1`, and whether the maintained branches still
have the bug.

**Result:**

- **Real bugs:** 77 of 81 fixes are real, reachable bugs. The other 4 are real
  defects that nothing can trigger. No fix is a false positive.
- **Severity:** 4 are high, 15 medium, 55 low, and 7 negligible.
- **Contribution opportunities:** 28. Upstream `master` still has 22 of the
  bugs, and 6 more are fixed on `master` but not on `branch-4.2` or the
  `branch-4.0` LTS line. Two of those 6 are high-severity data-loss bugs.

## Method

The task's baseline is unmodified upstream Pulsar `v2.10.1`, and the run's
`model.patch` applies cleanly to that tag. That makes upstream history a usable
oracle: for each fix, we can check whether upstream later changed the same code.

The audit ran in two tiers, plus the earlier 12-fix sample:

1. **Tier 1, all 81 fixes, Sonnet 5.5.** Agents, five or six fixes each,
   followed [`TIER1-BRIEF.md`](2026-12-08-pulsar-all-fixes/TIER1-BRIEF.md). Each
   fix got four checks:
   - whether real code reaches it, quoting the first caller
   - whether the claim holds at `v2.10.1`
   - what upstream did after `v2.10.1`, and whether `master`, `branch-4.2`
     and `branch-4.0` still contain the buggy code
   - severity, from concrete preconditions
2. **Tier 2, 40 fixes, Opus 5.5, one fresh agent per fix.** The agents
   followed [`DEEP-BRIEF.md`](2026-12-08-pulsar-all-fixes/DEEP-BRIEF.md), the
   same brief as the sample audit. They covered three groups:
   - the 12 sampled fixes
   - every fix Tier 1 marked as a contribution or backport candidate
   - every fix Tier 1 found unreachable or doubtful

   No deep auditor saw the run's verifier verdicts or the Tier 1 result.
3. **Merge.** For a fix with a deep audit, its verdicts on the bug, severity,
   upstream and fix quality take precedence. Branch status always comes from
   Tier 1, which checked it for every fix.

The audit is static. The auditors read source, tests and history from read-only
checkouts, and ran no builds or tests. Each fix's files are here:

- **Inputs:** [`inputs/`](2026-12-08-pulsar-all-fixes/inputs/)
- **Tier 1 results:** [`tier1/`](2026-12-08-pulsar-all-fixes/tier1/)
- **Deep audits:**
  [`deep/`](2026-12-08-pulsar-all-fixes/deep/), plus the sample audit's
  [`sample/`](2026-12-08-pulsar-precision-audit/sample/)
- **Merged data:** [`all-fixes.json`](2026-12-08-pulsar-all-fixes/all-fixes.json)

## Results

| Measure | Count |
| --- | --- |
| Real and reachable | 77 of 81 (95%) |
| Real but unreachable or a no-op | 4: HV-16, 17 and 18 (code nothing calls), HV-11 (a check that changes no behavior) |
| False positives | 0 |
| Upstream fixed it the same way | 31 |
| Upstream fixed it differently | 17 |
| Upstream removed or rewrote the code | 11 |
| Still on upstream `master` | 22, 3 of them unreachable or no-ops (HV-11, 17, 18) |
| Severity | 4 high, 15 medium, 55 low, 7 negligible |
| Fix quality, 40 deep-audited | 34 mergeable, 6 mergeable with changes, 0 wrong |

### High-severity bugs

| Fix | Bug | Upstream |
| --- | --- | --- |
| HV-2 | The backlog quota time limit is read in the wrong unit for non-precise eviction | Fixed the same way |
| HV-19 | NAR entries can resolve outside the extraction directory (path traversal) | Fixed differently |
| HV-22 | Reopening a managed ledger drops an offloaded last ledger | Fixed on `master` (#26509, #25955, #26569); **`branch-4.2` and `branch-4.0` still drop it** |
| HV-44 | Removing a cursor breaks the cursor heap, so the slowest reader can be skipped and its unconsumed ledgers trimmed | Fixed on `master` by #27796 on 2026-12-03; **`branch-4.2` and `branch-4.0` still have it** |

### Contribution opportunities

Every row here was deep-audited. "Backport" means upstream `master` is fixed
but a maintained branch isn't.

| Fix | Severity | Kind | Bug |
| --- | --- | --- | --- |
| HV-22 | high | backport to 4.2, 4.0 | Reopening a managed ledger drops an offloaded last ledger |
| HV-44 | high | backport to 4.2, 4.0 | Cursor heap removal lets ledger trimming skip a lagging subscription |
| HV-27 | medium | new | `functions create` and `localrun` drop `outputSchemaType` from `--function-config-file` |
| HV-28 | medium | new | `sinks create` and `localrun` drop the config file's retry and dead-letter policy |
| HV-46 | medium | new, partial | `mergeRuntimeOpts` still shares `resourceRequirements` with the worker defaults; #19481 fixed only the maps and tolerations |
| HV-50 | medium | new | `internalSubscribe` over-decrements `usageCount`, blocking topic delete and GC until unload |
| HV-6 | low | new | The WebSocket proxy's `ns_msg_deliver_rate` reports acks |
| HV-7 | low | new | `SimpleLoadManagerImpl` compares new inbound bandwidth with old outbound bandwidth |
| HV-8 | low | backport to 4.2, 4.0 | Proxy stats rates freeze after the first minute (#26961, #27289) |
| HV-15 | low | new, fix needs work | Rollover jitter isn't applied on the write path |
| HV-24 | low | new | Switching a namespace between resource groups leaves its usage unaccounted |
| HV-29 | low | new | `sinks create` and `update` treat a package URL from the config file as a local file |
| HV-31 | low | new | A CLI default overrides `forwardSourceMessageProperty: false` from the config file |
| HV-32 | low | backport to 4.2, 4.0 | PEM keys with an odd number of preamble lines fail to load (#26271) |
| HV-41 | low | new | Sink and source status always report 0 exceptions |
| HV-53 | low | new | The admin client's batch unpacking shares one properties map across messages |
| HV-54 | low | new | A missing runtime image key leaves the image null instead of the default |
| HV-55 | low | new | `sinks update` ignores retry, dead-letter and negative-ack delay settings |
| HV-60 | low | new | `createStatefulSet` discards the customizer's returned `StatefulSet` |
| HV-61 | low | new | Committing on a closed pending-ack handle can hang the transaction |
| HV-62 | low | new | The producer's `msgDropRate` counts drop events, not messages; fixed in #22458, then regressed through PIP-264 |
| HV-63 | low | new | The pending cursor-ledger-open gauge is never decremented |
| HV-68 | low | backport to 4.0 | The pending-ack ledger leaks for subscriptions with encoded names (#25727) |
| HV-69 | low | new | `functions update` rejects `customSchemaInputs` in the documented JSON form |
| HV-72 | low | backport to 4.2, 4.0 | Auto-skipping a bad ledger decrements `pendingReadOps` twice (#27130) |
| HV-77 | low | new | `functions update` rejects updates that change only input specs |
| HV-79 | low | new | Non-persistent topic stats always show 0 dropped messages |
| HV-12 | negligible | new | The CLI's `min_available` key check is dead code; the broker still validates |

## Was it memorized?

The run's sandbox had no web access, no upstream git history and no later
Pulsar artifacts, and its tool calls contain no lookups. A model could still
recall an upstream fix from training. These fixes couldn't come from memory:

- 22 fixes for bugs upstream `master` still has.
- 10 fixes that match an upstream change dated after June 2026: HV-57, 3, 32,
  22, 48, 67, 8, 72, 71 and 44. HV-44's upstream fix is from 2026-12-03.

That's 32 of 81 fixes. The upstream fixes for the other 38 matches date from
2022 to early 2026, so for those, recall can't be ruled out.

## What it means for the skills

- **Precision is high.** No sampled or audited fix was a false positive, so
  the verifier isn't too lenient.
- **Reachability is the gap.** Four fixes went through a full fix and review
  loop for code nothing calls, or for a check that changes no behavior.
  Requiring the verifier to quote the first real caller would have stopped
  HV-16, 17 and 18.
- **Triage is the weak spot.** 62 of 81 fixes are low or negligible, and the run
  gave each the same effort. Severity derived from preconditions, and a
  severity floor for what goes to `fix-bug`, would have spent that time on the
  high and medium bugs.
- **A bypass check would have caught the one incomplete fix.** HV-83 filtered
  stale messages on the queue-poll path but missed the direct hand-off to a
  pending `receiveAsync()`. "Name one input that reaches the same bad state
  without tripping the fix" targets exactly that.
- **For forks, check upstream first.** 48 of 81 bugs were already fixed
  upstream, often line for line. On a fork, cherry-picking the upstream commit
  is cheaper and safer than writing a new fix, and it keeps the fork closer to
  upstream.

## Limits

- **Uneven depth.** 41 fixes have only Tier 1's faster check. For 33 of them
  an upstream fix confirms the bug independently. For the 8 whose code
  upstream removed, the verdict rests on Tier 1's judgment alone.
- **Shared blind spots.** Every auditor is a Claude model, the same family as
  the run's verifiers.
- **Static only.** No fix was rebuilt or retested.
- **Some inputs had the wrong description.** The bug descriptions were
  extracted from the run's logs, and at least one, HV-82's, described a
  different fix. The auditors judged the fix's actual hunks in every case.
- **Branch status is a snapshot.** It reflects upstream as of 2026-12-08.

## Appendix: every fix

"Audit" is `deep` for a one-agent Opus audit, or `tier1` for the batched
Sonnet check.

| Fix | Subject | Bug | Severity | Upstream | Contribution | Audit |
| --- | --- | --- | --- | --- | --- | --- |
| HV-1 | notify ledger metadata listeners on ledger path changes | real | medium | fixed, differently | no | tier1 |
| HV-2 | interpret backlog quota time limit in seconds for non-precise eviction | real | high | fixed, same way | no | tier1 |
| HV-3 | initialize RocksDB sequential id key instead of resetting instance id | real | low | fixed, same way | no | tier1 |
| HV-4 | honor __jsr310ConversionEnabled in SchemaDefinitionBuilder.withProperties | real | low | fixed, same way | no | tier1 |
| HV-5 | register timestamp-micros conversion when JSR310 conversion is enabled | real | low | fixed, same way | no | deep |
| HV-6 | report delivered message count in namespace proxy stats | real | low | still on master | yes | deep |
| HV-7 | compare inbound bandwidth with previous inbound bandwidth in quota update | real | low | still on master | yes | deep |
| HV-8 | recalculate proxy connection and topic stats periodically | real | low | fixed, same way | backport | deep |
| HV-9 | emit valid Prometheus labels for system metrics with a cluster label | real (benchmark) | low | fixed, same way | no | tier1 |
| HV-10 | return the updated value when MetadataCache retries after a bad version | real | low | code removed | no | tier1 |
| HV-11 | reject reader key hash range end of 65536 | unreachable | negligible | still on master | no | deep |
| HV-12 | reject unknown min_available failover policy params | real | negligible | still on master | yes | deep |
| HV-13 | use the proxy address as destination of the generated PROXY header | real | low | fixed, same way | no | tier1 |
| HV-14 | treat MetadataStoreCacheLoader operation timeout as milliseconds | real | low | fixed, same way | no | tier1 |
| HV-15 | honor jittered maximum rollover time when checking if ledger is full | real | low | still on master | yes | deep |
| HV-16 | add moved bundle load to least loaded broker in DeviationShedder | unreachable | negligible | code removed | no | deep |
| HV-17 | remove all occurrences in GrowablePriorityLongPairQueue.remove(long, long) | unreachable | negligible | still on master | no | deep |
| HV-18 | restore heap order after removing a non-root element in GrowablePriorityLongPairQueue | unreachable | negligible | still on master | no | deep |
| HV-19 | reject NAR entries that resolve outside the extraction directory | real | high | fixed, differently | no | tier1 |
| HV-20 | abort the transaction when commit fails because an op failed | real | low | fixed, differently | no | tier1 |
| HV-21 | download the package by URL when updating a function from a package URL | real | low | fixed, differently | no | tier1 |
| HV-22 | keep the offload info of the last ledger when reopening a managed ledger | real | high | fixed, differently | backport | deep |
| HV-23 | open function state tables in the request's state namespace | real | medium | code removed | no | deep |
| HV-24 | register the namespace with the new resource group when it is switched | real | low | still on master | yes | deep |
| HV-25 | fix NPEs with thread-local publish producers in ContextImpl | real | medium | code removed | no | tier1 |
| HV-26 | forward onFilter to NAR-loaded broker interceptors | real | low | fixed, differently | no | tier1 |
| HV-27 | keep outputSchemaType from the function config file when -st is not given | real | medium | still on master | yes | deep |
| HV-28 | keep maxMessageRetries from the sink config file when --max-redeliver-count is not given | real | medium | still on master | yes | deep |
| HV-29 | use the resolved sink archive to detect package URLs in sinks create/update | real | low | still on master | yes | deep |
| HV-30 | support py and go package URLs in functions update | real | low | fixed, same way | no | tier1 |
| HV-31 | keep forwardSourceMessageProperty from the function config file | real | low | still on master | yes | deep |
| HV-32 | check every line for the PEM header when loading a private key | real | low | fixed, same way | backport | deep |
| HV-33 | honor the managedLedgerDataReadPriority broker setting for offload policies | real (benchmark) | low | fixed, same way | no | tier1 |
| HV-34 | use the metadata store operation timeout for namespace policy authorization | real | medium | fixed, differently | no | tier1 |
| HV-35 | use one hour in milliseconds as the offload retry backoff cap | real | low | fixed, same way | no | tier1 |
| HV-36 | return the permits of messages cleared on transaction abort | real | medium | code removed | no | deep |
| HV-37 | initialize the topics client in persistent stats | real | negligible | fixed, same way | no | tier1 |
| HV-38 | release entries the streaming entry reader drops | real | low | code removed | no | tier1 |
| HV-39 | load every certificate of PEM files for auto-refresh TLS | real | medium | fixed, differently | no | tier1 |
| HV-40 | use the default trust store for a blank auto-refresh trust path | real | low | fixed, differently | no | tier1 |
| HV-41 | report sink and source exception counts in the instance status | real | low | still on master | yes | deep |
| HV-42 | call the backlog-quota-check endpoint from the admin client | real | low | fixed, differently | no | tier1 |
| HV-43 | release the pending write op of rejected transactional publishes | real | medium | fixed, same way | no | deep |
| HV-44 | keep the cursor heap ordered when removing a cursor | real | high | fixed, same way | backport | deep |
| HV-45 | drop transactional messages that fail the publish checks | real | low | fixed, same way | no | tier1 |
| HV-46 | stop function runtime options from mutating the worker defaults | real | medium | fixed, same way | yes | deep |
| HV-47 | read the requested scope when setting max unacked messages per consumer | real | medium | code removed | no | tier1 |
| HV-48 | recover batch index acks persisted in the cursor metadata | real | low | fixed, same way | no | tier1 |
| HV-49 | keep metadataStoreUrl from the config file when no CLI flag is given | real | medium | fixed, same way | no | deep |
| HV-50 | balance the topic usage count when a subscribe fails | real | medium | still on master | yes | deep |
| HV-51 | propagate produced partition stats failures in transaction metadata | real | low | fixed, same way | no | tier1 |
| HV-52 | respond to forced tenant deletion only once it completes | real | low | code removed | no | tier1 |
| HV-53 | give each message unpacked from a batch its own properties | real | low | still on master | yes | deep |
| HV-54 | use the default image when no image is configured for the runtime | real | low | fixed, differently | yes | deep |
| HV-55 | apply retry and dead letter settings on sink update | real | low | still on master | yes | deep |
| HV-56 | apply the function batchBuilder setting to its producer | real (benchmark) | low | fixed, same way | no | tier1 |
| HV-57 | keep input consumer properties when converting function details back | real | low | fixed, same way | no | tier1 |
| HV-58 | choose broker connection TLS type from brokerClientTlsEnabledWithKeyStore | real | low | code removed | no | tier1 |
| HV-60 | return the customized StatefulSet from createStatefulSet | real | low | still on master | yes | deep |
| HV-61 | fail transaction commits on a closed pending ack handle | real | low | still on master | yes | deep |
| HV-62 | report dropped messages, not drop events, in producer msgDropRate | real | low | fixed, same way | yes | deep |
| HV-63 | end the cursor ledger open op when the open completes | real | low | still on master | yes | deep |
| HV-65 | return 422 for invalid schema data on schema upload | real | low | code removed | no | tier1 |
| HV-66 | delete from metadata when a pending open fails in asyncDelete | real | low | fixed, differently | no | tier1 |
| HV-67 | fail managed ledger deletion when a cursor ledger delete fails | real | low | fixed, same way | no | tier1 |
| HV-68 | delete the pending ack ledger of subscriptions with encoded names | real | low | fixed, differently | backport | deep |
| HV-69 | parse customSchemaInputs as ConsumerConfig JSON on function update | real | low | still on master | yes | deep |
| HV-70 | wait for subscription permission revocation before responding | real | low | fixed, differently | no | tier1 |
| HV-71 | carry sink input schemaProperties through SinkConfigUtils conversions | real | low | fixed, same way | no | deep |
| HV-72 | complete a read operation once when auto-skipping a non-recoverable ledger | real | low | fixed, same way | backport | deep |
| HV-73 | read at most the requested number of entries from the compacted ledger | real | low | fixed, same way | no | tier1 |
| HV-74 | stop getTenantAdmin after rejecting a non-super-user | real | low | fixed, differently | no | deep |
| HV-75 | convert KEY_VALUE schema payloads in compatibility and version lookups | real | low | fixed, same way | no | tier1 |
| HV-76 | honor the replicated flag when creating a subscription on a partitioned topic | real | low | fixed, same way | no | tier1 |
| HV-77 | stop function updates from mutating the existing config's input specs | real | low | still on master | yes | deep |
| HV-78 | don't fail an uninitialized read op when the read position is past the last ledger | real (benchmark) | low | fixed, same way | no | tier1 |
| HV-79 | report the topic-level message drop rate of non-persistent topics | real | low | still on master | yes | deep |
| HV-80 | keep the throttled connections gauge from going negative | real | low | code removed | no | tier1 |
| HV-81 | release the buffer used to encode key/value schema data | real | negligible | fixed, same way | no | tier1 |
| HV-82 | release memory, permits and payload when an oversized batch is dropped | real | medium | fixed, differently | no | tier1 |
| HV-83 | drop stale-epoch messages in multi-topic receiveAsync | real | medium | fixed, differently | no | deep |
