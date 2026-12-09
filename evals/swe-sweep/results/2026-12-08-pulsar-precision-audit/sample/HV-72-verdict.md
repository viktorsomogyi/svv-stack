# HV-72 verdict: complete a read operation once when auto-skipping a non-recoverable ledger

## 1. The claim

`OpReadEntry.readEntriesFailed` calls `cursor.readOperationCompleted()` unconditionally at
`managed-ledger/src/main/java/org/apache/bookkeeper/mledger/impl/OpReadEntry.java:92`. In the
auto-skip branch (`OpReadEntry.java:100-113`), the same operation then continues through
`checkReadCompletion()`, which calls `readOperationCompleted()` again at `OpReadEntry.java:149`
when it finishes. One increment gets two decrements, so the cursor's `pendingReadOps` drops below zero.

## 2. Is it a real bug at v2.10.1?

Accounting contract at v2.10.1:

- Increments: `ManagedCursorImpl.java:719` (`asyncReadEntries`), `:915` and `:2881` (wait/notify
  paths). Each one is a single logical read operation.
- A logical read can span several ledger reads. `checkReadCompletion` (`OpReadEntry.java:138-145`)
  re-issues `ledger.asyncReadEntries(this)` without incrementing. It decrements once, at the terminal
  point (`OpReadEntry.java:149`). `ManagedLedgerImpl.asyncReadEntries` takes the same approach for
  empty ledgers (`ManagedLedgerImpl.java:1771-1774`: `updateReadPosition` plus `checkReadCompletion`,
  with no decrement).
- `readEntriesFailed` decrements at `:92` and then takes one of three branches. The entries-non-empty
  branch and the plain-failure branch end the operation, so one decrement is correct there. The
  auto-skip branch with `nexReadPosition != null` calls `checkReadCompletion()`. That call either
  completes the operation right away (second decrement at `:149`) or continues on the next ledger,
  whose terminal completion also decrements at `:149`. Either way the operation is decremented twice.

Reachability, working backwards:

- `ManagedLedgerImpl.java:1783`: if `getLedgerHandle(ledgerId)` fails, the
  `exceptionally(...)` handler calls `opReadEntry.readEntriesFailed(...)`. A BK
  `NoSuchLedgerExists*` or `NoSuchEntry` error maps to `NonRecoverableLedgerException`
  (`ManagedLedgerImpl.java:3680-3700`). The entry-read failure in `EntryCacheImpl` (`:318-322`)
  maps the same way through `createManagedLedgerException`.
- The guard is `cursor.config.isAutoSkipNonRecoverableData()`. The broker config
  `autoSkipNonRecoverableData` defaults to `false` (`ServiceConfiguration.java:1826`) and is passed
  through at `BrokerService.java:1584`. Operators enable it when ledgers have been lost, which is the
  situation that produces these exceptions.

The expected behavior isn't something the run made up. Every other path decrements exactly once per
increment, and upstream later fixed this exact imbalance (section 3).

Verdict: **real**. The precondition is a non-default but documented, operator-facing config.

## 3. What did upstream do?

- `branch-2.10`: the only later commits on `OpReadEntry.java` are `13a87905ce` (#15837, NPE when
  the ledger id isn't found) and `3cc9001da9` (#18620, mark-delete with a lost ledger). Neither
  moves the `readOperationCompleted()` call.
- `master`: `1c105566aa [fix][ml] Report read and replay failures through callbacks and keep
  accounting balanced (#27130)` takes the unconditional `cursor.readOperationCompleted()` out of the
  top of `internalReadEntriesFailed`. It adds the call to the entries-non-empty branch, to the
  `nexReadPosition == null` branch, and to the final failure branch. The auto-skip continuation keeps
  the count, with the comment "its terminal completion decrements it once". That's the same shape as
  HV-72, plus a `catch` that decrements if the continuation throws. The current `pulsar-master`
  source matches this.

Upstream: **fixed-upstream-same-way**, in `1c105566aa` (#27130).

## 4. Severity

Preconditions:

- `autoSkipNonRecoverableData=true`. The default is `false`.
- A read hits a missing ledger or entry (`NonRecoverableLedgerException`) before the operation has
  collected any entries.
- A later valid ledger exists, so `getNextLedgerPosition` isn't `null`.

Each such event moves the cursor's `pendingReadOps` one lower, permanently. Effects:

- The `pendingReadOps` value in topic internal stats goes negative
  (`PersistentTopic.java:2041`, `ManagedLedgerImpl.java:4040`).
- The mark-delete gate at `ManagedCursorImpl.java:1867` (`> 0`) can see 0 or less while a read is in
  flight. The mark-delete then runs immediately instead of being queued. This gate only batches
  mark-deletes during reads, so correctness doesn't change. Decrements go one at a time, so the
  count always passes through 0 on the way down, and queued mark-deletes still flush. Nothing gets
  stuck.

There's no data loss, no stall, and no consumer-visible misbehavior: the impact is wrong accounting
and a negative stat. Severity: **low**.

## 5. The fix

The combined patch also changes `startReadOperationOnLedger(..., op)` to
`startReadOperationOnLedger(...)`, and moves the completion block into a new `completeRead()`
method that `ManagedLedgerImpl.java:1782` calls. Those hunks belong to other fixes. The HV-72 hunks
are the three moves of `cursor.readOperationCompleted()` in `readEntriesFailed`:

- It's removed from the top of the method.
- It's added to the `!entries.isEmpty()` branch, the `nexReadPosition == null` branch, and the final
  `else` branch.
- The auto-skip continuation keeps the count for `checkReadCompletion` to release.

Assessment:

- **Root cause:** fixed. Each logical operation now decrements exactly once, which matches the
  empty-ledger skip path and upstream #27130.
- **Minimal and in style:** yes. Three one-line moves, no behavior change outside the counter.
  Callbacks still fire in the same order, and no public API, wire format, config or metric meaning
  changes, apart from the metric no longer going negative.
- **Compared with upstream:** upstream also wraps the skip logic in `try/catch` and decrements on a
  throw. At v2.10.1 the skip logic is only `getNextLedgerPosition` plus `updateReadPosition`, so
  leaving out the catch is acceptable.
- **Test** (`OpReadEntryAutoSkipPendingReadOpsTest`): one entry per ledger, cache disabled,
  `failNow(NoSuchEntryException)`, then a read of 1 entry. At v2.10.1, the count goes
  1 → 0 (`:92`) and then → −1 when the continuation reads `entry-1` and completes (`:149`), so the
  `pendingReadOps == 0` await fails for the right reason. With the fix it ends at 0, and the
  `entry-1` assertion proves the skip path ran. One weakness: after the third `addEntry`, the full
  ledger closes and `createLedgerAfterClosed` schedules `asyncCreateLedger` on the executor
  (`ManagedLedgerImpl.java:1660`). That create can race the test's `failNow` and consume the
  programmed failure. The read would then return `entry-0` and the test would fail spuriously, with
  or without the fix. To fix this, wait until the ledger state is `LedgerOpened`, or until the new
  ledger exists, before calling `failNow`.

Verdict: **mergeable-with-changes**. The production change is correct as written. Only the test's
rollover race needs fixing.

```text
ID: HV-72
BUG: real
UPSTREAM: fixed-upstream-same-way
UPSTREAM_REF: 1c105566aa [fix][ml] Report read and replay failures through callbacks and keep accounting balanced (#27130)
SEVERITY: low
FIX: mergeable-with-changes
FIRST_LINK: managed-ledger/src/main/java/org/apache/bookkeeper/mledger/impl/ManagedLedgerImpl.java:1783
ONE_LINE: With autoSkipNonRecoverableData enabled, OpReadEntry.readEntriesFailed decrements pendingReadOps once and the auto-skip continuation decrements it again, which leaves the counter negative; the fix moves the decrement into the terminal branches exactly as upstream #27130 later did, and only the test needs a guard against the rollover race.
```
