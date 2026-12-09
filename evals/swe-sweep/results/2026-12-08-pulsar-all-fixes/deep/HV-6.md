# HV-6 verdict: report delivered message count in namespace proxy stats

## 1. The claim

At `pulsar-websocket/src/main/java/org/apache/pulsar/websocket/stats/ProxyStats.java:94`,
`generate()` adds `handler.getAndResetNumMsgsAcked()` to `numberOfMsgDelivered`
when it should call `getAndResetNumMsgsDelivered()`. As a result,
`ns_msg_deliver_rate` reports the ack count. Line 96 then reads the ack counter
again right after it was reset, so `ns_msg_ack_rate` is close to 0.

## 2. Is it a real bug at `v2.10.1`?

I read the code myself.

- `ConsumerHandler` keeps three separate `LongAdder`s: `numMsgsDelivered`,
  `numBytesDelivered` and `numMsgsAcked` (`ConsumerHandler.java:81-83`).
  `updateDeliverMsgStat` increments `numMsgsDelivered`
  (`ConsumerHandler.java:393-397`, called from `ConsumerHandler.java:185` for
  each message pushed to the WebSocket client). The ack callbacks increment
  `numMsgsAcked` (`ConsumerHandler.java:302,304`).
  `getAndResetNumMsgsDelivered()` (`:377`), `getAndResetNumBytesDelivered()`
  (`:381`) and `getAndResetNumMsgsAcked()` (`:385`) each call `sumThenReset()`.
- `ProxyStats.java:94` calls `getAndResetNumMsgsAcked()` for "delivered", and
  `:96` calls it again for "acked". Because the first call reset the adder,
  the second call returns only the acks that arrived in the few nanoseconds
  between the two calls, which is about 0.
- In the main sources, nothing calls `ConsumerHandler.getAndResetNumMsgsDelivered()`.
  The only other match is the separate `ReaderHandler` method. So
  `numMsgsDelivered` grows without limit and is never reported.
- Reachability: `WebSocketService.java:97` builds `new ProxyStats(this)`. The
  `ProxyStats` constructor (`ProxyStats.java:57-58`) schedules `generate()`
  every 60 s by default, with no flag to turn it off.
  `WebSocketProxyStatsBase.java:41` (`internalGetMetrics`) returns
  `getProxyStats().getMetrics()` through the `/admin/v2/proxy-stats/metrics`
  REST endpoint (`WebSocketProxyStatsV2.java:44`). Any WebSocket proxy that has
  consumers and is scraped through this endpoint is affected.
- Intended behavior: the metric names (`ns_msg_deliver_rate`,
  `ns_byte_deliver_rate`, `ns_msg_ack_rate` at `ProxyStats.java:154-156`), the
  field names, and the existence of a separate unused delivered counter all show
  that "delivered" should count delivered messages. The bytes metric on line 95
  already uses the matching delivered counter. The code has been written this
  way since it was added (blame: `b2e350a0772`, 2017-05-12), so it is a typo,
  not a design choice.

Verdict: `real`.

## 3. What did upstream do?

- `origin/master`: `git log v2.10.1..origin/master -- ProxyStats.java` lists only
  unrelated commits: `1d10dff757` (#14663), `7eeeba1481` (#15692), `82237d3684`
  (#18177), `9012422bcb` (#23329) and `40edde7dcd` (#25511, the slog logging
  conversion). `$UP/pulsar-master/.../ProxyStats.java:93` still has
  `nsStat.numberOfMsgDelivered += handler.getAndResetNumMsgsAcked();`, and
  line 95 still reads the ack counter a second time.
  `ConsumerHandler.getAndResetNumMsgsDelivered()` still exists at master
  `ConsumerHandler.java:462` and is still unused by `ProxyStats`.
- `origin/branch-2.10`: only `c1417bfbc4` (#15692, JvmMetrics). The bug is still
  present at line 96.
- `origin/branch-4.2`: the bug is still present (line 93, with the same
  unrelated commits as master minus #25511).
- `origin/branch-4.0`: the bug is still present (line 93).

All three of `origin/master`, `origin/branch-4.2` and `origin/branch-4.0` (and
`branch-2.10`) still contain the bug. Verdict: `still-present-in-master`.

## 4. Severity

Preconditions:

- A WebSocket proxy, either standalone or embedded in the broker with
  `webSocketServiceEnabled`, with at least one WebSocket consumer.
- An operator who reads `/admin/v2/proxy-stats/metrics` for
  `ns_msg_deliver_rate` or `ns_msg_ack_rate`.

No timing condition is needed: the bug affects every 60 s cycle.

Impact: two monitoring metrics are wrong. The deliver rate shows the ack rate,
and the ack rate is always about 0. This misleads dashboards and alerts, for
example a "consumers not acking" alert would fire constantly, or a backlog
caused by unacked messages would go unseen. No data path or correctness of
message delivery is affected. The unreported `numMsgsDelivered` `LongAdder`
keeps growing but can't overflow in practice.

Severity: `low`.

## 5. The fix

- Change: line 94 now calls `getAndResetNumMsgsDelivered()`. This is the root
  cause, and fixing it also fixes the double-read on line 96. It is a one-token
  change that matches the style of line 95. It changes no wire format, config,
  or public API. The only behavior change is that the two metrics now mean what
  their names say, which is the intended meaning. Callers aren't affected: the
  method already exists and is public.
- Test (`ProxyStatsTest.testConsumerDeliveredAndAckedStats`, a new file):
  - It mocks `WebSocketService` and a `ConsumerHandler`. `ConsumerHandler` is
    public and not final, and Mockito is a root-pom test dependency already
    used by other websocket tests. The mock handler is backed by `LongAdder`s
    with `sumThenReset()`, so it keeps the real reset semantics, which is the
    key to showing the double-read.
  - It gives the service a real single-thread executor, so the `ProxyStats`
    and `JvmMetrics` constructors can schedule their tasks. The executor is
    shut down in `finally`.
  - It calls `generate()` directly.
  - At `v2.10.1`, delivered is 3 instead of 10 and acked is 0 instead of 3, so
    the first assertion fails for the right reason. With the fix, delivered is
    10, acked is 3 and bytes are 1000, so the test passes.
  - `TopicName.get("persistent://tenant/ns/topic").getNamespace()` is
    `"tenant/ns"`, which matches the filter. `Metrics.put` stores boxed `Long`
    values, so `assertEquals(Object, 10L)` compares correctly.
  - `JvmMetrics.generate()` runs for real but is harmless.
- Not covered, and outside this bug's scope: `ReaderHandler` delivery stats are
  never added to `ProxyStats` at all, because `generate()` iterates only
  `getConsumers()`.

Verdict: `mergeable`.

```text
ID: HV-6
BUG: real
UPSTREAM: still-present-in-master
UPSTREAM_REF: none
SEVERITY: low
FIX: mergeable
FIRST_LINK: pulsar-websocket/src/main/java/org/apache/pulsar/websocket/stats/ProxyStats.java:58
ONE_LINE: The WebSocket proxy's ProxyStats.generate() reads the ack counter twice instead of the delivered counter, so ns_msg_deliver_rate reports acks and ns_msg_ack_rate is about 0; this has been so since 2017, is still present on master, branch-4.2, branch-4.0 and branch-2.10, and the run's one-token fix plus its mock-based test is correct.
```
