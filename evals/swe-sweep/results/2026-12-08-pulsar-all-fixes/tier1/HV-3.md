Confirmed. At v2.10.1, loadSequentialIdGenerator's else-branch writes INSTANCE_ID_KEY (RocksdbMetadataStore.java:265) instead of SEQUENTIAL_ID_KEY. It runs before loadInstanceId (lines 235-236). On a DB that never created a sequential node, every open resets the stored instance id to 0 and loadInstanceId then returns 1. The instance id never advances, so ephemeral nodes written by a previous process (`owner == 1`) stay visible after restart. get/getChildren filter on `owner != instanceId` (lines 388, 433). Once a sequential node is created, SEQUENTIAL_ID_KEY exists and the bug stops triggering, so the precondition is a rocksdb store with ephemeral nodes and no sequential node ever created.

Reach: MetadataStoreFactoryImpl.java:52 constructs it for `rocksdb://` URLs.

Upstream a4b7aaa616 (#26218, "Fix RocksdbMetadataStore instanceId not advancing across restarts") makes the same one-token fix. master, branch-4.2 and branch-4.0 all write SEQUENTIAL_ID_KEY at line ~267, so none is affected. Impact is stale ephemeral entries in a niche local store, so low.

ID: HV-3
REACHABLE: yes
FIRST_LINK: pulsar-metadata/src/main/java/org/apache/pulsar/metadata/impl/MetadataStoreFactoryImpl.java:52
PLAUSIBLE: yes
UPSTREAM: fixed-upstream-same-way
UPSTREAM_REF: a4b7aaa616 [fix][meta] Fix RocksdbMetadataStore instanceId not advancing across restarts (#26218)
BRANCHES_AFFECTED: none
SEVERITY: low
CONTRIBUTION: no
ONE_LINE: RocksdbMetadataStore reset the instance id key instead of initializing the sequential id key, so ephemeral nodes survived restarts; fixed upstream in #26218.
