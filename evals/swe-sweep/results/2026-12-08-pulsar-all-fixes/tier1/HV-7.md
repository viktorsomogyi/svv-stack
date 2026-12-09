At v2.10.1, SimpleLoadManagerImpl.compareAndWriteQuota (line 587) compares newQuota.getBandwidthIn() with oldQuota.getBandwidthOut(), while every sibling line compares like fields. The claim is accurate and it is an obvious copy-paste typo. The method is reached via LoadResourceQuotaUpdaterTask.run (LoadResourceQuotaUpdaterTask.java:39) scheduled in PulsarService.java:1000, but only when the legacy SimpleLoadManagerImpl is the configured load manager (default is ModularLoadManager, and the wrapper's writeResourceQuotasToZooKeeper is a no-op-ish path). Upstream master (line 589), branch-4.2 (584) and branch-4.0 (584) all still have the identical typo; no upstream commit touches it. Impact: resource quota writes are skipped or spuriously made for bandwidthIn; quotas only feed the legacy load manager's placement heuristics, so the effect is slightly stale/extra quota znode writes. Severity low.
```text
ID: HV-7
REACHABLE: yes
FIRST_LINK: pulsar-broker/src/main/java/org/apache/pulsar/broker/loadbalance/LoadResourceQuotaUpdaterTask.java:39
PLAUSIBLE: yes
UPSTREAM: still-present-in-master
UPSTREAM_REF: none
BRANCHES_AFFECTED: master, branch-4.2, branch-4.0
SEVERITY: low
CONTRIBUTION: yes
ONE_LINE: SimpleLoadManagerImpl.compareAndWriteQuota compares new bandwidthIn against old bandwidthOut, so bandwidthIn changes can be missed and identical asymmetric quotas rewritten.
```
