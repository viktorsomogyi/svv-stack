# HV-23: open function state tables in the request's state namespace

## Commit message written by the run

HV-23: open function state tables in the request's state namespace

The worker's REST state endpoints build one StorageClient lazily with
the namespace of the first request and then called openTable(name),
which resolves against that default namespace. Querying or putting
state for a function in any other tenant/namespace therefore hit the
first namespace (404, or another function's state). Pass the request's
state namespace explicitly.

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests. You're the only one running Maven on pulsar-functions/worker right now.

Bug (HV-23): pulsar-functions/worker/src/main/java/org/apache/pulsar/functions/worker/rest/api/ComponentImpl.java. The field `storageClient` (~118, AtomicReference<StorageClient>) is lazily built once in getFunctionState (~1088-1104) / putFunctionState (~1179-1200) with `.withNamespace(tableNs)` from the FIRST request's tenant/namespace (tableNs = getStateNamespace(tenant, namespace)). Later calls use `storageClient.get().openTable(tableName)` with tableName = functionName, and StorageClient.openTable(String) resolves against the builder's default namespace. So state queries/puts for functions in any other tenant/namespace go to the first namespace (404, or reading/writing a same-named function's state in another tenant). StorageClient also has `openTable(String namespace, String table)`.

Tasks:
1. Add a NEW test class next to the existing tests for ComponentImpl/FunctionsImpl (e.g. pulsar-functions/worker/src/test/java/org/apache/pulsar/functions/worker/rest/api/ComponentImplStateNamespaceTest.java; look at existing tests such as FunctionsImplTest or the v3 resource tests to see how FunctionsImpl/ComponentImpl is constructed with a mocked PulsarWorkerService). Inject a mocked StorageClient into the `storageClient` AtomicReference via reflection (so no real client is built), stub openTable(...) to return a completed future of a mocked Table, and make the needed authorization/metadata mocks pass (function exists, etc.). Call getFunctionState (or putFunctionState) for tenant-a/ns1/fn and then tenant-b/ns2/fn. Verify openTable is called with each request's own state namespace (use the same helper the code uses to compute it, e.g. FunctionCommon.getStateNamespace). Confirm it fails on the current code for this reason. Add the ASF header and no explanatory comments.
2. Minimal fix: at both call sites use `storageClient.get().openTable(tableNs, tableName)`. Keep the lazy client construction as is. Nothing else.
3. Run: mvn -o -q test -pl pulsar-functions/worker -Dtest='ComponentImplStateNamespaceTest' -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   Then run the full worker module once: mvn -o test -pl pulsar-functions/worker -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false -Dmaven.test.failure.ignore=true  and list the failing tests (testDownloadFunctionHttpUrl in V2/V3 resource tests fail at baseline because they need network).
4. Run `git add -N` on the new file.
Report: files, the main diff, the failure before the fix, and the results after it.
