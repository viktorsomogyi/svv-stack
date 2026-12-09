`GLOBAL_HEADER` is BROKER, BUNDLE, MSG/S, LONG/S, KB/S, MAX %, and the TOTAL row already puts long-term rate in column 3 and throughput in column 4. Per-broker rows at v2.10.1 had them swapped (throughput in LONG/S, long-term rate in KB/S). The run's swap is correct. All three maintained branches still carry the swapped assignment (master lines 200-201), and nothing upstream touched it.

Reachable via the `pulsar-perf monitor-brokers` tool (`bin/pulsar-perf:173` launches BrokerMonitor.main). Impact is a mislabeled column in a diagnostic CLI table.

```text
ID: HV-9
REACHABLE: yes
FIRST_LINK: bin/pulsar-perf:173
PLAUSIBLE: yes
UPSTREAM: still-present-in-master
UPSTREAM_REF: none
BRANCHES_AFFECTED: master, branch-4.2, branch-4.0
SEVERITY: low
CONTRIBUTION: yes
ONE_LINE: BrokerMonitor per-broker rows printed throughput and long-term rate in each other's columns relative to the LONG/S and KB/S header.
```
