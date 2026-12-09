Confirmed, and still present on master. In ProxyStats.generate(), the consumer loop does `nsStat.numberOfMsgDelivered += handler.getAndResetNumMsgsAcked()` (line 94 at v2.10.1, line 93 on master). The delivered counter is therefore filled from the ack counter, and the next line (`numberOfMsgsAcked += getAndResetNumMsgsAcked()`) then adds the freshly reset value, roughly 0. Net effect for the websocket proxy's per-namespace metrics: `ns_msg_deliver_rate` shows acks and `ns_msg_ack_rate` is near zero. The delivered counter is never read or reset by this code.

Reach: WebSocketService constructs ProxyStats (WebSocketService.java:97) and exposes getProxyStats(), which the stats REST endpoint WebSocketProxyStatsBase.java:41 calls for metrics.

Upstream: no commit since v2.10.1 touches the line (the file's later changes are logging, map type and JVM-metrics edits). master, branch-4.2 and branch-4.0 all still have `numberOfMsgDelivered += handler.getAndResetNumMsgsAcked()`. Impact is wrong monitoring numbers in the websocket proxy, with no data effect, so low.

ID: HV-6
REACHABLE: yes
FIRST_LINK: pulsar-websocket/src/main/java/org/apache/pulsar/websocket/admin/WebSocketProxyStatsBase.java:41
PLAUSIBLE: yes
UPSTREAM: still-present-in-master
UPSTREAM_REF: none
BRANCHES_AFFECTED: master, branch-4.2, branch-4.0
SEVERITY: low
CONTRIBUTION: yes
ONE_LINE: WebSocket ProxyStats adds the ack counter to the delivered-message metric (and then reads the ack counter after reset), so ns_msg_deliver_rate and ns_msg_ack_rate are wrong.
