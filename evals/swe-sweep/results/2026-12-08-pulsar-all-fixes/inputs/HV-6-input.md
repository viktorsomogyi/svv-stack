# HV-6: report delivered message count in namespace proxy stats

## Bug description the run worked from

ID HV-6. Decide on your own: no user is present (headless run). Bug: pulsar-websocket/src/main/java/org/apache/pulsar/websocket/stats/ProxyStats.java:94 in generate(): `nsStat.numberOfMsgDelivered += handler.getAndResetNumMsgsAcked();` should call getAndResetNumMsgsDelivered(); as a result ns_msg_deliver_rate reports the ack count, and line 96 `numberOfMsgsAcked += handler.getAndResetNumMsgsAcked()` always adds ~0 because the counter was just reset; getAndResetNumMsgsDelivered() (ConsumerHandler:377) is never called. 
