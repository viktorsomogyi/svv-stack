# HV-18: restore heap order after removing a non-root element in GrowablePriorityLongPairQueue

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete pre-existing tests (GrowablePriorityLongPairQueueTest and GrowablePriorityLongPairQueueRemoveAllTest must not be edited).

Bug (HV-18): pulsar-common/src/main/java/org/apache/pulsar/common/util/collections/GrowablePriorityLongPairQueue.java, `removeAtWithoutLock(int index)` (~lines 204-219). It swaps the last element into the removed slot and calls only minHeapify (sift-down). When the removed slot isn't the root and the moved element is smaller than its parent, the min-heap invariant breaks, so later remove()/peek() return a non-minimum. Repro: add pairs (10,10),(14,14),(10,10),(12,12),(7,7),(4,4),(9,9); remove(14,14); then drain with remove(). The output is 4 7 10 9 10 12, i.e. 10 comes before 9. Expected ascending order (this is a priority queue: "Removes min element from the heap").

Tasks:
1. Add a NEW test class next to the others in pulsar-common/src/test/java/org/apache/pulsar/common/util/collections/, e.g. GrowablePriorityLongPairQueueHeapOrderTest. It should run the repro above and assert that the drained order is ascending (compare first then second). Optionally add a seeded randomized test against a sorted reference list: random adds plus remove(x,y) of existing items, then drain and check sorted order. Use TestNG, add the ASF header, no explanatory comments. Confirm it fails on the current code.
2. Minimal fix: in removeAtWithoutLock, after the swap, if the element now at `index` is smaller than its parent, sift it up; otherwise minHeapify as before. Reuse existing helpers (look at how add() sifts up and how comparisons are done, e.g. a compare method) and match the code style. Don't change other methods unless strictly necessary.
3. Run: mvn -o -q test -pl pulsar-common -Dtest='GrowablePriorityLongPairQueue*' -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   and: mvn -o -q checkstyle:check -pl pulsar-common -Dpulsar.basedir=/pulsar
4. Run `git add -N` on the new file.
Report: files, the diff of the main class, the failure before the fix, and the results after it.
