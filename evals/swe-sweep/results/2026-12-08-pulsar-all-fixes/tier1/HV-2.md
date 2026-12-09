Confirmed. At v2.10.1 the non-precise branch of dropBacklogForTimeLimit compares an age in milliseconds with `quota.getLimitTime()`, which is in seconds. The trigger path checks the limit in seconds (PersistentTopic.checkTimeBacklogExceeded uses `backlogQuotaLimitInSecond`, line ~2512 of v2.10.1), so eviction starts correctly. The eviction loop then treats a 3600 s limit as 3.6 s and skips every closed ledger older than that for the slowest cursor, so the cursor jumps far past what the quota allows. The data loss is real but only affects topics that opt in to `consumer_backlog_eviction` with a `message_age` quota and use the default non-precise check.

Reach: BrokerService.monitorBacklogQuota (BrokerService.java:1805) calls handleExceededBacklogQuota with message_age, which calls dropBacklogForTimeLimit.

Upstream: PIP-323 commit 59782b3c1f (#21816) added `SECONDS.toMillis(quota.getLimitTime())` to the same comparison. master, branch-4.2 and branch-4.0 all carry it (lines 288/256/256), so no maintained branch is affected.

ID: HV-2
REACHABLE: yes
FIRST_LINK: pulsar-broker/src/main/java/org/apache/pulsar/broker/service/BrokerService.java:1805
PLAUSIBLE: yes
UPSTREAM: fixed-upstream-same-way
UPSTREAM_REF: 59782b3c1f [feat][broker] Implementation of PIP-323: Complete Backlog Quota Telemetry (#21816)
BRANCHES_AFFECTED: none
SEVERITY: high
CONTRIBUTION: no
ONE_LINE: Non-precise message_age backlog eviction compared ledger age in ms with a limit in seconds, evicting far more backlog than configured; fixed upstream in PIP-323.
