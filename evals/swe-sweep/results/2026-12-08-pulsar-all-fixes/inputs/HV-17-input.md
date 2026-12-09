# HV-17: remove all occurrences in GrowablePriorityLongPairQueue.remove(long, long)

## Commit message written by the run

HV-17: remove all occurrences in GrowablePriorityLongPairQueue.remove(long, long)

remove(item1, item2) is documented to remove all occurrences of the pair,
but after removing an element it advanced past the slot into which the
last element had just been swapped, so a duplicate moved there was never
examined and stayed in the queue.

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests.

Bug (HV-17): pulsar-common/src/main/java/org/apache/pulsar/common/util/collections/GrowablePriorityLongPairQueue.java, `remove(long item1, long item2)` (~lines 170-183). Its Javadoc says "It removes all occurrence of given pair from the queue." The loop iterates over index i / data offset `index`. On a match it calls removeAtWithoutLock(index), which swaps the last element into `index` and decrements size, and then it advances `index` anyway. So the element moved into the slot is never examined. If that element is another occurrence of the pair, it is skipped, and remove returns true with occurrences still in the queue (e.g. add (1,1) three times, remove(1,1) -> size is not 0).

Tasks:
1. Add a NEW test class next to the existing GrowablePriorityLongPairQueueTest in pulsar-common/src/test/java/org/apache/pulsar/common/util/collections/ (e.g. GrowablePriorityLongPairQueueRemoveAllTest). Add duplicates such that some occurrence gets skipped (e.g. three copies of (1,1), or a mix with other pairs). Assert that after remove(1,1) no (1,1) remains (size, and/or items()/exists if available), and that the other elements remain. Use TestNG like the neighboring test. Add the ASF header and no explanatory comments. Confirm it fails on the current code for this reason.
2. Minimal fix in remove(long,long): after a removal, re-examine the same index instead of advancing (e.g. restructure into a while loop over `i < this.size` that only advances when there's no match). Don't touch removeIf, removeAtWithoutLock, or heap ordering.
3. Run: mvn -o -q test -pl pulsar-common -Dtest='GrowablePriorityLongPairQueue*' -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   and checkstyle: mvn -o -q checkstyle:check -pl pulsar-common -Dpulsar.basedir=/pulsar
4. Run `git add -N` on the new file.
Report: files, the failure output before the fix, and the results after the fix.
