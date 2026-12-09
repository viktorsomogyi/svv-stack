# HV-8: recalculate proxy connection and topic stats periodically

## Bug description the run worked from

ID HV-8. Decide on your own: no user is present (headless run). Bug: pulsar-proxy/src/main/java/org/apache/pulsar/proxy/server/ProxyService.java:179-191: the stats task (calculateRate() for each connection's inbound request rate and stats.calculate() for each topic) is scheduled with one-shot statsExecutor.schedule(..., 60, SECONDS) instead of periodically, so /proxy-stats connection and topic rates are computed only once and never refreshed. Rate.calculateRate() (pulsar-common Rate.java:56-70) is interval-based (sumThenReset / elapsed), evidently meant to run repeatedly. 
