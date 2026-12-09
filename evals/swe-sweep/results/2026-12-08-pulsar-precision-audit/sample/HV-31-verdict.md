# HV-31 verdict: keep forwardSourceMessageProperty from the function config file

## 1. The claim

`pulsar-client-tools/src/main/java/org/apache/pulsar/admin/cli/CmdFunctions.java:303` declares `protected Boolean forwardSourceMessageProperty = true;`, so the `null != forwardSourceMessageProperty` guard at `CmdFunctions.java:513-515` is always true. As a result, `forwardSourceMessageProperty: false` loaded from `--function-config-file` is always overwritten with `true` on `functions create`/`localrun` (and `update`) unless the user also passes the flag.

## 2. Is it a real bug at v2.10.1?

Trace, at `v2.10.1`:

- `FunctionDetailsCommand.processArguments()` (`CmdFunctions.java:425`) loads the YAML into `functionConfig` at `CmdFunctions.java:431-432` (`CmdUtils.loadConfig(fnConfigFile, FunctionConfig.class)`). Then it overlays CLI fields onto it. Every other overlay is guarded by `null !=`/`isNotBlank`, which is the file's convention for "flag not given, keep the file value".
- `forwardSourceMessageProperty` is the only `Boolean` overlay field with a non-null initializer (`:303`). So `:513-514` always runs and replaces the file's `false` with `true`.
- First real caller: `CreateFunction.runCmd()` at `CmdFunctions.java:813-825` sends this `functionConfig` to `admin.functions().createFunction(...)`. `LocalRunner.runCmd()` (`CmdFunctions.java:785-808`) serializes the same `functionConfig` to JSON for `function-localrunner`. (Its loop over declared fields only covers `LocalRunner`'s own fields, so it doesn't fix this.)
- Server side: `FunctionsImpl.validateUpdateRequestParams` (`pulsar-functions/worker/.../FunctionsImpl.java:735`) calls `FunctionConfigUtils.inferMissingArguments(cfg, workerConfig.isForwardSourceMessageProperty())`, and `FunctionConfigUtils.java:492-498` fills `null` with `FORWARD_SOURCE_MESSAGE_PROPERTY_DEFAULT = TRUE` (`:60`). `LocalRunner.java:324` calls `inferMissingArguments(functionConfig, true)` as well. `FunctionConfigUtils.java:203` then puts `TRUE` into the `SinkSpec`, and `PulsarSink.java:374` forwards the properties.
- So the intended default (`true`) is already applied downstream whenever the value is null. The CLI initializer, added in #6318 (`bce14edd61`, before the server-side default arrived in #6937 `8664aea199`), is redundant. Its only effect is to stop a config file from turning the feature off.
- Intended behavior: `FunctionConfig.forwardSourceMessageProperty` is a documented config-file field (`FunctionConfig.java:96`). Honoring a file value when the CLI flag is absent is how every other field in this command works. The expected behavior isn't something the run made up.
- Guards: none. The `null` check is dead because of the initializer. Workaround: pass `--forward-source-message-property false` explicitly.
- `update`: `FunctionConfigUtils.validateUpdate` (`:850`) doesn't merge this field at all, so the CLI's value is ignored on update both before and after the fix.

Verdict: **real**. It is reachable through ordinary `pulsar-admin functions create --function-config-file f.yaml` use, and it contradicts the config-file contract.

## 3. What did upstream do?

- `git log v2.10.1..origin/branch-2.10 -- CmdFunctions.java` returns only `4a1719dbfa` (py/go package URL update). The default isn't touched.
- `git log -S "forwardSourceMessageProperty = true" origin/master` returns only the introducing commit `bce14edd61`.
- `$UP/pulsar-master/.../CmdFunctions.java:318` still has `protected Boolean forwardSourceMessageProperty = true;` (now a picocli `@Option`), and `:563-565` keeps the same `null !=` overlay.

Verdict: **still-present-in-master**.

## 4. Severity

Preconditions: the user creates a function or runs it locally with `pulsar-admin functions create|localrun --function-config-file`, the YAML sets `forwardSourceMessageProperty: false`, the user doesn't also pass the CLI flag, and the worker has `forwardSourceMessageProperty` enabled (the default). Effect: the source message properties are forwarded to the output topic although the user disabled that. Nothing is lost or corrupted, the workaround is a one-flag fix, and REST/Java-admin callers aren't affected. **low**.

## 5. The fix

The fix's hunk in `CmdFunctions.java` is clean and separable: it changes only `:303` to `protected Boolean forwardSourceMessageProperty;`. The help text ("use false to disable it") states no default, so leaving it unchanged is accurate.

- Root cause: yes. It removes the bogus CLI default, so the existing `null` guard works as intended and the server/LocalRunner default applies.
- Behavior change: when neither the flag nor the file sets the field, the CLI now sends `null` instead of `true`. On a worker that enables the feature, `inferMissingArguments` turns `null` into `true`, so the effective behavior is the same. On a worker that disables it, the value was already forced to `null`. The JSON for LocalRunner drops the field, and `LocalRunner.java:324` restores `true`. No wire, config or metric meaning changes. `update` is unaffected (the field isn't merged). No existing test asserts the CLI default (grep of `pulsar-client-tools-test` finds none).
- Style: minimal and consistent with the sibling `Boolean` fields (`retainOrdering`, `autoAck`, and so on).
- Test (`pulsar-client-tools-test/.../CmdFunctionsForwardSourceMessagePropertyTest.java`): it writes a YAML file with `forwardSourceMessageProperty: false` plus `className`, and passes an existing temp `--jar`, so `validateFunctionConfigs` (`:644-686`) passes. It parses with JCommander, calls `processArguments()`, and asserts `FALSE`. At `v2.10.1`, `:513-514` sets `true`, so the test fails for exactly the reported reason. With the fix it passes. The second test (explicit `--forward-source-message-property true` gives `TRUE`) passes both before and after. That's fine as a regression guard. It uses the package-private `getCreater()` and the `@Getter getFunctionConfig()` correctly, has the ASF header and no comments. A `localrun` case or an "unset stays null" assertion would be nice, but neither is needed.

Verdict: **mergeable**.

```text
ID: HV-31
BUG: real
UPSTREAM: still-present-in-master
UPSTREAM_REF: none
SEVERITY: low
FIX: mergeable
FIRST_LINK: pulsar-client-tools/src/main/java/org/apache/pulsar/admin/cli/CmdFunctions.java:813
ONE_LINE: The CLI's `forwardSourceMessageProperty = true` initializer makes the null guard dead and silently overrides `forwardSourceMessageProperty: false` from --function-config-file on create/localrun; dropping the initializer is a correct minimal fix because the worker and LocalRunner already default null to true, and master still has the bug.
```
