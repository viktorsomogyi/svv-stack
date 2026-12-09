# HV-62 verdict: producer `msgDropRate` counts drop events, not dropped messages

## 1. The claim

At `v2.10.1`, `Producer.recordMessageDrop(int batchSize)` records each drop as one
`Rate` event whose value is the batch's message count
(`pulsar-broker/src/main/java/org/apache/pulsar/broker/service/Producer.java:310-313`).
`Producer.updateRates()` then publishes `msgDrop.getRate()`, the events-per-second
figure (`Producer.java:663`), so a dropped batch of N messages counts as 1 in the
publisher's `msgDropRate`.

## 2. Is it a real bug at `v2.10.1`?

**Verdict: real.**

- `Rate.recordEvent(long value)` adds `value` to `valueAdder` and 1 to `countAdder`.
  `calculateRate` sets `rate = count / period` and `valueRate = sum / period`
  (`pulsar-common/src/main/java/org/apache/pulsar/common/stats/Rate.java:44-69`).
  `getRate()` therefore returns drop events per second, and `getValueRate()` returns
  dropped messages per second.
- First real caller:
  `pulsar-broker/src/main/java/org/apache/pulsar/broker/service/ServerCnx.java:1500`.
  In `handleSend`, for a non-persistent topic where
  `nonPersistentPendingMessages > maxNonPersistentPendingMessages`, the broker sends
  a `-1/-1` receipt and calls `producer.recordMessageDrop(send.getNumMessages())`.
  `send.getNumMessages()` is the number of messages in the batch, and batching is on
  by default in the Java client.
- Intended meaning: the admin API javadoc for `NonPersistentPublisherStats.getMsgDropRate()`
  says "broker drops msg if publisher publishes messages more than configured max
  inflight messages per connection", which means a message rate. The other drop
  rates confirm that. The subscription records `msgDrop.recordEvent(totalMsgs)` in
  the dispatchers and reports `getValueRate()`
  (`NonPersistentSubscription.java:468`, `NonPersistentTopic.java:764-765`). The
  replicator records `recordEvent()` with no value and reads `getRate()`
  (`NonPersistentReplicator.java:124,135`), which is also correct. Only the producer
  mixes the value-carrying record with the count-only read.
- Effect: the value propagates into the topic-level `msgDropRate`
  (`NonPersistentTopic.java:839`, `stats.msgDropRate += publisherStats.msgDropRate`),
  so both the publisher and topic admin stats under-report by the average batch size.

## 3. What did upstream do?

**fixed-upstream-same-way**, then regressed by a later rewrite.

- `cea1a9ba9b` "[fix][broker] Fix message drop record in producer stat (#22458)"
  (April 2024) makes the same one-line change, `getRate()` to `getValueRate()` in
  `Producer.updateRates()`. `origin/branch-3.3` has it
  (`Producer.java:819: msgDropRate = msgDrop.getValueRate()`).
- `origin/branch-2.10` never got it (`Producer.java:666` still has `getRate()`).
- Regression: `f83dbe9cf7` "[feat][broker] PIP-264: Add OpenTelemetry producer
  metrics (#22882)" moved the drop `Rate` into
  `NonPersistentPublisherStatsImpl.calculateRates()` and wrote
  `msgDropRate = msgDrop.getRate()` again, while `recordMsgDrop(numMessages)` still
  calls `recordEvent(numMessages)`. `origin/branch-4.0`, `origin/branch-4.2`, and
  `$UP/pulsar-master`
  (`pulsar-common/.../NonPersistentPublisherStatsImpl.java:53`) all show the bug
  again. A maintainer should treat the bug as fixed in 3.3 and present again in master.

## 4. Severity

Preconditions:
- A non-persistent topic.
- A connection that has more than `maxConcurrentNonPersistentMessagePerConnection`
  (default 1000) non-persistent messages in flight, so drops happen at all.
- Batching producers, so that `numMessages > 1`. With unbatched sends, the two rates
  are equal.

Impact: only the admin-API publisher and topic `msgDropRate` statistics are wrong.
They under-report by the average batch size. The Prometheus `pulsar_subscription_msg_drop_rate`
metric reads subscription stats and isn't affected. No data path or behavior
changes.

**Severity: low.**

## 5. The fix

- Root cause: yes. It reads the value rate, which matches what `recordMessageDrop`
  records and the convention that the subscription and topic stats already use. It
  is identical to upstream #22458.
- Minimal and in style: a single token change on `Producer.java:663`. The other hunk in
  this file, which wraps `publishTxnMessage` in `if (checkAndStartPublish(...))`,
  belongs to a different fix and isn't judged here. `NonPersistentTopicMsgDropRateTest`
  also appears to belong to another fix.
- Compatibility: there's no wire, config, or field change. Only the reported number
  changes to the documented meaning, which upstream accepted.
- Test (`ProducerMessageDropRateTest`): it builds a real `Producer` over a mocked
  `NonPersistentTopic` (so `isNonPersistentTopic` is true) and mocked `TransportCnx`.
  The constructor's dependencies are all satisfied: null client version and
  HAProxy-less address are handled. The test records 1 message in and 3 drops of
  10, sleeps 200 ms, and calls `updateRates()`. It asserts that
  `msgDropRate / msgRateIn ≈ 30 ± 1`. Both rates divide by nearly the same period,
  because both `Rate`s are created and recalculated back to back. At `v2.10.1` the
  ratio is about 3, so the test fails for the right reason. With the fix, the ratio is
  about 30, so it passes. Using a ratio avoids timing flakiness. The test is
  sound, if slightly indirect.

**Verdict: mergeable.** For upstream, note that master needs the same fix in
`NonPersistentPublisherStatsImpl.calculateRates()`.

```text
ID: HV-62
BUG: real
UPSTREAM: fixed-upstream-same-way
UPSTREAM_REF: cea1a9ba9b [fix][broker] Fix message drop record in producer stat (#22458) (regressed in master by f83dbe9cf7, PIP-264 #22882)
SEVERITY: low
FIX: mergeable
FIRST_LINK: pulsar-broker/src/main/java/org/apache/pulsar/broker/service/ServerCnx.java:1500
ONE_LINE: Producer msgDropRate used Rate.getRate() (drop events) although recordMessageDrop records batch message counts as values, so batched drops were under-reported; switching to getValueRate() matches upstream #22458 (since regressed in master via PIP-264) and is a correct, minimal, well-tested fix of a low-severity stats bug.
```
