The run moved `TimestampMicrosConversion` out of the non-JSR310 `else` branch so it registers in both modes, after the millis conversion. At v2.10.1, JSR310 mode registered only millis, so a timestamp-micros Instant field failed to encode there. This is plausible and matches Pulsar's intent.

Upstream made the identical change in b31c5a6a32 "[fix][client] Support LocalDateTime Conversion (#18334)" (Nov 2022). Its message says "move `TimestampMicrosConversion` to correct line". master, branch-4.2 and branch-4.0 all register micros after the if/else, so no maintained branch is affected.

Reachable via the schema writer: AvroWriter.java:44 calls AvroSchema.addLogicalTypeConversions with the jsr310 flag. The bug applies only when a user turns on JSR310 conversion and uses timestamp-micros, a narrow feature combination. Severity is low.

ID: HV-5
REACHABLE: yes
FIRST_LINK: pulsar-client/src/main/java/org/apache/pulsar/client/impl/schema/writer/AvroWriter.java:44
PLAUSIBLE: yes
UPSTREAM: fixed-upstream-same-way
UPSTREAM_REF: b31c5a6a32 [fix][client] Support LocalDateTime Conversion (#18334)
BRANCHES_AFFECTED: none
SEVERITY: low
CONTRIBUTION: no
ONE_LINE: JSR310 mode lacked the timestamp-micros conversion, which upstream fixed identically in #18334.
