# HV-61 verdict: fail transaction commits on a closed pending ack handle

## 1. The claim

In `PendingAckHandleImpl.commitTxn`
(`pulsar-broker/src/main/java/org/apache/pulsar/broker/transaction/pendingack/impl/PendingAckHandleImpl.java:486-503`),
the non-ready `switch (state)` has `case Error:` where `abortTxn` (`:590`) has
`default:`. As a result the "have been closed" else-branch (`:499-500`) can't be
reached, and a handle in `Close` state matches no case. Execution then falls
through to `internalCommitTxn` (`:505`), which can throw an NPE on a null
`pendingAckStoreFuture` and leave the commit future pending forever.

## 2. Is it a real bug at v2.10.1?

The code confirms the claim.

- `State` has five values: `None, Initializing, Ready, Error, Close`
  (`PendingAckHandleState.java`). `commitTxn` enters the switch only when
  `!checkIfReady()` is true, and the switch handles only `Initializing`,
  `None` and `Error`. In `case Error:` the `state == State.Error` test is always
  true, so the else-branch is dead code. For `Close`, no case matches and
  control reaches `internalCommitTxn(...)` at `:505`.
- The intended behavior is clear from the file itself. `abortTxn` (`:590`) uses
  `default:` with the same if/else, and the ack paths (`:301`, `:403`) have an
  explicit `case Close:` that fails with
  `ServiceUnitNotReadyException("PendingAckHandle have been closed!")`. The
  `commitTxn` label is a typo, and the run didn't invent the expected behavior.
- Effects in `Close` state:
  - Handle never initialized (`checkInitializedBefore` returned false and no
    transactional ack arrived, then `close()` ran at `:924`):
    `pendingAckStoreFuture` is null. `internalCommitTxn` reaches
    `pendingAckStoreFuture.thenAccept(...)` (`:445`) and throws an NPE inside
    the `internalPinnedExecutor` task. `commitFuture` never completes.
  - Store initialized: `appendCommitMark` writes to a pending-ack managed ledger
    that `close()` has closed or is closing. The commit then fails with a
    managed-ledger error rather than `ServiceUnitNotReady`. If the closed handle
    holds a different transaction's cumulative ack, the commit completes
    successfully without doing anything (`:441`).
- Reachability, traced backwards:
  - `ServerCnx.handleEndTxnOnSubscription` calls `subscription.endTxn(...)` at
    `ServerCnx.java:2367`. It looks the topic up through `getTopicIfExists` and
    the subscription through `getSubscription`, and checks no closed or fenced
    state.
  - `PersistentSubscription.endTxn` calls `pendingAckHandle.commitTxn(...)` at
    `PersistentSubscription.java:1142`. This is the first real caller.
  - The handle is closed by `PersistentSubscription.close()` (`:769`), reached
    through `disconnect()` from `PersistentTopic.close()` (`PersistentTopic.java:1270`).
    The topic is removed from the cache only after the managed ledger closes
    (`:1285`). In that window, during a topic unload, a transaction
    coordinator's `END_TXN_ON_SUBSCRIPTION` reaches the closed handle.
    `delete` and `unsubscribe` open similar windows.
- Mitigations: the transaction coordinator's `TransactionBufferHandlerImpl` has
  an operation timeout (`:137-144`), so a hung request eventually times out on
  the coordinator side and is retried, usually against the new owner after the
  unload. The hang therefore costs latency, leaks a future, and logs an
  uncaught NPE. It doesn't lose data.

Verdict: `real`. The trigger is a race between a topic unload or close and an
end-transaction request, and that race occurs in normal operation.

## 3. What did upstream do?

- `git log v2.10.1..origin/master` lists 29 commits that touch the file, and
  `git log v2.10.1..origin/branch-2.10` lists 7. A `-G'case Error:'` pickaxe
  over both ranges finds no commit.
- `$UP/pulsar-master` (HEAD `a3ef3763dc`) still has the same code in
  `commitTxn` at lines 555-563: `case Error:` with the dead "have been closed"
  else-branch, and no `Close` or `default` case. Only metrics wrapping was
  added.

Upstream: `still-present-in-master`.

## 4. Severity

Preconditions:

- Transactions are enabled (`transactionCoordinatorEnabled=true`), so the
  subscription uses `PendingAckHandleImpl`.
- An end-transaction commit for that subscription arrives after
  `PersistentSubscription.close()` and before the topic leaves the cache. This
  happens during a topic unload, close or delete, or a subscription delete.
- The hang, as opposed to a wrong error code, also requires the handle never to
  have initialized its store.

Impact: the commit request either hangs until the coordinator's timeout and
retry, with an NPE in the logs, or fails with a less accurate error. The window
is narrow, retry recovers, and no acknowledgment state is lost or corrupted.
Severity: `low`.

## 5. The fix

- The change replaces `case Error:` with `default:` in `commitTxn` (`:494`). The
  combined patch's only hunk in this file is this one-line change. It is the
  root cause, the minimal fix, and identical to `abortTxn`. `Close` now fails
  fast with `ServiceUnitNotReadyException("PendingAckHandle have been closed!")`,
  which `ServerCnx` maps to `ServiceNotReady`, an error the coordinator treats
  as retryable. `Ready` can't reach the switch, so `default` covers exactly
  `Error` and `Close`.
- Behavior change: commits on a closed handle now fail fast instead of hanging,
  failing with a managed-ledger error, or completing as a no-op. That is the
  intended contract, and it doesn't change wire format, configuration or
  metrics.
- Test: `PendingAckHandleImplCloseTest.testCommitTxnAfterCloseFailsFast` builds
  the handle with mocks and `checkInitializedBefore` returning false, closes it,
  and commits. At v2.10.1 the `Close` state falls through to `internalCommitTxn`,
  which throws an NPE on the null `pendingAckStoreFuture` inside the executor.
  `get(5s)` then throws an uncaught `TimeoutException`, so the test fails for
  the right reason. With the fix, the test gets `ExecutionException` with a
  `ServiceUnitNotReadyException` cause and passes. The mocks match the
  v2.10.1 signatures: `PulsarService.getTransactionExecutorProvider()` returns
  `org.apache.pulsar.client.util.ExecutorProvider`, and the constructor calls
  `getExecutor(Object)`. The test covers only the uninitialized-store path,
  which is enough to show the fix.

Verdict: `mergeable`.

```text
ID: HV-61
BUG: real
UPSTREAM: still-present-in-master
UPSTREAM_REF: none
SEVERITY: low
FIX: mergeable
FIRST_LINK: pulsar-broker/src/main/java/org/apache/pulsar/broker/service/persistent/PersistentSubscription.java:1142
ONE_LINE: PendingAckHandleImpl.commitTxn labels its failure branch `case Error:` instead of `default:`, so a commit on a closed handle (for example, during a topic unload) falls through to internalCommitTxn and hangs on an NPE or fails with the wrong error; the one-line switch to `default:`, matching abortTxn, is correct and still needed on master.
```
