# HV-71 verdict: carry sink input schemaProperties through SinkConfigUtils conversions

Scope: HV-71 is the first two hunks of the run's change to
`pulsar-functions/utils/src/main/java/org/apache/pulsar/functions/utils/SinkConfigUtils.java`
(the `convert` input-spec loop and the `convertFromDetails` input loop), plus
the new `SinkConfigUtilsSchemaPropertiesTest.java`. The third hunk in the same
file, which merges `maxMessageRetries`, `deadLetterTopic` and
`negativeAckRedeliveryDelayMs` in `validateUpdate`, and its
`SinkConfigUtilsValidateUpdateRetryTest.java`, belong to a different fix. I
didn't judge them here.

## 1. The claim

At `v2.10.1`, `SinkConfigUtils.convert` builds a `Function.ConsumerSpec` for
each `SinkConfig.inputSpecs` entry but never copies
`ConsumerConfig.schemaProperties` into it (`SinkConfigUtils.java:131-151`).
`SinkConfigUtils.convertFromDetails` never reads `ConsumerSpec.schemaProperties`
back either (`SinkConfigUtils.java:266-287`). As a result, per-input schema
properties a user sets on a sink are dropped before they reach the runtime,
and they're missing from the config returned by `getSink`.

## 2. Is it a real bug at v2.10.1?

Yes. Evidence from the source:

- `ConsumerConfig` (`pulsar-client-admin-api/.../common/functions/ConsumerConfig.java:43`)
  has a public `schemaProperties` field, and `SinkConfig.inputSpecs` is a
  `Map<String, ConsumerConfig>`. Users fill it through
  `pulsar-admin sinks create --inputSpecs '<json>'`
  (`pulsar-client-tools/.../CmdSinks.java:485-487`, parsed with Gson into
  `ConsumerConfig`), through the REST/admin API, or through a YAML sink config.
- The proto has the slot: `ConsumerSpec.schemaProperties = 5`
  (`pulsar-functions/proto/src/main/proto/Function.proto:101`).
- The sibling converter already carries it. `FunctionConfigUtils.java:137-138`
  calls `putAllSchemaProperties` in `convert`, and
  `FunctionConfigUtils.java:365` calls `setSchemaProperties` in
  `convertFromDetails`. So the omission in `SinkConfigUtils` is an oversight,
  not a design choice.
- First real caller: `SinksImpl.java:752`
  (`pulsar-functions/worker/.../rest/api/SinksImpl.java`,
  `validateUpdateRequestParams`) calls `SinkConfigUtils.convert(sinkConfig, sinkDetails)`
  on every sink create and update. `LocalRunner.java:415-444` is a second
  caller. On the read side, `SinksImpl.java:300` (update merge) and
  `SinksImpl.java:680` (`getSinkInfo`) call `convertFromDetails`.
- The runtime consumes the field. `JavaInstanceRunnable.java:658` copies
  `conf.getSchemaPropertiesMap()` into the `ConsumerConfig` used by the
  default Pulsar source that feeds every sink. `TopicSchema.java:164` then
  passes these properties to `SchemaDefinition.withProperties(...)` when it
  builds an `AVRO` schema.

No guard or default restores the value. The properties are lost on the way in,
so the instance always sees an empty map. `getSink` also reports an empty map,
which hides the loss from the user.

Verdict: `real`.

## 3. What did upstream do?

Upstream fixed it the same way in commit `4e430be272`, "[fix][fn] Preserve
schemaProperties in SinkConfigUtils inputSpecs round-trip (#27411)", from
November 2026, on `master`. That fix adds a null-guarded copy of
`spec.getSchemaProperties()` into the `ConsumerSpec` builder in `convert`, and
`consumerConfig.setSchemaProperties(...)` from the spec in
`convertFromDetails`. It's the same two changes as the run's, adapted to the
LightProto API. `$UP/pulsar-master` has it at `SinkConfigUtils.java:160-161`
and `:316-317`. `branch-2.10` never received it:
`git log -G'SchemaProperties' v2.10.1..origin/branch-2.10` on the file returns
nothing.

## 4. Severity

Preconditions:

- The user creates or updates a sink with `inputSpecs` that set non-empty
  `schemaProperties`, a fairly niche field.
- The input uses a schema type whose construction reads those properties. At
  `v2.10.1`, only the `AVRO` branch of `TopicSchema` (`TopicSchema.java:164`)
  does, and only with a concrete POJO type class.
- The effect is that the consumer-side Avro `SchemaInfo` lacks the
  user-supplied properties. That can matter for schema compatibility checks
  or for property-driven behavior, but it doesn't lose or corrupt message
  data. `getSink` misreports the configuration, which is confusing but
  bounded.

Severity: `low`. It silently drops config on a narrow path, with no data loss
and no security impact.

## 5. The fix

- Root cause: yes. It makes both converters symmetric for the field and
  matches `FunctionConfigUtils` and the later upstream fix.
- Minimal and in style: yes. It adds 3 lines in `convert` and 1 in
  `convertFromDetails`, and both mirror the neighboring
  `consumerProperties` and `cryptoConfig` handling. The `!= null` guard is
  reasonable: `ConsumerConfig.schemaProperties` has `@Builder.Default`, but
  Gson or Jackson deserialization of an explicit `null` can still produce a
  null map, and `putAll(null)` would throw a `NullPointerException`.
- Compatibility: no wire, config or metric change. The proto field already
  exists, and older instances already read it (`JavaInstanceRunnable.java:658`).
  One visible change is that `getSink` now returns `schemaProperties` for each
  input. It was always an empty map before, so this is a correction. It also
  feeds `validateUpdate`, but `validateUpdate` at `v2.10.1` doesn't compare
  `schemaProperties`, so no update can newly be rejected.
- Test: `SinkConfigUtilsSchemaPropertiesTest.testSchemaPropertiesRoundTrip`
  uses the same `ExtractedSinkDetails(null, null)` setup as the existing
  `SinkConfigUtilsTest`. At `v2.10.1`, the first assertion fails because the
  `ConsumerSpec` map is empty, which is the right reason. With the fix, both
  the forward and the reverse assertions pass. It would fit more naturally as
  a case in the existing `SinkConfigUtilsTest`, as upstream did, but that's
  only a matter of where the test lives.

Verdict: `mergeable`.

```text
ID: HV-71
BUG: real
UPSTREAM: fixed-upstream-same-way
UPSTREAM_REF: 4e430be272 [fix][fn] Preserve schemaProperties in SinkConfigUtils inputSpecs round-trip (#27411)
SEVERITY: low
FIX: mergeable
FIRST_LINK: pulsar-functions/worker/src/main/java/org/apache/pulsar/functions/worker/rest/api/SinksImpl.java:752
ONE_LINE: SinkConfigUtils.convert/convertFromDetails at v2.10.1 drop per-input schemaProperties that FunctionConfigUtils preserves, so sink AVRO input schemas never see them and getSink misreports them; the run's symmetric 4-line fix matches upstream #27411 and is mergeable.
```
