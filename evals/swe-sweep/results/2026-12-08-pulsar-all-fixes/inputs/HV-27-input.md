# HV-27: keep outputSchemaType from the function config file when -st is not given

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests. You're the only one running Maven on pulsar-client-tools / pulsar-client-tools-test right now.

Bug (HV-27): pulsar-client-tools/src/main/java/org/apache/pulsar/admin/cli/CmdFunctions.java ~246 declares the `-st/--schema-type` option field as `protected String schemaType = "";`. In processArguments (~494-496), `if (null != schemaType) functionConfig.setOutputSchemaType(schemaType)` therefore always overwrites an outputSchemaType loaded from --function-config-file with "" when -st isn't passed (create/update/localrun). Every other optional override defaults to null. A verifier reproduced it (/tmp/stverify has a repro that builds the commands, parses `--function-config-file <yaml> --jar <dummy>`, and calls processArguments()).

Tasks:
1. Add a NEW test class next to the existing CmdFunctions tests (pulsar-client-tools-test/src/test/java/org/apache/pulsar/admin/cli/CmdFunctionsTest.java is the existing one; put the new class in the same package and module), e.g. CmdFunctionsSchemaTypeConfigFileTest. Write a YAML function config with outputSchemaType: avro (plus the minimal required fields), run the create (and update) command's processArguments path without -st (mirror how CmdFunctionsTest drives commands, e.g. cmd.run(new String[]{...}) with a mocked PulsarAdmin, or getCreater() + jcommander parse + processArguments()), and assert functionConfig.getOutputSchemaType() is "avro". Also assert that an explicit `-st json` still wins. Confirm it fails on the current code. Add the ASF header and no explanatory comments.
2. Minimal fix: `protected String schemaType;` (no default). Nothing else.
3. Run in one reactor so the test module sees the changed main code:
   mvn -o -q test -pl pulsar-client-tools,pulsar-client-tools-test -Dtest='CmdFunctionsSchemaTypeConfigFileTest,CmdFunctionsTest' -Dsurefire.failIfNoSpecifiedTests=false -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   and: mvn -o -q checkstyle:check -pl pulsar-client-tools -Dpulsar.basedir=/pulsar
4. Run `git add -N` on the new file.
Report: files, the failure before the fix, and the results after it (per test class, from surefire reports).
