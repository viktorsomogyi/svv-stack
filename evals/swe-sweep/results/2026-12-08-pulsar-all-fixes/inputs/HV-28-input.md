# HV-28: keep maxMessageRetries from the sink config file when --max-redeliver-count is not given

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests. You're the only one running Maven on pulsar-client-tools right now.

Bug (HV-28): pulsar-client-tools/src/main/java/org/apache/pulsar/admin/cli/CmdSinks.java ~490, in SinkDetailsCommand.processArguments: `sinkConfig.setMaxMessageRetries(maxMessageRetries);` is unconditional, while the CLI field `Integer maxMessageRetries` (--max-redeliver-count) has no default and the neighboring deadLetterTopic line is null-guarded (and CmdFunctions guards the same field). So maxMessageRetries from --sink-config-file is overwritten with null when the flag isn't given on create/update/localrun, and the YAML dead-letter retry policy is dropped.

Tasks:
1. Add a NEW test class next to TestCmdSinks (pulsar-client-tools/src/test/java/org/apache/pulsar/admin/cli/), e.g. CmdSinksMaxMessageRetriesConfigFileTest. Write a YAML sink config with maxMessageRetries: 5 and deadLetterTopic: dlq (plus the minimal required fields), drive CreateSink's processArguments the way TestCmdSinks does (it sets package-private fields directly, or parses args), and assert that sinkConfig.getMaxMessageRetries() == 5. Also assert that the flag overrides the file value. Confirm it fails on the current code. Add the ASF header and no explanatory comments.
2. Minimal fix: wrap it with `if (null != maxMessageRetries) { ... }` like the neighboring lines. Nothing else.
3. Run: mvn -o -q test -pl pulsar-client-tools -Dtest='CmdSinksMaxMessageRetriesConfigFileTest,TestCmdSinks' -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   and: mvn -o -q checkstyle:check -pl pulsar-client-tools -Dpulsar.basedir=/pulsar
4. Run `git add -N` on the new file.
Report: files, the failure before the fix, and the results after it (per test class from surefire reports).
