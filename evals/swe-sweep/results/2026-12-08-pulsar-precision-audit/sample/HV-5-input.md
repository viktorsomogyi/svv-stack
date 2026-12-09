# HV-5: register timestamp-micros conversion when JSR310 conversion is enabled

## Commit message written by the run

HV-5: register timestamp-micros conversion when JSR310 conversion is enabled

addLogicalTypeConversions registered TimestampMicrosConversion only in
the non-JSR310 branch, so Instant fields typed as timestamp-micros could
not be serialized with JSR310 conversion enabled. Register it after the
mode-specific conversions so timestamp-millis keeps priority for plain
Instant fields in JSR310 mode.

## Bug description the run worked from

ID HV-5. Decide on your own: no user is present (headless run). Bug: pulsar-client/src/main/java/org/apache/pulsar/client/impl/schema/AvroSchema.java:118-129 addLogicalTypeConversions: when jsr310ConversionEnabled is true only TimestampMillisConversion is registered; TimestampMicrosConversion is only registered in the else branch. The comment "The conversion that is registered first is higher priority than the registered later" shows micros was meant to be registered after millis in both modes. Effect: POJO with Instant field annotated @AvroSchema timestamp-micros fails encode with "Unknown datum type java.time.Instant" when JSR310 enabled (works in default mode). testTimestampWithJsr310Conversion unaffected).
