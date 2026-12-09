# HV-3: initialize RocksDB sequential id key instead of resetting instance id

## Bug description the run worked from

ID HV-3. Decide on your own: no user is present (headless run). Bug: pulsar-metadata/src/main/java/org/apache/pulsar/metadata/impl/RocksdbMetadataStore.java:265 loadSequentialIdGenerator else-branch writes INSTANCE_ID_KEY instead of SEQUENTIAL_ID_KEY; since it runs before loadInstanceId (235-236), a store that never created a sequential node gets instanceId reset to 0 then 1 on every open, so ephemeral nodes from the previous process stay visible after restart (get/getChildren filter by owner != instanceId). Expected: ephemeral nodes of previous instances invisible after reopen. 
