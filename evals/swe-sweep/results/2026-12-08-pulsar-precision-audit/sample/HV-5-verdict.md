# HV-5 verdict: TimestampMicrosConversion missing when JSR310 conversion is enabled

## 1. The claim

At `v2.10.1`, `AvroSchema.addLogicalTypeConversions`
(`pulsar-client/src/main/java/org/apache/pulsar/client/impl/schema/AvroSchema.java:118-129`)
registers `TimeConversions.TimestampMicrosConversion` only in the non-JSR310 `else`
branch (line 128), so with `jsr310ConversionEnabled=true` there is no conversion
for the `timestamp-micros` logical type. A POJO whose `Instant` field carries a
`timestamp-micros` schema (through `@org.apache.avro.reflect.AvroSchema` or a JSON
definition) then fails to encode with "Unknown datum type java.time.Instant", and
fails to decode the same way.

## 2. Is it a real bug at `v2.10.1`?

Code at `v2.10.1` (lines 115-130): in JSR310 mode it registers Date, TimeMillis,
TimeMicros, TimestampMillis and UUID, and no TimestampMicros. In non-JSR310 mode
it registers the Joda `TimestampConversion` (`timestamp-millis`, `DateTime`) and
then `TimestampMicrosConversion` (`timestamp-micros`, `Instant`).

How it is reached:

- `AvroSchema.of(SchemaDefinition)` -> `new AvroSchema<>(schemaInfo, ...)` at
  `AvroSchema.java:95` -> constructor `AvroSchema.java:59`
  `new AvroWriter<>(schema, jsr310ConversionEnabled)` ->
  `pulsar-client/src/main/java/org/apache/pulsar/client/impl/schema/writer/AvroWriter.java:44`
  `AvroSchema.addLogicalTypeConversions(reflectData, jsr310ConversionEnabled)`.
- Read side: `AvroSchema.java:57` `MultiVersionAvroReader` -> `reader/AvroReader.java:51`
  and `:63`, which use the same method.
- Schema derivation: `util/SchemaUtil.java:94`.
- `jsr310ConversionEnabled` comes from `SchemaDefinitionBuilder.withJSR310ConversionEnabled(true)`,
  which is stored as the `__jsr310ConversionEnabled` schema property and read back in
  `SchemaUtil.java:35-38` (default `false`). It is a public, documented builder option.

Mechanics in Avro 1.10.2 (the version pinned in `pom.xml:148`):
`GenericData.addLogicalTypeConversion` keys conversions by logical-type name and
by converted class, keeping registration order per class, so the first one
registered for `Instant` is the one schema derivation uses. When the field schema is
`["null", {"type":"long","logicalType":"timestamp-micros"}]`, the writer calls
`resolveUnion`, which finds no `timestamp-micros` conversion for `Instant`. It then
calls `getSchemaName(Instant)`, which throws `AvroRuntimeException("Unknown datum
type java.time.Instant")`. `AvroWriter.write` wraps that in
`SchemaSerializationException`. On decode, the conversion lookup by name
(`timestamp-micros`) also finds nothing, so a raw `Long` lands where an `Instant`
should be.

Intent: up to `v2.10.0`, `TimestampMicrosConversion` was registered
unconditionally, before the mode branch (`git show v2.10.0:<path>`, line 118).
Issue #15858 / PR #15863 ("Fix avro conversion order of registration",
cherry-picked into 2.10 as `784c9c83be`) moved it so that `timestamp-millis` wins
for plain `Instant` fields in JSR310 mode. The added comment ("registered first is
higher priority") shows the intent was to reorder, not to drop micros. Placing it
in the `else` branch alone removed `timestamp-micros` support in JSR310 mode. That
is a regression that `v2.10.1` introduced. Upstream later confirmed this by moving
the line out of the `else` branch ("move `TimestampMicrosConversion` to correct line").

Verdict: **real**. It is reachable through public API with a documented option,
and it contradicts the behavior Pulsar had before and restored later.

## 3. What did upstream do?

- master: `b31c5a6a32 [fix][client] Support LocalDateTime Conversion (#18334)`.
  Its second bullet, "move `TimestampMicrosConversion` to correct line", moves
  the registration from the `else` branch to after the `if/else` and before
  `UUIDConversion`. This placement is identical to the run's patch. In
  `$UP/pulsar-master` the code has the same structure (it also adds the
  LocalTimestamp conversions).
- branch-2.10: cherry-picked as `7a76c773a8` and first released in `v2.10.3`.

Verdict: **fixed-upstream-same-way**.

## 4. Severity

Preconditions:

- A Java client with `withJSR310ConversionEnabled(true)` (opt-in, default false).
- An `Instant` field whose Avro schema is `timestamp-micros`. That happens with an
  explicit `@AvroSchema` annotation, a `withJsonDef` schema, or a POJO reader schema
  that declares micros. Plain `Instant` fields get `timestamp-millis` in this mode
  and are unaffected.
- Client version 2.10.1 or 2.10.2, since the regression was fixed in 2.10.3.

Impact: the failure is loud and deterministic, a `SchemaSerializationException`
on encode or a failure on decode. There is no silent corruption. It affects a
narrow combination of options, and users on that combination who upgraded from
2.10.0 lose a feature. Severity: **low**.

## 5. The fix

- The diff moves one line, `reflectData.addLogicalTypeConversion(new
  TimeConversions.TimestampMicrosConversion())`, from the end of the `else`
  branch to just after the `if/else`. That fixes the root cause.
- Non-JSR310 mode: registration order is unchanged (Joda `TimestampConversion`,
  then micros, then UUID), so behavior is identical.
- JSR310 mode: micros is registered after `TimestampMillisConversion`, so
  `getConversionByClass(Instant.class)` still returns millis. Plain `Instant`
  fields keep the `timestamp-millis` schema, so #15858 does not regress. No wire
  format, configuration or metric changes beyond restoring support for the micros
  logical type.
- Minimal and in the style of the surrounding code. Byte-for-byte the same as
  upstream's eventual fix.
- Test `AvroSchemaJsr310TimestampMicrosTest`:
  - It asserts that the derived schema for the plain field is `timestamp-millis`,
    which guards #15858. Index 1 of the `[null, ...]` union is correct for the
    default `alwaysAllowNull`.
  - It round-trips an `@AvroSchema` micros `Instant`
    (`469123000` ns, exact to the microsecond) and a millis `Instant`.
  - At `v2.10.1`, `schema.encode` throws through the `resolveUnion` ->
    `getSchemaName` path described above, so it fails for the right reason.
  - With the fix, `TimestampMicrosConversion.toLong` / `fromLong` round-trips
    exactly, and `MultiVersionAvroReader` -> `AvroReader` uses the same
    conversions with the POJO class loader, so the test passes.
  - Minor: the test could live in the existing `AvroSchemaTest`, but a separate
    class is acceptable.

Verdict: **mergeable**.

```text
ID: HV-5
BUG: real
UPSTREAM: fixed-upstream-same-way
UPSTREAM_REF: b31c5a6a32 [fix][client] Support LocalDateTime Conversion (#18334) (branch-2.10: 7a76c773a8, released in 2.10.3)
SEVERITY: low
FIX: mergeable
FIRST_LINK: pulsar-client/src/main/java/org/apache/pulsar/client/impl/schema/writer/AvroWriter.java:44
ONE_LINE: The 2.10.1 cherry-pick of #15863 dropped TimestampMicrosConversion in JSR310 mode, so Instant fields with a timestamp-micros schema fail to encode or decode; the run's one-line move after the if/else matches upstream's fix in #18334 exactly and keeps timestamp-millis priority for plain Instant fields.
```
