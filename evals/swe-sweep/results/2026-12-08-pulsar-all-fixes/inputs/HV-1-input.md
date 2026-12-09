# HV-1: notify ledger metadata listeners on ledger path changes

## Bug description the run worked from

ID HV-1. Decide on your own: no user is present (headless run). Bug: pulsar-metadata/src/main/java/org/apache/pulsar/metadata/bookkeeper/PulsarLedgerManager.java:249-255 — ledgerPathRegex = Pattern.compile("/L[0-9]+$") is used with matcher(path).matches() in handleDataNotification together with startsWith(ledgerRootPath); a real ledger path like /ledgers/00/0000/L1234 never matches the whole-string regex, so listeners registered via registerLedgerMetadataListener never receive onChanged for Modified/Deleted notifications. Expected (BookKeeper LedgerManager listener contract + the method's own Modified/Deleted switch): listener notified with new metadata on modification and null on deletion. 
