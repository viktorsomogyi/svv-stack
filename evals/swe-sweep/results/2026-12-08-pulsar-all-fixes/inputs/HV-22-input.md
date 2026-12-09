# HV-22: keep the offload info of the last ledger when reopening a managed ledger

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests. You're the only one running Maven on managed-ledger right now.

Bug (HV-22): managed-ledger/src/main/java/org/apache/bookkeeper/mledger/impl/ManagedLedgerImpl.java, initialize() (~373-399). On reopen, the last ledger (ledgers.lastKey()) is opened from BookKeeper:
- On success, its LedgerInfo is replaced with `LedgerInfo.newBuilder().setLedgerId(id).setEntries(...).setSize(...).setTimestamp(...)`, which drops the existing OffloadContext.
- On NoSuchLedger, the ledger is removed from `ledgers` (and initializeBookKeeper then persists the shortened list).
The last ledger can legitimately be offloaded with its BK copy deleted while it is still lastKey(): a ledger closed by a full-ledger write (closeWhenDone) or by checkInactiveLedgerAndRollOver doesn't create a new ledger until the next write. maybeOffload doesn't exclude it, and internalTrimLedgers' offloaded-BK-deletion loop covers every ledger, setting bookkeeperDeleted=true and deleting the BK ledger. A reload then permanently drops the ledger and its data from the topic (cursor backlog goes to 0). If the BK copy still exists, the reload drops the offload context and orphans the tiered copy.

An independent verifier reproduced this with a TestNG test at /tmp/mlrepro/src/LastLedgerOffloadReloadTest.java (extends MockedBookKeeperTestCase, uses OffloadPrefixTest.MockLedgerOffloader with threshold 0 and infinite retention). Read it for reference; its assertions check the BUGGY outcome, so invert them. A proposed fix is in /tmp/mlrepro/srcfix/ManagedLedgerImpl.java (diff it against the repo file).

Tasks:
1. Add a NEW test class in managed-ledger/src/test/java/org/apache/bookkeeper/mledger/impl/ (next to OffloadPrefixTest), e.g. OffloadLastLedgerReloadTest. Cover: (a) last ledger offloaded and BK-deleted, then reload: the ledger is still in the ledger list with its offloadContext, the entries count is preserved, and the cursor backlog is unchanged; (b) last ledger offloaded with the BK copy still present, then reload: the offloadContext is preserved. Keep it deterministic (use Awaitility like the existing offload tests). Add the ASF header and no explanatory comments. Confirm both fail on the current code for this reason.
2. Minimal fix in initialize(): keep the existing LedgerInfo fields by using `ledgers.get(id).toBuilder()` (then set entries/size/timestamp as now). On NoSuchLedger, don't remove the last ledger if its LedgerInfo has an offload context that is complete (it's readable from tiered storage); otherwise keep the current behavior (warn + remove). Keep the rest unchanged and match the code style.
3. Run: mvn -o -q test -pl managed-ledger -Dtest='OffloadLastLedgerReloadTest,OffloadPrefixTest,OffloadLedgerDeleteTest,OffloadPrefixReadTest,ManagedLedgerTest' -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   and: mvn -o -q checkst
