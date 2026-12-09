# HV-10: return the updated value when MetadataCache retries after a bad version

## Bug description the run worked from

ID HV-10. Decide on your own: no user is present (headless run). Bug: pulsar-metadata/src/main/java/org/apache/pulsar/metadata/cache/impl/MetadataCacheImpl.java:292-311 executeWithRetry: on the BadVersionException retry path it does `op.get().thenAccept((c) -> result.complete(null))`, so readModifyUpdate/readModifyUpdateOrCreate complete with null instead of the new value when the first attempt hits a version conflict and the retry succeeds; the first-try path passes the value through (`result.complete(r)`) and existing tests assert the returned new value (MetadataCacheTest:270, :456). Return type CompletableFuture<T>. 
