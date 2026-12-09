# HV-9 upstream and severity check

At v2.10.1 `PrometheusMetricsGeneratorUtils.generateSystemMetrics` (lines 55-95) writes `{cluster="..."` only when the sample lacks a `cluster` label, then writes `,name="v"` per label and closes with `} `. A sample that already has `cluster` therefore yields `name,cluster="x"} 1.0`, invalid text format. The claim is accurate. The run's patch always writes `{`, tracks `hasLabel`, and writes commas only between labels.

Reachability of the function: `PrometheusMetricsGenerator.java:107` calls it on every `/metrics` scrape. Reaching the faulty branch needs a sample with a `cluster` label in `CollectorRegistry.defaultRegistry`. In stock Pulsar I found none: `WorkerStatsManager` (labels `{"cluster"}`) and the function `ComponentStatsManager` use private registries, and only the JVM direct-memory gauges go to the default registry. So only custom code, protocol handlers or plugins registering such metrics trigger it.

Upstream fixed it in 518cdcd9c2 "[fix][metrics]wrong metrics text generated when label_cluster specified (#17704)" (Sep 2022): always write `{`, cluster label only if absent, comma only if labels follow. Equivalent result. It is in branch-4.0, branch-4.2 and master (master later moved the logic into LegacyPrometheusMetricsWriter, still guarded by `contains("cluster")`).

ID: HV-9
REACHABLE: yes
FIRST_LINK: pulsar-broker/src/main/java/org/apache/pulsar/broker/stats/prometheus/PrometheusMetricsGenerator.java:107
PLAUSIBLE: yes
UPSTREAM: fixed-upstream-same-way
UPSTREAM_REF: 518cdcd9c2 [fix][metrics]wrong metrics text generated when label_cluster specified (#17704)
BRANCHES_AFFECTED: none
SEVERITY: low
CONTRIBUTION: no
ONE_LINE: generateSystemMetrics emitted invalid Prometheus text for default-registry samples already carrying a cluster label; fixed upstream in #17704.
