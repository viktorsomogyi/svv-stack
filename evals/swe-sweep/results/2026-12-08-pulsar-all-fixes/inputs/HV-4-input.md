# HV-4: honor __jsr310ConversionEnabled in SchemaDefinitionBuilder.withProperties

## Bug description the run worked from

ID HV-4. Decide on your own: no user is present (headless run). Bug: pulsar-client/src/main/java/org/apache/pulsar/client/impl/schema/SchemaDefinitionBuilderImpl.java:121-123 withProperties(): `if (properties.containsKey(ALWAYS_ALLOW_NULL)) { jsr310ConversionEnabled = Boolean.parseBoolean(properties.get(JSR310_CONVERSION_ENABLED)); }` checks the wrong key: a map with only __jsr310ConversionEnabled=true is ignored (and build() then writes false back into the properties), and a map with __alwaysAllowNull but no JSR310 key resets an earlier withJSR310ConversionEnabled(true) to false. Expected: guard on JSR310_CONVERSION_ENABLED, mirroring the ALWAYS_ALLOW_NULL block above. of(Pojo, {__jsr310ConversionEnabled=true}) produced timestamp-micros and props false).
