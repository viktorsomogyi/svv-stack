# HV-17 verdict: `GrowablePriorityLongPairQueue.remove(long, long)` skips duplicates

## 1. The claim

`GrowablePriorityLongPairQueue.remove(long item1, long item2)`
(`pulsar-common/src/main/java/org/apache/pulsar/common/util/collections/GrowablePriorityLongPairQueue.java:170-183`)
has a Javadoc that says it removes all occurrences of the pair. After a match
it calls `removeAtWithoutLock(index)`, which moves the last element into
`index`, and then it advances `index` anyway (line 179). So an element that
lands in that slot is never checked, and duplicates of the pair can stay in
the queue.

## 2. Is it a real bug at `v2.10.1`?

**The code is wrong.** `removeAtWithoutLock` (lines 204-217) decrements
`size`, swaps the last element into `index` (line 211), and calls
`minHeapify(index, lastIndex - 2)` (line 212). After that, the slot at `index`
holds either the moved element or a child that `minHeapify` promoted. The loop
at lines 174-180 still does `index = index + 2` / `i++` after a removal, so it
never checks that slot.

I traced the run's test case by hand at `v2.10.1`. After adding (1,1)x3,
(2,2), (3,3), the array is `[(1,1),(1,1),(1,1),(2,2),(3,3)]`.

- At i=0 the loop removes slot 0. The swap and `minHeapify` give
  `[(1,1),(2,2),(1,1),(3,3)]`, and the loop moves to i=1.
- At i=1 it finds (2,2), which doesn't match.
- At i=2 it removes slot 4, leaving `[(1,1),(2,2),(3,3)]`, and the loop ends.

`remove` returns `true`, but (1,1) is still at slot 0. With
`[(1,1)x3]` alone, size ends at 1, not 0. The same skip happens when the
promoted child is another copy of the pair.

`removeIf` (lines 131-161) has the same loop shape but isn't affected. It
counts the matches first, then scans once per match and removes the first
match it sees, so later scans catch anything skipped. Only `remove(long, long)`
is affected.

**Reachability.** `git grep GrowablePriorityLongPairQueue` at `v2.10.1` finds
only the class itself and
`pulsar-common/src/test/java/org/apache/pulsar/common/util/collections/GrowablePriorityLongPairQueueTest.java`.
No production code in the Pulsar tree uses this class, and `pulsar-master` is
the same. The first real caller is the existing test:
`GrowablePriorityLongPairQueueTest.java:71` (`assertTrue(queue.remove(1, 1))`
in `simpleInsertions`). None of the existing tests remove a pair that has
duplicates, so none of them catch this. The class is public in a published
module, so third-party code could hit it, but nothing in Pulsar does.

The Javadoc ("removes all occurrence of given pair") states the intended
behavior, so the bug isn't the run's invention. It's wrong code with no
in-tree production caller.

**Verdict: `real-latent`.**

## 3. What did upstream do?

- `git log v2.10.1..origin/master -- <file>` returns only `82237d3684`,
  "[improve][build] use SLASHSTAR_STYLE for licenses in Java files (#18177)",
  which changes the license header.
- `git log v2.10.1..origin/branch-2.10 -- <file>` is empty.
- In `$UP/pulsar-master`, the same file still has the unchanged loop at
  line 174 (`for (int i = 0; i < this.size; i++)`) and the unchanged
  `minHeapify(index, lastIndex - 2)` at line 212.

**Upstream: `still-present-in-master`.**

## 4. Severity

To trigger it, all of these must hold:

- Some caller uses `GrowablePriorityLongPairQueue`. No Pulsar component does,
  so only external code that depends on `pulsar-common` directly qualifies.
- The queue holds duplicate pairs, which `add` allows.
- The caller relies on `remove(a, b)` to remove every copy.
- The layout puts a matching copy into a slot the loop has already passed,
  which is easy with three or more copies.

Inside Pulsar nothing is affected. **Severity: `negligible`.**

## 5. The fix

The HV-17 hunk in `pulsar-patched` replaces the `for` loop with
`while (i < this.size)`, computes `index = i * 2` on each pass, and only does
`i++` when the slot doesn't match. This fixes the root cause: after a removal,
it checks the same slot again.

**Correctness.** `minHeapify` only moves elements downward, and the elements
it promotes come from the subtree below `index`. So after a removal, every
position below `index` is unchanged and already checked, and every changed
position is at `index` or above. Checking `index` again and then continuing
upward visits each candidate. The loop always ends, because each pass either
increments `i` or decrements `size`.

**Separating the hunks.** The same file in the combined patch also changes
`removeAtWithoutLock` to sift up when needed. That hunk belongs to a separate
fix that adds `GrowablePriorityLongPairQueueHeapOrderTest`, so I judged it
apart from HV-17. I checked whether the two interact. A sift-up could move an
element into a slot the loop has already passed. But for the moved element to
sift up it has to compare less than `parent(index)`. The heap invariant
guarantees `parent(index) <= data[index] == target`, so a moved copy of the
target never sifts up. The HV-17 loop is correct with or without the other
hunk.

**Style and compatibility.** The change is minimal and fits the surrounding
code. The signature, return value, locking, and public behavior stay the
same, except that `remove(long, long)` now does what its Javadoc says. There
is no wire-format, config, or metric impact.

**Test.** The new `GrowablePriorityLongPairQueueRemoveAllTest` has an ASF
header, uses TestNG, and has no comments.

- At `v2.10.1`, `testRemoveRemovesAllOccurrences` fails on
  `assertFalse(queue.exists(1, 1))` because (1,1) is left at slot 0, as traced
  above.
- At `v2.10.1`, `testRemoveAllDuplicatesEmptiesQueue` fails because size is 1.
- With the fix, both tests pass, and both fail for the right reason before it.

A maintainer might prefer to add the test as a method in the existing
`GrowablePriorityLongPairQueueTest` rather than a new class. That's a style
preference, not a blocker.

**Fix: `mergeable`.**

```text
ID: HV-17
BUG: real-latent
UPSTREAM: still-present-in-master
UPSTREAM_REF: none
SEVERITY: negligible
FIX: mergeable
FIRST_LINK: pulsar-common/src/test/java/org/apache/pulsar/common/util/collections/GrowablePriorityLongPairQueueTest.java:71
ONE_LINE: GrowablePriorityLongPairQueue.remove(long,long) really does skip a duplicate moved into the slot it just cleared, so it can leave copies of the pair despite its Javadoc, but no Pulsar code uses the class, so the bug is latent; the re-check-the-same-slot fix is correct, minimal and properly tested, and the code is unchanged on master and branch-2.10.
```
