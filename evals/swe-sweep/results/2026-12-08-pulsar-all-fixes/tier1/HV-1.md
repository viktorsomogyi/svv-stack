At v2.10.1 the pattern `/L[0-9]+$` was used with `matches()`, which needs a whole-string match, so no real ledger path (`/ledgers/00/0000/L1234`) passes handleDataNotification and Modified/Deleted notifications never reach registered LedgerMetadataListeners. The claim is accurate. The run changed `matches()` to `find()`; upstream instead changed the regex to `.*/L[0-9]+$` (same effect, different edit).

Reach: PulsarLedgerManager registers handleDataNotification with the metadata store in its constructor (PulsarLedgerManager.java:89). The BookKeeper client, which Pulsar uses for managed ledgers, calls registerLedgerMetadataListener on it (a BK library caller, not in Pulsar's tree).

Upstream a53279837f fixed it in Aug 2025 (#23977). master, branch-4.2 and branch-4.0 all have the `.*/L...` regex, so no maintained branch is affected. The effect was missed metadata-change/delete callbacks for open ledgers (for example a reader tailing a ledger that another client changes or closes), a bounded failure, so medium.

ID: HV-1
REACHABLE: yes
FIRST_LINK: pulsar-metadata/src/main/java/org/apache/pulsar/metadata/bookkeeper/PulsarLedgerManager.java:89
PLAUSIBLE: yes
UPSTREAM: fixed-upstream-differently
UPSTREAM_REF: a53279837f [fix][broker] Invalid regex in PulsarLedgerManager causes zk data notification to be ignored (#23977)
BRANCHES_AFFECTED: none
SEVERITY: medium
CONTRIBUTION: no
ONE_LINE: Ledger metadata listeners never fired because the ledger-path regex was matched against the whole path; upstream fixed it in #23977.
