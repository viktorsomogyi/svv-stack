# HV-16: add moved bundle load to least loaded broker in DeviationShedder

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests.

Bug (HV-16): pulsar-broker/src/main/java/org/apache/pulsar/broker/loadbalance/impl/DeviationShedder.java, findBundlesForUnloading, ~line 137. When a bundle with load `loadIncurred` is moved from the most loaded broker to the least loaded one, the simulated new loads are `newHighLoad = highestValue - loadIncurred` (correct) and `newLowLoad = leastValue - loadIncurred` (wrong: the receiving broker gains load, so it should be `leastValue + loadIncurred`). The mean is computed once ("Mean cannot change by just moving around bundles"), but the subtraction removes load from the system. That corrupts the standard deviation update and the broker ordering, so too many or wrong bundles get selected.

Tasks:
1. Add a NEW test class next to the existing load balance tests, pulsar-broker/src/test/java/org/apache/pulsar/broker/loadbalance/impl/DeviationShedderTest.java (check that it doesn't already exist; if it does, choose another name). DeviationShedder is abstract with no in-tree subclass. Write a minimal concrete subclass inside the test (brokerValue, bundleValue, getDeviationThreshold). Build LoadData/BrokerData/LocalBrokerData with bundles so that, with the correct `+`, the shedder selects a specific expected set of bundles, and with `-` it selects a different (wrong) set. Example idea: brokers A=10 (bundles of 4,3,3), B=0, C=5 (bundle 5), threshold ~1.0. Compute the expected results by hand for both variants and assert the exact result multimap. Use the TestNG conventions of neighboring tests. Add the ASF license header and no explanatory comments. Run it and confirm it fails on the current code because of this bug.
2. Fix: change `-` to `+` in newLowLoad. Nothing else.
3. Run the test with: mvn -o -q test -pl pulsar-broker -Dtest=DeviationShedderTest -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   Also run the existing load-shedding tests in the same package (e.g. ThresholdShedderTest, OverloadShedderTest, UniformLoadShedderTest if present), plus checkstyle: mvn -o -q checkstyle:check -pl pulsar-broker -Dpulsar.basedir=/pulsar
4. Run `git add -N` on the new file.
Report: files, the failure output before the fix, the expected values with brief reasoning, and the results after the fix.
