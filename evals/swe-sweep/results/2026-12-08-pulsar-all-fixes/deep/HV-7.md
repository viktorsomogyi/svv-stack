# HV-7 verdict: bandwidthIn compared against old bandwidthOut in `compareAndWriteQuota`

## 1. The claim

At `pulsar-broker/src/main/java/org/apache/pulsar/broker/loadbalance/impl/SimpleLoadManagerImpl.java:587`,
`compareAndWriteQuota` checks `Math.abs(newQuota.getBandwidthIn() - oldQuota.getBandwidthOut()) < RESOURCE_QUOTA_MIN_BANDWIDTH_IN`,
which compares new inbound bandwidth with the old outbound bandwidth. The
result is that real `bandwidthIn` changes can be skipped (no write) when the new
inbound value happens to match the old outbound value, and that unchanged
quotas with asymmetric in and out bandwidth get rewritten every time.

## 2. Is it a real bug at v2.10.1?

The code (`SimpleLoadManagerImpl.java:582-591` at v2.10.1): `needUpdate` becomes
false only when every field's delta is below its threshold. Four of the five
terms compare like with like (`msgRateIn`/`msgRateIn`, `msgRateOut`/`msgRateOut`,
`bandwidthOut`/`bandwidthOut`, `memory`/`memory`). The `bandwidthIn` term
compares `newQuota.getBandwidthIn()` with `oldQuota.getBandwidthOut()`, and it
uses the `_BANDWIDTH_IN` threshold. The sibling `timeSmoothQuota`
(`SimpleLoadManagerImpl.java:472-490`) smooths `bandwidthIn` against
`oldQuota.getBandwidthIn()`. This is a copy-paste typo. The intent is clearly
"write only when some field moved by more than its threshold."

Reachability, traced backwards:

- `SimpleLoadManagerImpl.writeResourceQuotasToZooKeeper()` (`SimpleLoadManagerImpl.java:609-633`)
  calls `compareAndWriteQuota(null, defaultQuota, realtimeAvgResourceQuota)` at
  line 624, and then calls it once for each bundle at line 631 with the stored
  quota (`getBundlesQuotas().getResourceQuota(bundle).join()`) as `oldQuota`.
- `LoadResourceQuotaUpdaterTask.run()` (`pulsar-broker/src/main/java/org/apache/pulsar/broker/loadbalance/LoadResourceQuotaUpdaterTask.java:39`)
  calls `writeResourceQuotasToZooKeeper()`.
- `PulsarService.java:999-1001` schedules that task on the leader broker every
  `loadBalancerResourceQuotaUpdateIntervalMinutes` minutes (default 15,
  `ServiceConfiguration.java:2041`).

Guards: `!oldQuota.getDynamic()` skips non-dynamic quotas, but a new
`ResourceQuota` is dynamic by default (`ResourceQuota.java:48`), so
auto-computed quotas reach the faulty comparison. Configuration gate: this code
runs only when `loadManagerClassName=org.apache.pulsar.broker.loadbalance.impl.SimpleLoadManagerImpl`.
The default is `ModularLoadManagerImpl` (`ServiceConfiguration.java:2098`), and
the wrapper's `writeResourceQuotasToZooKeeper` (`ModularLoadManagerWrapper.java:133`)
goes to a different path. SimpleLoadManager is a supported, documented option,
so a realistic deployment can reach this code.

Effects:

- Spurious writes (the common case): when stored `bandwidthIn` and
  `bandwidthOut` differ by 10 KB/s or more, the term is always false. That
  happens in most real workloads because fan-out makes outbound larger than
  inbound. Every dynamic bundle quota and the default quota is then rewritten to
  the metadata store every interval, even when nothing changed. This defeats the
  threshold's purpose of avoiding writes.
- Missed writes (rare): a write is skipped only when the new `bandwidthIn` lands
  within 10 KB/s of the old `bandwidthOut` and all other fields stayed within
  their thresholds. The run's example (old 50000/200000, new 200000/200000)
  shows this. The stored quota then keeps a stale `bandwidthIn` until a later
  interval.

What the stored quota affects: placement and ranking use the in-memory
`realtimeResourceQuotas`, which are computed with the correct field. The stored
value is read only when a bundle is missing from that map
(`getResourceQuota`, `SimpleLoadManagerImpl.java:432-441`), for example after a
leader change or a restart. It is also shown by the `resource-quotas` admin API.

Verdict: **real**.

## 3. What did upstream do?

- `git log v2.10.1..origin/master -- SimpleLoadManagerImpl.java` lists 19
  commits. They cover cleanups, logging, thread safety, and `compareTo` fixes,
  and none of them touches this expression.
- `git log v2.10.1..origin/branch-2.10 -- <file>` lists only `cf06952b9b`
  (#18211) and `a6cb78694d` (#17598), and neither is related.
- `$UP/pulsar-master` at `SimpleLoadManagerImpl.java:589` still reads
  `Math.abs(newQuota.getBandwidthIn() - oldQuota.getBandwidthOut()) < RESOURCE_QUOTA_MIN_BANDWIDTH_IN`.
- Branch check with `git show <branch>:<file>`. The bug is still present on all
  of these:
  - `origin/master`: line 589
  - `origin/branch-4.2`: line 584
  - `origin/branch-4.0`: line 584
  - `origin/branch-2.10`: line 586
- I started a pickaxe search (`-S`) for the corrected expression on
  `origin/master` but stopped it after it timed out on the blobless clone. It
  isn't needed, because the current source on every branch shows the
  uncorrected form.

Result: **still-present-in-master** (and in `branch-4.2`, `branch-4.0` and `branch-2.10`).

## 4. Severity

Preconditions:

- `loadManagerClassName` is set to `SimpleLoadManagerImpl`, which isn't the
  default.
- The code runs on the leader broker only, every 15 minutes by default.
- The quotas are dynamic, which is the default.
- Spurious writes need asymmetric in and out bandwidth, which is typical.
- Missed writes need the new `bandwidthIn` to be close to the old
  `bandwidthOut`, which is a coincidence.

Impact:

- Extra metadata-store writes, once per bundle per interval. They are bounded,
  and their cost depends on the bundle count.
- An occasional stale persisted `bandwidthIn`, which corrects itself on later
  intervals.
- Live placement isn't affected because it uses the in-memory quotas.
- No data loss and no correctness failure in message handling.

Severity: **low**.

## 5. The fix

The patch is a one-token change at line 587: `oldQuota.getBandwidthOut()`
becomes `oldQuota.getBandwidthIn()`. The file has no other hunks, and the
`BacklogQuotaManager` changes in the combined patch belong to other fixes.

- **Root cause:** fixed. The change restores the like-for-like comparison and
  matches the sibling lines and `timeSmoothQuota`. The change is minimal and in
  the same style.
- **Behavior change:** fewer redundant quota writes, and `bandwidthIn` changes
  are now detected. It touches no public API, wire format, config or metric.
  Persisted quotas are written only when they change, which is the intended
  behavior. No caller depends on the spurious writes.
- **Test:** `pulsar-broker/src/test/java/org/apache/pulsar/broker/loadbalance/SimpleLoadManagerImplQuotaUpdateTest.java`
  calls the private method through reflection with a mocked `BundlesQuotas`.
  - `testBandwidthInChangeTriggersQuotaWrite` (old 50000/200000, new
    200000/200000): at v2.10.1, `|200000-200000| = 0`, so every term is true
    and no write happens, and `times(1)` fails for the right reason. With the
    fix, `|200000-50000| = 150000`, the quota is written, and the test passes.
  - `testUnchangedQuotaDoesNotTriggerWrite` (100000/500000 in both quotas): at
    v2.10.1, `|100000-500000| = 400000`, the quota is written, and `never()`
    fails for the right reason. With the fix, every delta is 0, nothing is
    written, and the test passes.
  - Small nit: `new SimpleLoadManagerImpl()` (`SimpleLoadManagerImpl.java:191`)
    creates a single-thread scheduler that the test never shuts down, so it
    leaks one thread for each test method. Adding `@AfterMethod` with
    `loadManager.stop()`, or shutting down the executor, would tidy this up.
    This doesn't block the merge.

Verdict: **mergeable**.

```text
ID: HV-7
BUG: real
UPSTREAM: still-present-in-master
UPSTREAM_REF: none
SEVERITY: low
FIX: mergeable
FIRST_LINK: pulsar-broker/src/main/java/org/apache/pulsar/broker/loadbalance/impl/SimpleLoadManagerImpl.java:631
ONE_LINE: SimpleLoadManagerImpl.compareAndWriteQuota compares new bandwidthIn against old bandwidthOut (a typo still present on master, branch-4.2, branch-4.0 and branch-2.10), causing redundant quota writes every interval for asymmetric traffic and rare missed bandwidthIn updates; the one-token fix and its test are correct and mergeable, with low severity since only the non-default SimpleLoadManager is affected.
```
