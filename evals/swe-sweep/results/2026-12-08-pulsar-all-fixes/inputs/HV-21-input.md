# HV-21: download the package by URL when updating a function from a package URL

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests. You're the only one running Maven on pulsar-functions/worker right now.

Bug (HV-21): pulsar-functions/worker/src/main/java/org/apache/pulsar/functions/worker/rest/api/FunctionsImpl.java ~323-325, updateFunction: `if (Utils.hasPackageTypePrefix(functionPkgUrl)) { componentPackageFile = downloadPackageFile(functionName); }` passes the function NAME instead of functionPkgUrl. registerFunction (~156) and the SinksImpl/SourcesImpl update paths pass the URL. With a real broker admin, packages().download("myfn", ...) throws IllegalArgumentException ("Invalid package name"), so updating a function from a function:// package URL always fails with 400.

Tasks:
1. Add a NEW test class next to the existing FunctionApiV3ResourceTest (find it under pulsar-functions/worker/src/test/java/.../rest/api/v3/), e.g. FunctionApiV3ResourceUpdatePackageUrlTest. Reuse the setup approach of FunctionApiV3ResourceTest.testUpdateFunctionSuccessWithPackageName (copy the needed setup into the new class; don't modify the existing test). Assert with Mockito `verify(mockedPackages).download(eq("function://public/default/test@v1" or the URL used), anyString())`. Confirm it fails on the current code because download was called with the function name. Add the ASF header and no explanatory comments.
2. Fix: `downloadPackageFile(functionPkgUrl)`. Nothing else.
3. Run: mvn -o -q test -pl pulsar-functions/worker -Dtest='FunctionApiV3ResourceUpdatePackageUrlTest,FunctionApiV3ResourceTest' -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   (Note: some FunctionApiV3ResourceTest tests fail at baseline because they need network downloads; compare any failures against `git stash` of the main change if unsure.)
   and: mvn -o -q checkstyle:check -pl pulsar-functions/worker -Dpulsar.basedir=/pulsar
4. Run `git add -N` on the new file.
Report: files, the failure before the fix, and the results after it (list any failing tests by name).
