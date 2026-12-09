At v2.10.1 ProxyService.start-time init (ProxyService.java:179-191) uses statsExecutor.schedule(..., 60, SECONDS), a one-shot, so connection and topic rates are computed once and never again. Reachable: ProxyServiceStarter.java:200 starts the service; the Rate objects are fed at ProxyConnection.java:241 and ParserProxyHandler.java:141/171 (topicStats only populated when proxy message parsing/log level is enabled), and consumed by the /proxy-stats endpoint. Master fixed it differently: 6c9601c7a5 "[fix][proxy] Keep proxy stats updates running after a failed run (#27289)" moved to scheduleAtFixedRate(catchingAndLoggingThrowables(this::updateStats), interval...) at ProxyService.java:264; an earlier commit introduced the periodic schedule. branch-4.2 and branch-4.0 still have the one-shot schedule at line 209. Impact is limited to proxy stats accuracy (rates stuck after 60s) in an opt-in stats feature.
```text
ID: HV-8
REACHABLE: yes
FIRST_LINK: pulsar-proxy/src/main/java/org/apache/pulsar/proxy/server/ProxyServiceStarter.java:200
PLAUSIBLE: yes
UPSTREAM: fixed-upstream-differently
UPSTREAM_REF: 6c9601c7a5 [fix][proxy] Keep proxy stats updates running after a failed run (#27289) (master now uses scheduleAtFixedRate)
BRANCHES_AFFECTED: branch-4.2, branch-4.0
SEVERITY: low
CONTRIBUTION: backport
ONE_LINE: The proxy stats task is scheduled once instead of periodically, so /proxy-stats connection and topic rates are never refreshed; master fixed it, 4.0 and 4.2 still have it.
```
