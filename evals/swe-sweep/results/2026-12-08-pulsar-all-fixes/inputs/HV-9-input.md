# HV-9: emit valid Prometheus labels for system metrics with a cluster label

## Bug description the run worked from

ID HV-9. Decide on your own: no user is present (headless run). Bug: pulsar-broker-common/src/main/java/org/apache/pulsar/broker/stats/prometheus/PrometheusMetricsGeneratorUtils.java:63-84 generateSystemMetrics: the opening `{` (together with cluster="...") is only written when the sample has no `cluster` label; each label is then written with a leading `,`, and `} ` always closes. A default-registry sample that already has a `cluster` label is emitted as `name,cluster="own",topic="t1"} 1.0` — invalid Prometheus text exposition format (which the code claims to produce; the broker's own generator in PrometheusMetricsGenerator always writes `{cluster=` and skips duplicate cluster). Prometheus rejects the whole scrape.  Expected: always `{`, cluster label added only if missing, commas only between labels.
