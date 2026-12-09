# HV-11: reject reader key hash range end of 65536

## Bug description the run worked from

ID HV-11. Decide on your own: no user is present (headless run). Bug: pulsar-client/src/main/java/org/apache/pulsar/client/impl/ReaderBuilderImpl.java:212 keyHashRange(Range...) checks `range1.getEnd() > DEFAULT_HASH_RANGE_SIZE` (65536), so an end of 65536 is accepted; ReaderBuilder Javadoc (pulsar-client-api ReaderBuilder.java:276) says "the max end of the range should be less than or equal to 65535", the error message says "Ranges must be [0, 65535]", and KeySharedPolicy.validate uses `>=`. 
