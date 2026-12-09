# HV-7: compare inbound bandwidth with previous inbound bandwidth in quota update

## Bug description the run worked from

ID HV-7. Decide on your own: no user is present (headless run). Bug: pulsar-broker/src/main/java/org/apache/pulsar/broker/loadbalance/impl/SimpleLoadManagerImpl.java:587 compareAndWriteQuota: `Math.abs(newQuota.getBandwidthIn() - oldQuota.getBandwidthOut()) < RESOURCE_QUOTA_MIN_BANDWIDTH_IN` compares new inbound bandwidth to old OUTBOUND bandwidth; sibling lines compare like fields and timeSmoothQuota smooths bandwidthIn against oldQuota.getBandwidthIn(). Effect: real bandwidthIn changes not written (case old in/out 50000/200000 → new in 200000: 0 writes) and spurious writes for identical asymmetric quotas. 
