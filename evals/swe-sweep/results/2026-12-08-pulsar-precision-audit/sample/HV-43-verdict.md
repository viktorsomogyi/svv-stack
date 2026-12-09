# HV-43 verdict: release the pending write op of rejected transactional publishes

## 1. The claim

`PersistentTopic.publishTxnMessage` increments `pendingWriteOps`
(`pulsar-broker/src/main/java/org/apache/pulsar/broker/service/persistent/PersistentTopic.java:2957`),
but when `appendBufferToTxn` fails with `NotAllowedException`, the
`exceptionally` branch completes the publish context and returns without
decrementing (`PersistentTopic.java:2989-2991`). The run says the counter
leaks, so after a later `addFailed` fences the topic, `pendingWriteOps` never
reaches 0 and `decrementPendingWriteOpsAndCheck` never unfences the topic.

## 2. Is it a real bug at `v2.10.1`?

Verdict: `real`.

Code read at `v2.10.1`:

- Every other exit from `publishTxnMessage` (fenced at :2962-2966, oversized
  at :2967-2971, success at :2985, `Dup` at :3002, unknown at :3006) calls
  `decrementPendingWriteOpsAndCheck()`. The non-`NotAllowedException` failure
  goes to `addFailed`, which decrements in the producer-disconnect `handle`
  (:541-543). Only the `NotAllowedException` branch at :2989-2991 skips it.
  The publish context is completed, so nothing else releases the op later.
- `decrementPendingWriteOpsAndCheck` (:487-502) is the only path that unfences
  after an `addFailed` fence. It requires `pending == 0`. A leaked op keeps the
  counter at 1 or more forever for that topic instance.
- `fence()` (:2914-2924) schedules a forced close only if
  `topicFencingTimeoutSeconds > 0`. The default is 0
  (`pulsar-broker-common/.../ServiceConfiguration.java:1204`), so by default
  the topic stays fenced. `AbstractTopic.java:816-818` then rejects every new
  producer with "Topic is temporarily unavailable", and `addFailed` has already
  disconnected the existing producers.

Sources of `NotAllowedException` from `appendBufferToTxn`:

- `TopicTransactionBuffer.java:251-257`: the transaction is at or below the
  low watermark, that is, already committed or aborted. A client that keeps
  sending with a timed-out or aborted transaction hits this.
- `TransactionBufferDisable.java:48-50`: used when
  `transactionCoordinatorEnabled=false`, or for event system topics
  (`PersistentTopic.java:294-300`). A transactional client sending to such a
  topic hits this every time.

Reachability: `ServerCnx.handleSend` (`ServerCnx.java:1509-1514`) calls
`Producer.publishTxnMessage` (`Producer.java:730-735`) for any `CommandSend`
with txn ID bits, with no broker-side check for transaction support. That
calls `PersistentTopic.publishTxnMessage`. The first real caller is
`Producer.java:733`.

The expected behavior isn't invented: the pending-op counter is clearly meant
to be balanced on every path, and upstream confirmed this with the same fix.

## 3. What did upstream do?

Verdict: `fixed-upstream-same-way`.

- Master: `af7990dca4 [fix][txn] Fix append txn message is lower than
  lowWaterMark decrease pendingWriteOps (#16266)` adds exactly
  `decrementPendingWriteOpsAndCheck();` after
  `publishContext.completed((NotAllowedException) throwable, -1, -1);`.
- `branch-2.10`: cherry-picked as `c95c98cdfa` (same subject, #16266), first
  released in `v2.10.2`. Upstream extended the existing
  `TransactionLowWaterMarkTest` with a `pendingWriteOps == 0` assertion.
- Current master (`PersistentTopic.java:5577-5589`) was later restructured
  into a single `handle` stage (#27198, #27057), but keeps the same decrement
  in the `NotAllowedException` branch.

## 4. Severity

Preconditions:

- A transactional publish rejected with `NotAllowedException` on a persistent
  topic: a send with an already-ended transaction, or a transactional send to a
  broker with transactions disabled or to an event system topic. Each
  rejection leaks one op for the life of that topic instance on that broker.
- Later, any add failure other than `ManagedLedgerFencedException` on the same
  topic, such as a BookKeeper write error during a bookie outage, which fences
  the topic.
- `topicFencingTimeoutSeconds` left at its default of 0.

Effect: the topic stays fenced and rejects all producers until someone unloads
it or restarts the broker. No data is lost or corrupted. The outage affects one
topic and recovers through a manual unload.

Severity: `medium`.

## 5. The fix

The fix is the one-line addition at `PersistentTopic.java:2992` in the patched
tree. It matches upstream exactly, fixes the root cause (the unbalanced
counter), is minimal, and matches the style of the sibling branches. It
changes no public behavior, wire format, config, or metric. The other hunks in
this file (usage count, pending-ack store naming) belong to other fixes and
are clearly separate.

Test (`PersistentTopicTxnPendingWriteOpsTest`): it builds a `PersistentTopic`
with mocks through the test constructor (`PersistentTopic.java:349-372`) with
transactions disabled, so the buffer is `TransactionBufferDisable`. It:

1. Publishes a transactional message and asserts `NotAllowedException` and
   `pendingWriteOps == 0`. At `v2.10.1` the counter is 1, so the test fails
   here for the right reason. With the fix, the counter is 0.
2. Publishes a normal message whose add fails. This fences the topic, and the
   decrement brings the counter to 0 and unfences it.
3. Publishes again and asserts `PersistenceException`, not
   `TopicFencedException`, which shows that the topic was unfenced.

The mocked dependencies on these paths (`isBrokerEntryMetadataEnabled`, a
fencing timeout of 0 with no executor needed, mock dedup and ledger calls in
unfence) look sufficient. The test covers only the transactions-disabled
source, not the low-watermark source, but both reach the same branch.
Upstream's test extends an existing class. The run added a new class because
its repository rules require one. Either is acceptable.

Verdict: `mergeable`.

```text
ID: HV-43
BUG: real
UPSTREAM: fixed-upstream-same-way
UPSTREAM_REF: af7990dca4 [fix][txn] Fix append txn message is lower than lowWaterMark decrease pendingWriteOps (#16266) (branch-2.10 cherry-pick c95c98cdfa, released in 2.10.2)
SEVERITY: medium
FIX: mergeable
FIRST_LINK: pulsar-broker/src/main/java/org/apache/pulsar/broker/service/Producer.java:733
ONE_LINE: A transactional publish rejected with NotAllowedException (ended transaction or transactions disabled) leaked one pendingWriteOps, so a later BookKeeper add failure left the topic fenced until it was unloaded; the run's one-line decrement is identical to upstream #16266 (2.10.2) and is mergeable.
```
