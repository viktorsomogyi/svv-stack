# HV-31: keep forwardSourceMessageProperty from the function config file

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests. You're the only one running Maven on pulsar-client-tools / pulsar-client-tools-test right now.

Bug (HV-31): pulsar-client-tools/src/main/java/org/apache/pulsar/admin/cli/CmdFunctions.java ~303 declares `protected Boolean forwardSourceMessageProperty = true;` for --forward-source-message-property, and ~513-515 does `if (null != forwardSourceMessageProperty) functionConfig.setForwardSourceMessageProperty(...)`. The field is never null, so `forwardSourceMessageProperty: false` from --function-config-file is always overwritten with true on create/localrun. The feature's default (true) is applied on the server/runner side when the value is null (FunctionConfigUtils.inferMissingArguments; LocalRunner calls it too), so the CLI default isn't needed.

Tasks:
1. Add a NEW test class next to CmdFunctionsTest (pulsar-client-tools-test/src/test/java/org/apache/pulsar/admin/cli/), e.g. CmdFunctionsForwardSourceMessagePropertyTest. Write a YAML function config with forwardSourceMessageProperty: false (and the minimal required fields), run the create command's processArguments without the flag (as CmdFunctionsSchemaTypeConfigFileTest in the same dir does: getCreater(), JCommander parse of `--function-config-file <yaml> --jar <dummy jar>`, processArguments()), and assert functionConfig.getForwardSourceMessageProperty() is FALSE. Also assert that the explicit flag `--forward-source-message-property true` gives TRUE. Confirm the first assertion fails on the current code. Add the ASF header and no explanatory comments.
2. Minimal fix: `protected Boolean forwardSourceMessageProperty;` (no default). Check the option's description/help text: if it states a default, keep the text accurate (the effective default stays true via the server). Nothing else.
3. Run in one reactor: mvn -o -q test -pl pulsar-client-tools,pulsar-client-tools-test -Dtest='CmdFunctionsForwardSourceMessagePropertyTest,CmdFunctionsTest' -Dsurefire.failIfNoSpecifiedTests=false -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   and: mvn -o -q checkstyle:check -pl pulsar-client-tools -Dpulsar.basedir=/pulsar
4. Run `git add -N` on the new file.
Report: files, the main diff, the failure before the fix, and the results after it (per test class).
