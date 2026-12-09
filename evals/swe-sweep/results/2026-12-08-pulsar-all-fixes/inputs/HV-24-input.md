# HV-24: register the namespace with the new resource group when it is switched

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests. You're the only one running Maven on pulsar-broker right now.

Bug (HV-24): pulsar-broker/src/main/java/org/apache/pulsar/broker/resourcegroup/ResourceGroupNamespaceConfigListener.java ~104-133, reconcileNamespaceResourceGroup: when a namespace's resource_group_name changes from A to B (current != null with a different name), only `delete = true` is set. So unRegisterNameSpace(A) runs but registerNameSpace(B) never does (add is only set when current == null). The namespace ends up with no resource group until some unrelated later policy event. registerNameSpace rejects a namespace that already has an RG, which is why delete runs before add.

Tasks:
1. Add a NEW test class next to ResourceGroupConfigListenerTest (pulsar-broker/src/test/java/org/apache/pulsar/broker/resourcegroup/), e.g. ResourceGroupNamespaceSwitchTest. Prefer the cheapest setup that exercises the real listener logic: if reconcileNamespaceResourceGroup / updateNamespaceResourceGroup can be driven with a mocked ResourceGroupService plus real or mocked objects without starting a broker, do that. Otherwise reuse ResourceGroupConfigListenerTest's MockedPulsarServiceBaseTest setup: create RGs A and B, set a namespace to A, wait until it's registered, set it to B, and assert with Awaitility that getNamespaceResourceGroup(ns) becomes B. Confirm it fails on the current code for this reason. Add the ASF header and no explanatory comments.
2. Minimal fix: in the branch where current != null and the name differs, also set `add = true`. Nothing else.
3. Run the new test plus ResourceGroupConfigListenerTest:
   mvn -o -q test -pl pulsar-broker -Dtest='ResourceGroupNamespaceSwitchTest,ResourceGroupConfigListenerTest' -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   and also ResourceGroupServiceTest and ResourceGroupsTest if present (in the same command or separately), plus checkstyle: mvn -o -q checkstyle:check -pl pulsar-broker -Dpulsar.basedir=/pulsar
4. Run `git add -N` on the new file.
Report: files, the main diff, the failure before the fix, and the results after it.
