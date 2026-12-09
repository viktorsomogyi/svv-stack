# HV-25: fix NPEs with thread-local publish producers in ContextImpl

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests. You're the only one running Maven on pulsar-functions/instance right now.

Bug (HV-25): pulsar-functions/instance/src/main/java/org/apache/pulsar/functions/instance/ContextImpl.java, with ProducerSpec.useThreadLocalProducers=true:
(a) getProducer (~514-562): the thread-local branch creates newProducer and stores it in tlPublishProducers.get() but never assigns it to the returned `producer` variable (the shared-map branch does), so the first newOutputMessage/publish per topic per thread throws NullPointerException at ~460.
(b) tlPublishProducers is `new ThreadLocal<>()` (~168) with no initial value and is lazily set in getProducer, so close() (~707-708) calling tlPublishProducers.get().values() throws NullPointerException on a thread that never published (close typically runs on a different thread). That aborts the rest of close (pulsarAdmin close, etc.).
An independent verifier reproduced both against the compiled classes (/tmp/hv-tlp/src/Repro.java has the mock setup, mirroring ContextImplTest).

Tasks:
1. Add a NEW test class next to ContextImplTest (pulsar-functions/instance/src/test/java/org/apache/pulsar/functions/instance/), e.g. ContextImplThreadLocalProducerTest. Reuse ContextImplTest's setup (copy what's needed; don't edit the existing test) but build FunctionDetails with a ProducerSpec that has useThreadLocalProducers=true. Test (a): the first newOutputMessage(topic, schema) on a thread doesn't throw and returns a builder backed by the created producer. Test (b): after publishing on another thread, close() on the main thread doesn't throw. Confirm both fail on the current code. Add the ASF header and no explanatory comments.
2. Minimal fix: in the thread-local branch, assign `producer = newProducer` after storing it. Make close() safe for a thread with no map (e.g. initialize tlPublishProducers with ThreadLocal.withInitial(HashMap::new) — check what map type the code uses — and simplify the lazy-init accordingly; or null-check in close()). Keep the change minimal and consistent. Don't attempt the larger redesign of closing other threads' producers.
3. Run: mvn -o -q test -pl pulsar-functions/instance -Dtest='ContextImpl*' -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   and: mvn -o -q checkstyle:check -pl pulsar-functions/instance -Dpulsar.basedir=/pulsar (if checkstyle has many pre-existing violations in untouched files, just make sure none are in your changed lines/new file).
4. Run `git add -N` on the new file.
Report: files, the main diff, the failure before the fix, and the results after it.
