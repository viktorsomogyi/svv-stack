# HV-34: use the metadata store operation timeout for namespace policy authorization

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests. You're the only one running Maven on pulsar-broker right now.

Bug (HV-34): pulsar-broker/src/main/java/org/apache/pulsar/broker/web/PulsarWebResource.java ~1007, the synchronous validateNamespacePolicyOperation uses `pulsar().getConfiguration().getZooKeeperOperationTimeoutSeconds()` as the timeout of `validateNamespacePolicyOperationAsync(...).get(timeout, SECONDS)`. That field is deprecated and defaults to -1 (ServiceConfiguration ~388, "Use metadataStoreOperationTimeoutSeconds"); getMetadataStoreOperationTimeoutSeconds() is the fallback-aware getter used by every sibling call (e.g. ~241, 263, 456). With -1, any authorization future that isn't already complete times out immediately, and the request fails with a 500 RestException. A verifier reproduced it with a harness: /tmp/hv-pwr (see its src for how PulsarWebResource was driven with mocked PulsarService/BrokerService/servlet request and a custom async AuthorizationProvider).

Tasks:
1. Add a NEW test class in pulsar-broker/src/test/java/org/apache/pulsar/broker/web/ (next to the existing PulsarWebResource tests, if any), e.g. PulsarWebResourceNamespacePolicyTimeoutTest. Drive validateNamespacePolicyOperation on a PulsarWebResource subclass/instance with mocks: authentication and authorization enabled in a real ServiceConfiguration (zooKeeperOperationTimeoutSeconds left at its default -1, metadataStoreOperationTimeoutSeconds default 30), and an AuthorizationService (mock or spy) whose allowNamespacePolicyOperationAsync returns a future completed shortly later on another thread (e.g. CompletableFuture.supplyAsync with a 100ms sleep, returning true). Set the client role/auth data as the code requires (check what clientAppId()/originalPrincipal()/clientAuthData() read: servlet request attributes). Assert the call doesn't throw. Confirm it fails on the current code with the timeout (RestException wrapping TimeoutException). Add the ASF header and no explanatory comments. Reuse the verifier's harness approach where helpful.
2. Fix: use getMetadataStoreOperationTimeoutSeconds() there. Nothing else.
3. Run: mvn -o -q test -pl pulsar-broker -Dtest='PulsarWebResourceNamespacePolicyTimeoutTest,PulsarWebResourceTest' -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false (drop PulsarWebResourceTest if it doesn't exist)
   and: mvn -o -q checkstyle:check -pl pulsar-broker -Dpulsar.basedir=/pulsar
4. Run `git add -N` on the new file.
Report: files, the failure before the fix, and the results after it.
