`TransactionMetadataStoreService.endTransaction` calls `updateTxnStatus(txnID, newStatus, TxnStatus.OPEN, isTimeout)` (line 373 at v2.10.1), so for a timeout abort expectedStatus is OPEN and newStatus is ABORTING. `InMemTransactionMetadataStore` tests `expectedStatus == ABORTING`, which is never true for a timeout, so its timeout counter never increments. MLTransactionMetadataStore uses `newStatus == ABORTING && isTimeout`, so the run's fix matches the intended semantics. Upstream still has the bug in master, branch-4.2 and branch-4.0 (line 133).

Reachable only when `transactionMetadataStoreProviderClassName` is set to the in-memory provider; the default is the ML provider (ServiceConfiguration.java:2448), and the in-memory one is mainly a test implementation. Impact is only a wrong timeout metric/stat in a non-default store.

```text
ID: HV-6
REACHABLE: yes
FIRST_LINK: pulsar-broker/src/main/java/org/apache/pulsar/broker/TransactionMetadataStoreService.java:373
PLAUSIBLE: yes
UPSTREAM: still-present-in-master
UPSTREAM_REF: none
BRANCHES_AFFECTED: master, branch-4.2, branch-4.0
SEVERITY: negligible
CONTRIBUTION: yes
ONE_LINE: InMemTransactionMetadataStore checks expectedStatus instead of newStatus for ABORTING, so its timeout count is never incremented.
```
