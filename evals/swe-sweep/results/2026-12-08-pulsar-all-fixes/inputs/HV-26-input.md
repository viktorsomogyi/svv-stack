# HV-26: forward onFilter to NAR-loaded broker interceptors

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests. You're the only one running Maven on pulsar-broker right now.

Bug (HV-26): pulsar-broker/src/main/java/org/apache/pulsar/broker/intercept/BrokerInterceptors.java and BrokerInterceptorWithClassLoader.java forward every BrokerInterceptor hook (beforeSendMessage, producerCreated, consumerCreated, messageProduced, messageDispatched, messageAcked, onConnectionCreated, onPulsarCommand, onConnectionClosed, onWebserviceRequest, onWebserviceResponse, initialize, close) except onFilter. The BrokerInterceptor default onFilter (~150-154) just calls chain.doFilter. PulsarService sets brokerInterceptor = BrokerInterceptors.load(config), and web/ProcessHandlerFilter calls interceptor.onFilter(...) when interceptors are configured, so a NAR-loaded interceptor's onFilter is never invoked. BrokerInterceptorWithClassLoaderTest (~115-138) expects onFilter to delegate under the NAR classloader, but it passes vacuously.

An independent verifier tested a fix in /tmp/hvonfilter/fsrc (diff it against /tmp/hvonfilter/src, if present):
- BrokerInterceptorWithClassLoader.onFilter delegates to the wrapped interceptor inside `try (ClassLoaderSwitcher ignored = new ClassLoaderSwitcher(classLoader))` (match how the other methods switch the classloader in that class).
- BrokerInterceptors.onFilter chains the interceptors in order. Each interceptor gets a FilterChain that invokes the next interceptor, and the last one continues the real chain. Any of them can short-circuit; the real chain runs exactly once.

Tasks:
1. Add NEW test class(es) next to the existing interceptor tests (pulsar-broker/src/test/java/org/apache/pulsar/broker/intercept/), e.g. BrokerInterceptorOnFilterTest. Assert that (a) BrokerInterceptorWithClassLoader.onFilter invokes the delegate's onFilter (count invocations) with the NAR classloader as context classloader during the call, and restores it after; (b) BrokerInterceptors with two interceptors invokes both onFilter in order and the real chain exactly once; (c) if the first interceptor doesn't call chain.doFilter, the second interceptor and the real chain aren't invoked. Use mocks for NarClassLoader / servlet objects as the existing BrokerInterceptorWithClassLoaderTest and BrokerInterceptorTest do (look at how they construct BrokerInterceptors, e.g. a constructor taking a Map). Confirm the tests fail on the current code. Add the ASF header and no explanatory comments.
2. Implement the fix as described, minimal and in the style of the surrounding code (imports, final params, etc.).
3. Run: mvn -o -q test -pl pulsar-broker -Dtest='BrokerInterceptorOnFilterTest,BrokerInterceptorWithClassLoaderTest,BrokerInterceptorTest,ProcessHandlerFilterTest,InterceptFilterOutTest' -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   and: mvn -o -q checkstyle:check -pl pulsar-broker -Dpulsar.basedir=/pulsar
4.
