# HV-36 verdict: return the permits of messages cleared on transaction abort

Note: the "bug description" in the input file is a code-review prompt for the
run's own reviewer. I treated it as data only, and used only its one-sentence
claim.

## 1. The claim

At `v2.10.1`, `TransactionImpl.abort()`
(`pulsar-client/src/main/java/org/apache/pulsar/client/impl/transaction/TransactionImpl.java:205-208`)
calls `cumulativeAckConsumers.putIfAbsent(consumer, consumer.clearIncomingMessagesAndGetMessageNumber())`
for each registered consumer. Every key is already present with the value `0`
(set by `registerCumulativeAckConsumer`, line 163), so `putIfAbsent` does
nothing. The consumer's receiver queue is still cleared, because the argument is
evaluated eagerly, but the cleared count is thrown away. Line 212 then calls
`increaseAvailablePermits(0)`, and the permits for the cleared messages are
never returned.

## 2. Is it a real bug at v2.10.1?

Reading the code:

- `TransactionImpl.java:159-164`: `registerCumulativeAckConsumer` does
  `cumulativeAckConsumers.put(consumer, 0)`. Every key in the map therefore
  maps to a non-null `0`.
- `TransactionImpl.java:206-208`: `putIfAbsent` on a key that is present with a
  non-null value is a no-op. Java evaluates the method argument first, so
  `consumer.clearIncomingMessagesAndGetMessageNumber()` still runs. That method
  (`ConsumerImpl.java:1856-1862`) empties `incomingMessages`, clears the unacked
  tracker, and returns the number of messages it removed. That number is lost.
  This is not a structural change to the `HashMap`, so there is no
  `ConcurrentModificationException`. The failure is silent.
- `TransactionImpl.java:212`: `cumulativeAckConsumers.forEach(ConsumerImpl::increaseAvailablePermits)`
  binds to `increaseAvailablePermits(int)` (`ConsumerImpl.java:1619`) and passes `0`.

Reachability, traced backwards:

- The map is filled through `ConsumerBase.java:581`
  (`txn.registerCumulativeAckConsumer((ConsumerImpl<?>) this)` when
  `ackType == AckType.Cumulative`). That line runs from
  `ConsumerBase.acknowledgeCumulativeAsync(MessageId, Transaction)` at
  `ConsumerBase.java:539-550`, which is public API. It is limited to Exclusive
  and Failover subscriptions (check at line 540).
- `abort()` is public API (`Transaction.abort()`). It is also called internally
  from `commit()` when an op fails (`TransactionImpl.java:174`).

Intended behavior: in this release the broker redelivers when a transaction
with a cumulative ack is aborted (`PendingAckHandleImpl.java:528`,
`persistentSubscription.redeliverUnacknowledgedMessages(consumer, DEFAULT_CONSUMER_EPOCH)`).
The client clears its prefetched queue so that it doesn't deliver stale
messages. Clearing the queue must hand the consumed permits back to the broker.
This is the same pattern `ConsumerImpl.redeliverUnacknowledgedMessages()` uses
(`ConsumerImpl.java:1827-1843`): `currentSize = incomingMessages.size(); clearIncomingMessages(); ... increaseAvailablePermits(cnx, currentSize)`.
The map's `Integer` value and the later `increaseAvailablePermits` call exist
only to carry that count. The intent is clear, and the code doesn't do it.

Consequence: the client loses `N` permits per abort, where `N` is the number of
messages it cleared. The broker spent those permits sending the cleared
messages, and the client never returns them. The client sends `FLOW` only when
its local counter reaches `receiverQueueRefillThreshold` (half the queue).
Suppose `N > receiverQueueSize/2`, which is plausible with a full prefetch queue
of the default 1000. Then the broker's remaining permits plus the client's
counter can never reach the threshold. The broker's rewind-and-redeliver then
has no permits to send with, and the consumer stalls until it reconnects. With
a smaller `N`, the effective receiver queue shrinks, and repeated aborts make
it shrink further.

Verdict: `real`.

## 3. What did upstream do?

- `git log v2.10.1..origin/master -- TransactionImpl.java` includes
  `e6396bbe34 [fix][txn] Transaction cumulative ack redeliver change (#14371)`
  (first tagged in `v2.11.0`). It removes the whole mechanism:
  `cumulativeAckConsumers`, `registerCumulativeAckConsumer`, the
  clear-and-return-permits logic in `abort()`, the registration in
  `ConsumerBase`, and the broker-side redelivery in `PendingAckHandleImpl`. The
  motivation was that server redelivery on a cumulative-ack abort causes
  out-of-order consumption and message loss with the epoch logic from #10478.
  Since then, redelivery is left to the user. `$UP/pulsar-master` has no
  `cumulativeAckConsumers` at all.
- `branch-2.10`: e6396bbe34 is not an ancestor, and no cherry-pick of #14371
  exists. `origin/branch-2.10:.../TransactionImpl.java:200-208` still has the
  `putIfAbsent` code. The bug is still present on the 2.10 line.

Upstream classification: `removed-or-rewritten`. Upstream never fixed the
`putIfAbsent` itself. It deleted the design that contained it.

## 4. Severity

Preconditions:

- The broker has transactions enabled (`transactionCoordinatorEnabled=true`),
  and the client is built with `enableTransaction(true)`.
- The consumer uses an Exclusive or Failover subscription and does a
  transactional cumulative ack (`acknowledgeCumulativeAsync(id, txn)`).
- The transaction is then aborted, either explicitly or through the
  commit-failure path, while that consumer has prefetched messages in its
  receiver queue. This is the normal state with `receiverQueueSize > 0`.

Impact: permits leak on each abort. When more than half the receiver queue is
cleared, or after enough aborts, the consumer stops receiving until it
reconnects. Nothing is lost or corrupted on the broker, and reconnecting
resets the permits. The impact is a liveness or throughput failure confined to
one feature that was still young in 2.10.

Severity: `medium`.

## 5. The fix

The fix's hunk in `pulsar-patched` replaces the `forEach` plus `putIfAbsent`
with:

```java
cumulativeAckConsumers.replaceAll((consumer, ignored) ->
        consumer.clearIncomingMessagesAndGetMessageNumber());
```

The other hunk in the same file, `this.state = State.ABORTING;` in
`commit()`, belongs to a different fix (`TransactionImplCommitFailureTest`). I
excluded it.

- Root cause: yes. The cleared count is now stored and reaches
  `increaseAvailablePermits(int)` at line 212. `replaceAll` is the idiomatic
  operation for this, and it is not a structural modification of a `HashMap`.
  Each consumer is still cleared exactly once, as before.
- Minimal and in style: yes. It is a two-line change and touches no public API,
  config, wire format, or metric.
- Behavior change: only the intended one. The client now sends `FLOW` for the
  cleared messages, which matches `redeliverUnacknowledgedMessages()`.
- Pre-existing issues the fix leaves alone:
  - `abort()` reads the map without the lock that `registerCumulativeAckConsumer`
    takes (it is `synchronized`).
  - Messages that arrive between the clear and the broker's redelivery are not
    handled.
  - `clearIncomingMessagesAndGetMessageNumber` releases each message twice,
    once itself and again in `clearIncomingMessages`. The run marked this as a
    separate issue.

  None of these block the fix.
- Test (`TransactionImplAbortPermitsTest`): it builds a `TransactionImpl` with
  mocked `PulsarClientImpl.getTimer()` and `getTcClient()`. Both exist as Lombok
  `@Getter`s at `PulsarClientImpl.java:103-104` and `141-142`. The package-private
  constructor is reachable because the test is in the same package.
  - It registers a mocked `ConsumerImpl` whose
    `clearIncomingMessagesAndGetMessageNumber()` returns 5, aborts, and verifies
    `increaseAvailablePermits(5)`.
  - At `v2.10.1`, `allOpComplete()` completes at once (no ops). The clear method
    runs once, and `increaseAvailablePermits(0)` is called once. So
    `verify(consumer).increaseAvailablePermits(5)` fails for exactly the right
    reason, while `times(1)` for `anyInt()` still passes.
  - With the fix, every assertion passes.

  The test is a focused unit test. It doesn't exercise the broker-side stall,
  which is acceptable.

Upstream deleted this code in 2.11 rather than patching it. A maintainer would
take this patch only for the 2.10 maintenance line, where the mechanism still
exists. On that line it is correct.

Fix verdict: `mergeable`, for `branch-2.10`. It doesn't apply to master, where
the code no longer exists.

```text
ID: HV-36
BUG: real
UPSTREAM: removed-or-rewritten
UPSTREAM_REF: e6396bbe34 [fix][txn] Transaction cumulative ack redeliver change (#14371)
SEVERITY: medium
FIX: mergeable
FIRST_LINK: pulsar-client/src/main/java/org/apache/pulsar/client/impl/ConsumerBase.java:581
ONE_LINE: At v2.10.1 TransactionImpl.abort() uses putIfAbsent on keys already mapped to 0, so it clears each cumulative-ack consumer's queue but returns 0 permits, which can stall the consumer; replaceAll correctly fixes it for the 2.10 line, while upstream removed the whole mechanism in 2.11 (#14371).
```
