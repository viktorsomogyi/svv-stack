At v2.10.1 `getPartition(index)` returned `this` whenever the name contained "-partition-" anywhere, so asking a partitioned name for a different partition silently returned the wrong topic. The run changed it to `endsWith("-partition-" + index)`. Upstream applied the identical change in 6e585acd7d (#19841, "Fix wrong logic of method TopicName.getPartition(int index)"), present on master, branch-4.2 and branch-4.0.

Callers in admin code (for example PersistentTopicsBase.java:300) pass the base topic, so the common path is unaffected; wrong results need a caller passing an already-partitioned name with a different index.

```text
ID: HV-7
REACHABLE: yes
FIRST_LINK: pulsar-broker/src/main/java/org/apache/pulsar/broker/admin/impl/PersistentTopicsBase.java:300
PLAUSIBLE: yes
UPSTREAM: fixed-upstream-same-way
UPSTREAM_REF: 6e585acd7d [fix] [broker] Fix wrong logic of method TopicName.getPartition(int index) (#19841)
BRANCHES_AFFECTED: none
SEVERITY: low
CONTRIBUTION: no
ONE_LINE: TopicName.getPartition returned itself for any partitioned name instead of only when it already was the requested partition.
```
