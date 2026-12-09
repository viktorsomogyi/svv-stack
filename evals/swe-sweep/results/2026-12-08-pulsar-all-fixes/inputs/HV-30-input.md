# HV-30: support py and go package URLs in functions update

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests. You're the only one running Maven on pulsar-client-tools / pulsar-client-tools-test right now.

Bug (HV-30): pulsar-client-tools/src/main/java/org/apache/pulsar/admin/cli/CmdFunctions.java, UpdateFunction.runCmd (~981-985) only checks Utils.isFunctionPackageUrlSupported(functionConfig.getJar()) to choose updateFunctionWithUrl. CreateFunction.runCmd (~816-824) checks jar, py and go. So `functions update --py http://.../f.py` (or --go, or py/go from the config file) calls updateFunction(functionConfig, userCodeFile, updateOptions) with the URL as a local file name, and the admin client fails ("File is not a normal file"). A verifier reproduced it.

Tasks:
1. Add a NEW test class next to CmdFunctionsTest (pulsar-client-tools-test/src/test/java/org/apache/pulsar/admin/cli/), e.g. CmdFunctionsUpdatePackageUrlTest. Following CmdFunctionsTest's patterns (mocked PulsarAdmin/Functions, running `update` via cmd.run(new String[]{...})), run `update --py <http url> --className ... --tenant ... --namespace ... --name ...` and `update --go <function:// url> ...`, and verify functions.updateFunctionWithUrl(any(FunctionConfig.class), eq(url), any(UpdateOptions.class)) is called (check the exact signature; CmdFunctionsTest has URL constants such as URL_WITH_PY / PACKAGE_GO_URL you can mirror). Confirm it fails on the current code. Add the ASF header and no explanatory comments.
2. Minimal fix in UpdateFunction.runCmd: mirror CreateFunction, i.e. if the jar is a supported URL use it; else if py is, use py; else if go is, use go; else updateFunction(functionConfig, userCodeFile, updateOptions). Nothing else.
3. Run in one reactor: mvn -o -q test -pl pulsar-client-tools,pulsar-client-tools-test -Dtest='CmdFunctionsUpdatePackageUrlTest,CmdFunctionsTest' -Dsurefire.failIfNoSpecifiedTests=false -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   and: mvn -o -q checkstyle:check -pl pulsar-client-tools -Dpulsar.basedir=/pulsar
4. Run `git add -N` on the new file.
Report: files, the main diff, the failure before the fix, and the results after it (per test class).
