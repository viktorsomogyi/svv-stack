# HV-15: honor jittered maximum rollover time when checking if ledger is full

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Work on the current branch, do NOT commit, branch, or edit/delete existing tests.

Bug (HV-15): managed-ledger/src/main/java/org/apache/bookkeeper/mledger/impl/ManagedLedgerImpl.java. The field `maximumRolloverTimeMs` (line ~330 and setConfig ~3614) is the config's maximumRolloverTimeMs plus up to 5% random jitter, "to avoid rollover multiple ledgers at the same time" (comment at ~329). It's used only as the delay of the periodic rollover timer (~4112). But `currentLedgerIsFull()` (~3524), which runs on every add entry (~801, ~1591) and from the timer, computes `maxLedgerTimeReached = timeSinceLedgerCreationMs >= config.getMaximumRolloverTimeMs()`. So, under writes, every ledger rolls over at exactly the un-jittered time and the jitter does nothing. Expected: compare against the jittered `this.maximumRolloverTimeMs`.

Tasks:
1. Write a reproducing test in a NEW test class next to the existing ManagedLedgerImpl tests (managed-ledger/src/test/java/org/apache/bookkeeper/mledger/impl/), e.g. ManagedLedgerRolloverJitterTest. Reuse existing test infrastructure (e.g. MockedBookKeeperTestCase, as ManagedLedgerTest uses). The test must be deterministic. One idea: set the config's maximumRolloverTimeMs, then set the private `maximumRolloverTimeMs` field via reflection (or a controllable clock via config.setClock) to a value clearly larger than the config value. Advance time past the config value but below the jittered value, add an entry, and assert the ledger did NOT roll over (ledger count unchanged). Optionally also assert that it rolls over once past the jittered value. Run it and confirm it fails on the current code for this reason. Add the ASF license header (copy from a neighboring test). Don't add explanatory comments.
2. Apply the minimal fix: in currentLedgerIsFull use `maximumRolloverTimeMs` instead of `config.getMaximumRolloverTimeMs()` for maxLedgerTimeReached. Nothing else.
3. Run the new test, then the existing ManagedLedgerTest fully, with:
   mvn -o -q test -pl managed-ledger -Dtest=<Class> -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   (Note: ManagedLedgerTest's testMaximumRolloverTime and testLedgerReachMaximumRolloverTime matter the most.) Also run checkstyle: mvn -o -q checkstyle:check -pl managed-ledger -Dpulsar.basedir=/pulsar
4. Run `git add -N` on the new test file.
Report: changed files, the test's failure output before the fix, and the pass/fail results after it.
