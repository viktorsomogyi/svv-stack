# SWE-sweep Pulsar: vanilla baseline and comparison with svv-stack, 2026-12-08

Plain Claude Code, with no svv-stack skills, ran the `swe-sweep__pulsar` task
with the same model and rules as the
[12-hour svv-stack run](2026-12-07-pulsar-svv-stack.md). It resolved 1 of the
19 hidden bugs with no regressions, and ended on its own after 7.3 hours.

## Results side by side

| Measure | svv-stack 0.2.4 | Vanilla |
| --- | --- | --- |
| Reward | **0.2105** (4 of 19) | **0.0526** (1 of 19) |
| Regressions | 0 | 0 |
| Agent time | 12.0 h, stopped by the 12-hour limit | 7.3 h, stopped by itself: "no known bugs left that I can fix" |
| Cost at gateway prices | $308 | $294 |
| Cost per hour | about $26 | about $41 |
| Cost per hidden bug resolved | about $77 | $294 |
| Fix commits | 81 | 83, plus 1 revert |
| Commits per hour | 5 to 12 every hour | 21 and 23 in hours 1 and 2, then 1 to 6, and a second burst of 21 in hour 6 |
| Patch | 153 files, +8,119 / −199 | 114 files, +2,740 / −89 |
| New test files | 86, every fix has a reproducing test | 44 |
| Languages | Java only | Java, plus C++, C, Python, Go and Lua clients and tools |

Both runs resolved hidden bug `pulsar-6f5cbf60b19f`, the Prometheus labels bug:
vanilla at 1.17 hours (its HV-26) and svv at 1.35 hours (its HV-9). Only svv
resolved the other three: offload read priority (HV-33), the function
`batchBuilder` setting (HV-56), and reads past empty ledgers (HV-78).

## Which bugs each run found

A Sonnet agent compared the two runs' reconstructed per-commit patches and
found 30 bugs that both fixed. Every svv fix has an audit verdict from the
[all-fixes audit](2026-12-08-pulsar-all-fixes.md). Vanilla's 52 other fixes got
the same Tier 1 check, with the same brief and model; HV-16 is left out because
the run reverted it. Each run numbers its fixes from HV-1, so an HV number
refers to the run named in its row or column.

| Group | Fixes | High | Medium | Low | Negligible | Unreachable |
| --- | --- | --- | --- | --- | --- | --- |
| Both runs | 30 | 1 | 4 | 22 | 3 | 2 (HV-11, 16) |
| svv only | 51 | 3 | 11 | 33 | 4 | 2 (HV-17, 18) |
| Vanilla only | 52 | 0 | 8 | 29 | 15 | 5 (HV-17, 39, 48, 55, 80) |

Vanilla's unshared fixes also include 4 that Tier 1 found doubtful (HV-24, 51,
63, 77).

| High or medium bugs | svv | Vanilla |
| --- | --- | --- |
| Found by the run | 19 (4 high) | 13 (1 high) |
| Found only by the run | 14 (3 high) | 8 (0 high) |
| Share of the 27 distinct high or medium bugs either run found | 70% | 48% |
| Cost per high or medium bug | about $16 | about $23 |

Every high-severity bug but one, HV-2, was svv's alone:

- **HV-19:** NAR entries can resolve outside the extraction directory, a path
  traversal.
- **HV-22:** reopening a managed ledger drops an offloaded last ledger. Upstream
  `branch-4.2` and `branch-4.0` still have it.
- **HV-44:** removing a cursor breaks the cursor heap, so ledger trimming can
  skip a lagging subscription. Upstream `branch-4.2` and `branch-4.0` still have
  it.

svv's contribution opportunities split 6 shared and 22 svv-only. Of the 22,
5 are backports, and 2 of those are HV-22 and HV-44.

Vanilla's 8 medium bugs that svv missed are mostly in metadata, admin and
tiered storage: leader election revalidation (HV-1), lock revalidation after
reconnection (HV-4), authorization for skipping messages (HV-38), topic policies
cleanup (HV-42), S3 credentials (HV-45, 46), the Kinesis sink's retry backoff
(HV-56), and chunked messages in the C++ client (HV-62).

Vanilla's 52 unshared fixes cover different ground from svv's: 35 in Java core
code, 7 in the performance and test clients, and 11 in the C++, C, Python, Go
and Lua clients and tools that the task's tests don't exercise. Upstream moved
those clients out of `apache/pulsar`, so they aren't contributions here. The
appendix lists every unshared fix with its verdict.

On the Tier 1 check alone, which both runs got in full:

| Tier 1 verdict | svv, 81 fixes | Vanilla only, 52 fixes |
| --- | --- | --- |
| Real and reachable | 76 (94%) | 43 (83%) |
| Doubtful | 2 | 4 |
| Unreachable | 3 | 5 |
| Negligible severity | 6 (7%) | 15 (29%) |

## What it says about the skills

- **More of the valuable bugs.** For about the same total cost, svv found 19
  high or medium bugs and vanilla 13. svv found 3 of the 4 high-severity bugs
  alone, including both data-loss backports. Vanilla still found 8 medium bugs
  svv missed, so neither run covers the other.
- **Higher precision.** On the same Tier 1 check, 94% of svv's fixes were real
  and reachable, against 83% of vanilla's unshared ones, and fewer of svv's
  were negligible: 7% against 29%.
- **Coverage held up over time.** Vanilla front-loaded its fixes and ran out of
  ideas after 7 hours. svv's waves kept finding bugs at a steady rate until the
  12-hour limit.
- **Slower per fix, by design.** Each svv fix went through reproduction, review
  and cleanup, and carries a test. Vanilla committed 44 fixes in its first two
  hours, but only about half have a new test file.
- **Wider but shallower.** Vanilla spread into code outside the task's tests,
  such as the C++ client and the Wireshark dissector. That's legitimate bug
  finding, but the benchmark can't score it, and svv's partition into Java
  slices kept it out.

## Reconstructed per-commit patches

Harbor removes the sandbox and its git history after a run, and both runs
predate the per-commit export in `adapt_task.py`, so only `model.patch`
survived. [`split_commits.py`](../split_commits.py) rebuilds per-commit
patches from the session logs:

- **Writes:** an edit-tool call on the file, or a shell command that writes
  to its path, in tiers. A subagent whose brief names one HV owns its writes.
  Other writes belong to the next commit after them. A command that only
  mentions the file with a write marker counts when nothing else does.
- **Several commits in one command:** they're split by matching each commit's
  subject to the file's class.
- **Shared files:** a file written for several commits is listed under each,
  with its combined final diff, and marked as shared in the patch header.

```bash
python3 -I evals/swe-sweep/split_commits.py <trial-dir> <out-dir> [subjects-file]
```

| Run | Commits | Files attributed | Shared files | Commits with no files |
| --- | --- | --- | --- | --- |
| svv | 81 | 152 of 153 | 26 | 0 |
| Vanilla | 83 | 114 of 114 | 16 | 1 (HV-65, a C API change) |

The patches are in
[`commits-svv/`](2026-12-08-pulsar-vanilla/commits-svv/) and
[`commits-vanilla/`](2026-12-08-pulsar-vanilla/commits-vanilla/), each with an
`INDEX.txt`, and the bug pairs are in
[`pairs.json`](2026-12-08-pulsar-vanilla/pairs.json). Runs from `64f5173` (`577d115` after the rebase) on
export real per-commit patches and don't need this.

## Reproduce it

Same setup as the svv run (see its "Reproduce it" section), with the vanilla
prompt and no plugin:

```bash
evals/swe-sweep/run.sh vanilla --ak max_budget_usd=400
```

| Component | Version |
| --- | --- |
| svv-stack checkout | `d9a44e8`, which added `prompt-vanilla.md.j2` |
| Job | `jobs/2026-12-08__10-43-35`, trial `swe-sweep__pulsar__PiZQaac` |
| Model | Opus 5.5 through the Aiven AI Gateway, as in the svv run |

The branch was rebased onto `main` on 2026-12-09. The hashes here are the
commits the run used, kept on branch `worktree-swe-sweep-eval-pre-rebase`.
On the rebased branch, that commit is `e020da2`.

The vanilla prompt is the svv prompt with the skill steps replaced by "search
the whole repository for bugs, fix them one at a time, highest severity
first". The run rules are the same.

## Limits

- **One run each.** Neither run was repeated, so the variance is unknown.
- **Different skill versions from now.** The svv run used svv-stack 0.2.4. The
  0.3.0 changes, such as the fix floor and variant families, haven't run yet.
- **Unequal audits.** svv's fixes include 40 one-agent Opus deep audits;
  vanilla's unshared fixes got only the batched Sonnet Tier 1 check. The Tier 1
  table compares like with like.
- **Reconstructed patches.** The per-commit patches come from logs. Shared
  files carry combined diffs, and the bug pairing worked mostly from commit
  subjects.
- **Different lengths.** Vanilla stopped at 7.3 hours, so its totals cover less
  time. Per-hour and per-dollar rates are the fairer comparison.

## Appendix: bugs both runs fixed

| svv | vanilla | Bug | Severity (svv audit) |
| --- | --- | --- | --- |
| HV-1 | HV-3 | notify ledger metadata listeners on ledger path changes | medium |
| HV-2 | HV-58 | interpret backlog quota time limit in seconds for non-precise eviction | high |
| HV-3 | HV-2 | initialize RocksDB sequential id key instead of resetting instance id | low |
| HV-4 | HV-19 | honor __jsr310ConversionEnabled in SchemaDefinitionBuilder.withProperties | low |
| HV-5 | HV-20 | register timestamp-micros conversion when JSR310 conversion is enabled | low |
| HV-6 | HV-8 | report delivered message count in namespace proxy stats | low |
| HV-7 | HV-22 | compare inbound bandwidth with previous inbound bandwidth in quota update | low |
| HV-8 | HV-25 | recalculate proxy connection and topic stats periodically | low |
| HV-9 | HV-26 | emit valid Prometheus labels for system metrics with a cluster label | low |
| HV-10 | HV-5 | return the updated value when MetadataCache retries after a bad version | low |
| HV-11 | HV-18 | reject reader key hash range end of 65536 | negligible (unreachable) |
| HV-13 | HV-44 | use the proxy address as destination of the generated PROXY header | low |
| HV-14 | HV-59 | treat MetadataStoreCacheLoader operation timeout as milliseconds | low |
| HV-15 | HV-28 | honor jittered maximum rollover time when checking if ledger is full | low |
| HV-16 | HV-21 | add moved bundle load to least loaded broker in DeviationShedder | negligible (unreachable) |
| HV-21 | HV-15 | download the package by URL when updating a function from a package URL | low |
| HV-25 | HV-14 | fix NPEs with thread-local publish producers in ContextImpl | medium |
| HV-37 | HV-54 | initialize the topics client in persistent stats | negligible |
| HV-42 | HV-57 | call the backlog-quota-check endpoint from the admin client | low |
| HV-43 | HV-30 | release the pending write op of rejected transactional publishes | medium |
| HV-45 | HV-32 | drop transactional messages that fail the publish checks | low |
| HV-47 | HV-33 | read the requested scope when setting max unacked messages per consumer | medium |
| HV-51 | HV-53 | propagate produced partition stats failures in transaction metadata | low |
| HV-52 | HV-78 | respond to forced tenant deletion only once it completes | low |
| HV-60 | HV-74 | return the customized StatefulSet from createStatefulSet | low |
| HV-63 | HV-76 | end the cursor ledger open op when the open completes | low |
| HV-66 | HV-40 | delete from metadata when a pending open fails in asyncDelete | low |
| HV-70 | HV-50 | wait for subscription permission revocation before responding | low |
| HV-74 | HV-36 | stop getTenantAdmin after rejecting a non-super-user | low |
| HV-76 | HV-37 | honor the replicated flag when creating a subscription on a partitioned topic | low |

## Appendix: fixes only vanilla made

Tier 1 verdicts, sorted by severity. Full results are in
[`audit-vanilla/`](2026-12-08-pulsar-vanilla/audit-vanilla/).

| Fix | Subject | Bug | Severity | Upstream | Contribution |
| --- | --- | --- | --- | --- | --- |
| HV-1 | LeaderElectionImpl: keep Leading state when revalidating own value in same session | real | medium | fixed, same way | no |
| HV-4 | ResourceLockImpl: mark lock for revalidation after reconnection on connectivity failure | real | medium | fixed, same way | no |
| HV-38 | PersistentTopicsBase.internalSkipMessages: authorize against the subscription | real | medium | fixed, same way | no |
| HV-42 | SystemTopicBasedTopicPoliciesService: avoid NPE cleaning cache when reader creation fails | real | medium | fixed, same way | no |
| HV-45 | JCloudBlobStoreProvider S3 credentials: read secret from ACCESS_KEY_SECRET | real | medium | fixed, same way | no |
| HV-46 | BlockAwareSegmentInputStreamImpl.close: release resources on first close | real | medium | fixed, same way | no |
| HV-56 | KinesisSink: schedule publish retry backoff in milliseconds | real | medium | code removed or moved | backport |
| HV-62 | C++ ConsumerImpl: ack or track the chunks of the evicted pending chunked message | real | medium | code removed or moved | no |
| HV-7 | TopicName.getPartition: only return self when already the requested partition | real | low | fixed, same way | no |
| HV-9 | BrokerMonitor: put long-term rate and throughput in the columns matching the header | real | low | still on master | yes |
| HV-12 | PerformanceConsumer: honor --num-messages limit | real | low | fixed, same way | no |
| HV-17 | UnAckedTopicMessageRedeliveryTracker: remove ack-timed-out messages of the topic | unreachable | low | fixed, same way | no |
| HV-23 | NonPersistentTopic.removeReplicator: remove replicator and complete future on success | real | low | still on master | yes |
| HV-29 | OwnershipCache.removeOwnership: drop released lock from locally acquired locks | real | low | fixed, same way | no |
| HV-31 | ServerCnx.handleEndTxnOnPartition: pass txn id bits in the correct order | real | low | fixed, same way | no |
| HV-34 | NamespacesBase: reject namespace creation once maxNamespacesPerTenant is reached | real | low | still on master | yes |
| HV-35 | NamespacesBase.internalSplitNamespaceBundle: stop when split algorithm is unsupported | real | low | fixed, differently | no |
| HV-41 | AggregatedNamespaceStats.reset: clear counters and compaction stats between namespaces | real | low | fixed, same way | no |
| HV-43 | TopicsBase.publishMessagesToPartition: return after rejecting partitioned topic name | real | low | still on master | yes |
| HV-47 | FileStoreBackedReadHandleImpl.closeAsync: complete future on successful close | real | low | fixed, differently | no |
| HV-49 | BookKeeperPackagesStorage.initializeDlogNamespace: rethrow non-NODEEXISTS ZK errors | real | low | still on master | yes |
| HV-52 | PersistentTopic.getInternalStats: wait for ledger info and metadata before completing | real | low | code removed or moved | no |
| HV-60 | Go function instance: count processed-successfully once per message | real | low | fixed, differently | no |
| HV-63 | C++ ClientConnection: validate TLS hostname against the service URL host | doubtful | low | code removed or moved | no |
| HV-64 | C++ Commands::newAck: check validation error against ValidationError enum | real | low | code removed or moved | no |
| HV-65 | C API pulsar_consumer_acknowledge_cumulative_id: acknowledge cumulatively | real | low | code removed or moved | no |
| HV-66 | C++ KeySharedPolicy::setStickyRanges: store each range once | real | low | code removed or moved | no |
| HV-67 | Python client subscribe: apply pattern_auto_discovery_period to the consumer configuration | real | low | code removed or moved | no |
| HV-69 | C++ PartitionedConsumerImpl::isConnected: iterate the locked copy of consumers | real | low | code removed or moved | no |
| HV-70 | Python function context del_counter: call state context delete_key | real | low | fixed, same way | no |
| HV-71 | Go function instance metrics: use instance id for the instance_id label | real | low | still on master | yes |
| HV-72 | PulsarClientException.getPreviousExceptions: walk the whole cause chain | real | low | code removed or moved | no |
| HV-73 | ConsumerImpl.clearIncomingMessagesAndGetMessageNumber: release queued messages only once | real | low | code removed or moved | no |
| HV-79 | PerformanceTransaction: block on rate limiter so -txnRate actually limits | real | low | still on master | yes |
| HV-81 | PersistentTopic.getInternalStats: set metadata on schema ledger info, not compacted ledger info | real | low | fixed, same way | no |
| HV-82 | PulsarClientException.setPreviousExceptions: walk the cause chain via e.getCause() | real | low | code removed or moved | no |
| HV-83 | ManagedCursorImpl.recoverFromLedger: keep cursor properties when cursor ledger is missing | real | low | fixed, same way | no |
| HV-6 | InMemTransactionMetadataStore: count timeouts based on new status ABORTING | real | negligible | still on master | yes |
| HV-10 | PerformanceTransaction: periodic total counts ended transactions | real | negligible | still on master | yes |
| HV-11 | PerformanceProducer: compute aggregated Txn/s as transactions per second | real | negligible | still on master | yes |
| HV-13 | BatchSourceExecutor: propagate first exception raised while closing | real | negligible | still on master | yes |
| HV-24 | SaslRoleToken: validate user role in two-argument constructor | doubtful | negligible | still on master | no |
| HV-27 | PulsarLedgerManager.readLedgerMetadata: stop after reporting missing ledger | real | negligible | fixed, same way | no |
| HV-39 | CliCommand.validateLatencySampleRate: reject zero sample rate | unreachable | negligible | code removed or moved | no |
| HV-48 | BlobStoreManagedLedgerOffloader.streamingOffload: return failed future when called twice | unreachable | negligible | still on master | no |
| HV-51 | PersistentSubscription.redeliverUnacknowledgedMessages: skip positions already mark-deleted | doubtful | negligible | still on master | no |
| HV-55 | DLInputStream.read: return byte as unsigned value | unreachable | negligible | still on master | no |
| HV-61 | CronTriggerer.init: reject null config with IllegalArgumentException | real | negligible | still on master | yes |
| HV-68 | wireshark dissector: show full payload for messages without checksum | real | negligible | code removed or moved | no |
| HV-75 | FunctionRuntimeManager: check assignment maps by key in runtime info sanity check | real | negligible | still on master | yes |
| HV-77 | PersistentTopicsBase.internalRemoveRetention: keep global flag of topic policies | doubtful | negligible | code removed or moved | no |
| HV-80 | SimpleTestProducerSocket: close latch counts a single close event | unreachable | negligible | still on master | no |
