# HV-29: use the resolved sink archive to detect package URLs in sinks create/update

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests. You're the only one running Maven on pulsar-client-tools right now.

Bug (HV-29): pulsar-client-tools/src/main/java/org/apache/pulsar/admin/cli/CmdSinks.java, CreateSink.runCmd (~246) and UpdateSink.runCmd (~265) choose between createSinkWithUrl/updateSinkWithUrl and createSink/updateSink using the CLI field `archive` (Utils.isFunctionPackageUrlSupported(archive)) instead of the resolved sinkConfig.getArchive(). When the URL (http://, file://, function://, sink://) comes only from --sink-config-file, archive is null, so the command calls createSink(sinkConfig, url) and the admin client tries to upload a local file named after the URL ("File is not a normal file"). CmdSources' CreateSource/UpdateSource use sourceConfig.getArchive(). A verifier confirmed it and showed TestCmdSinks still passes 22/22 with the fix.

Tasks:
1. Add a NEW test class next to TestCmdSinks (pulsar-client-tools/src/test/java/org/apache/pulsar/admin/cli/), e.g. CmdSinksArchiveUrlConfigFileTest. With a mocked PulsarAdmin/Sinks (as TestCmdSinks does), use a YAML sink config whose archive is "http://example.invalid/my-sink.nar" (and minimal required fields), run CreateSink (and UpdateSink) with only the config file, and verify createSinkWithUrl(any(), eq(url)) / updateSinkWithUrl(any(), eq(url), any()) are called (check the exact method signatures). Confirm it fails on the current code. Add the ASF header and no explanatory comments.
2. Minimal fix: at both call sites use `sinkConfig.getArchive()` in the URL check and as the URL argument, mirroring CmdSources. Check that the non-URL branch still passes the right value (it should use sinkConfig.getArchive() too, as now). Nothing else.
3. Run: mvn -o -q test -pl pulsar-client-tools -Dtest='CmdSinksArchiveUrlConfigFileTest,TestCmdSinks,TestCmdSources' -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   and: mvn -o -q checkstyle:check -pl pulsar-client-tools -Dpulsar.basedir=/pulsar
4. Run `git add -N` on the new file.
Report: files, the main diff, the failure before the fix, and the results after it (per test class).
