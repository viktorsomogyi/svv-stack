# HV-20: abort the transaction when commit fails because an op failed

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests. You're the only one running Maven on pulsar-client right now.

Bug (HV-20): pulsar-client/src/main/java/org/apache/pulsar/client/impl/transaction/TransactionImpl.java. commit() (~165-195) cancels the timeout, sets `this.state = State.COMMITTING`, and when allOpComplete() fails calls `abort().whenComplete((vx, ex) -> commitFuture.completeExceptionally(e))`. But abort() (~197) starts with checkIfOpenOrAborting() (~258-264), which only accepts OPEN or ABORTING, so it fails immediately with InvalidTxnStatusException and never calls tcClient.abortAsync. The transaction stays COMMITTING forever on the client and can't be aborted by the user either; the coordinator only cleans it up at its own timeout. Expected: when ops failed, commit aborts the transaction on the coordinator (the evident intent of that abort() call).

Tasks:
1. Add a NEW test class in pulsar-client/src/test/java/org/apache/pulsar/client/impl/transaction/ (create the package dir if needed; check for existing tests first), e.g. TransactionImplCommitFailureTest. Construct TransactionImpl with mocked PulsarClientImpl/TransactionCoordinatorClientImpl (look at the constructor; a real HashedWheelTimer or a mocked Timer is needed for the timeout; mock client.getTcClient() etc. as needed). Register a failed op (e.g. registerSendOp with an exceptionally-completed future), call commit(), and assert: the commit future fails with the op's error; tcClient.abortAsync(...) was called once; the state is ABORTED (via getState() if it exists, else reflection). Use Mockito/TestNG as the module does. Add the ASF header and no explanatory comments. Confirm it fails on the current code for this reason.
2. Minimal fix: in commit()'s failure branch, set `this.state = State.ABORTING` before calling abort() (so abort's state check passes). Nothing else.
3. Run: mvn -o -q test -pl pulsar-client -Dtest='TransactionImpl*' -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   and: mvn -o -q checkstyle:check -pl pulsar-client -Dpulsar.basedir=/pulsar
4. Run `git add -N` on the new file.
Report: files, the main diff, the failure before the fix, and the results after it.
