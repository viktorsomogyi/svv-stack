Confirmed. At v2.10.1 SchemaDefinitionBuilderImpl.withProperties guards the JSR310 block with `containsKey(ALWAYS_ALLOW_NULL)` but reads JSR310_CONVERSION_ENABLED (lines 121-123), a copy-paste slip. A properties map holding only `__jsr310ConversionEnabled=true` is ignored. A map with `__alwaysAllowNull` but no JSR310 key makes parseBoolean(null) return false, resetting an earlier withJSR310ConversionEnabled(true). build() then writes the wrong value back into the properties.

Reach: AvroSchema.of(Class, Map) at AvroSchema.java:103 and JSONSchema.java:99 pass user properties to withProperties. The Functions TopicSchema does the same at TopicSchema.java:164.

Upstream a22700df66 (#20201, "SchemaDefinition handle JSR310_CONVERSION_ENABLED property") makes the same guard change. master, branch-4.2 and branch-4.0 all use `containsKey(JSR310_CONVERSION_ENABLED)`, so none is affected. The impact is JSR310 (java.time) logical types silently not applied for users who pass properties, a narrow schema-encoding mismatch, so low.

ID: HV-4
REACHABLE: yes
FIRST_LINK: pulsar-client/src/main/java/org/apache/pulsar/client/impl/schema/AvroSchema.java:103
PLAUSIBLE: yes
UPSTREAM: fixed-upstream-same-way
UPSTREAM_REF: a22700df66 [fix][client] SchemaDefinition handle JSR310_CONVERSION_ENABLED property (#20201)
BRANCHES_AFFECTED: none
SEVERITY: low
CONTRIBUTION: no
ONE_LINE: withProperties checked the ALWAYS_ALLOW_NULL key before reading the JSR310 flag, so the JSR310 property was ignored or reset; fixed upstream in #20201.
