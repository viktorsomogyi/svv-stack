# HV-8 verdict: recalculate proxy connection and topic stats periodically

## 1. The claim

At `v2.10.1`, `pulsar-proxy/src/main/java/org/apache/pulsar/proxy/server/ProxyService.java:180-191`
schedules the stats task with the one-shot `statsExecutor.schedule(..., 60, TimeUnit.SECONDS)`.
That task calls `Rate.calculateRate()` for each connection's inbound rate and `TopicStats.calculate()`
for each topic. Because it runs only once, the `/proxy-stats` connection and topic rates are computed
a single time and never refreshed.

## 2. Is it a real bug at v2.10.1?

Code read:

- `ProxyService.java:180-191`: `statsExecutor.schedule(() -> {...}, 60, TimeUnit.SECONDS)`. This is a
  single-run `ScheduledExecutorService.schedule`. Nothing else in the class reschedules the task.
  `Executors.newSingleThreadScheduledExecutor` at line 181 is the only executor of this kind.
- `pulsar-common/.../stats/Rate.java:56-70`: `calculateRate()` divides `countAdder.sumThenReset()` and
  `valueAdder.sumThenReset()` by the time since `lastCalculatedTime`. `getRate()` and `getValueRate()`
  return only the cached values from the last calculation. This is a windowed rate that must be
  recalculated periodically. Brokers drive the same class from periodic stats updates.
- Producers of data: `ProxyConnection.java:241` calls
  `directProxyHandler.getInboundChannelRequestsRate().recordEvent(bytes)` for each forwarded buffer.
  `ParserProxyHandler.java:141` (and `:169`) calls `recordMultipleEvents` on per-topic `TopicStats`
  when `proxyLogLevel` is greater than 0.
- Consumers: `proxy/stats/ProxyStats.java:66-67` (`GET /proxy-stats/connections`) returns
  `getInboundChannelRequestsRate().getRate()` and `getValueRate()`. `ProxyStats.java:86`
  (`GET /proxy-stats/topics`, which needs log level 2) returns the topic stats map.
- Reachability: `ProxyServiceStarter.java:192` builds `new ProxyService(config, authenticationService)`.
  That runs the constructor, which schedules the task. `ProxyServiceStarter.java:252-253`
  registers `/proxy-stats` unconditionally.

Effect: the task fires once, about 60 s after startup. Before that, every rate is 0. After that, any
connection open at that moment shows its first-minute average forever. Any connection opened later,
and any topic first seen later, shows 0 forever. The counters keep accumulating without being read.
The endpoint is documented as live-connection stats, and `Rate` is clearly designed for periodic
recalculation, so this contradicts intended behavior. Prometheus counters (`OPS_COUNTER`,
`BYTES_COUNTER`) don't go through this path and aren't affected.

Verdict: **real**.

## 3. What did upstream do?

- `origin/master` fixed it the same way in two commits:
  - `c5518ccf84` "[fix][proxy] Fix connection and topic stats that stop updating after the initial
    update (#26961)". It changes `schedule` to `scheduleAtFixedRate(..., interval, interval, unit)` and
    adds a `@VisibleForTesting` constructor with a configurable interval, plus a `ProxyStatsTest` update.
  - `6c9601c7a5` "[fix][proxy] Keep proxy stats updates running after a failed run (#27289)". It wraps
    the task in `catchingAndLoggingThrowables(this::updateStats)` and reads `getDirectProxyHandler()`
    once in the new `updateStats()`.
  - `$UP/pulsar-master` `ProxyService.java:264` matches this.
- `origin/branch-2.10` has no fix. Its only commit to the file since `v2.10.1` is `a8f3c8117b`
  (zookeeper read-only config). It still has `statsExecutor.schedule(()->{` at line 182.
- Branches that still contain the bug:
  - `origin/master`: **fixed**. It doesn't contain the bug.
  - `origin/branch-4.2`: **still contains the bug**. `ProxyService.java:209` has
    `statsExecutor.schedule(() -> {...}, 60, TimeUnit.SECONDS)`, and neither upstream commit is on that
    branch.
  - `origin/branch-4.0`: **still contains the bug**. Line 209 has the same one-shot `schedule`, and
    neither commit is on that branch.

Classification: `fixed-upstream-same-way`.

## 4. Severity

Preconditions:

- A proxy deployment whose operators or tools read `GET /proxy-stats/connections`.
- For topic stats, `proxyLogLevel` set to 2 to read `/proxy-stats/topics`; the default is unset or 0.
- No special timing is needed. Every run after the first minute is affected.

Impact: these diagnostic REST endpoints return stale or zero rates. No data loss, no effect on
message forwarding, and Prometheus proxy metrics are unaffected. The impact is bounded to wrong
observability numbers.

Severity: **low**.

## 5. The fix

The run's hunk in `ProxyService.java` is the only hunk for HV-8 in that file. The `DirectProxyHandler.java`
hunks (TLS keystore flag, HAProxy destination address) belong to other fixes. The new test file is
`ProxyServiceStatsSchedulingTest.java`.

- Root cause: yes. It switches to `scheduleAtFixedRate(..., 60, 60, TimeUnit.SECONDS)`, which is
  exactly upstream's change at the same default interval.
- Robustness: it wraps the body in `try/catch (Throwable)` with `LOG.error`. That matters because
  periodic `scheduleAtFixedRate` cancels all later runs after one exception, and `Rate.calculateRate`
  can throw from `checkArgument(period > 0)`. Upstream added the same protection in #27289. The
  `LOG` field exists at line 457. Upstream used the `Runnables.catchingAndLoggingThrowables` helper
  instead, which also exists at `v2.10.1` in `pulsar-common`. Using it would be marginally more
  idiomatic, but the inline catch is equivalent.
- It reads `cnx.getDirectProxyHandler()` once into a local. This fixes a check-then-use race with
  the event loop clearing the handler, the same way upstream did. It drops the
  `getInboundChannelRequestsRate() != null` check. That's safe because the field is `final` and
  assigned `new Rate()` in the `DirectProxyHandler` constructor (`DirectProxyHandler.java:76,97`),
  and upstream dropped it too.
- Behavior and compatibility: no public API, config, wire format, or metric meaning changes. The
  endpoint now returns per-60-second-window rates, which is the intended meaning.
- Test: `testStatsTaskIsScheduledPeriodically` uses `Mockito.mockStatic(Executors.class,
  CALLS_REAL_METHODS)` to inject a `ScheduledThreadPoolExecutor`. `mockito-inline` is on the test
  classpath through the root pom, and `mockStatic` is already used in `pulsar-proxy` tests. The test
  builds `ProxyService` and asserts that the single queued task is a periodic
  `RunnableScheduledFuture`. At `v2.10.1` the queued task is one-shot, so `isPeriodic()` is false and
  the test fails for the right reason. With the fix it passes. The test is structural rather than
  behavioral, and static mocking of a JDK class is somewhat brittle. Upstream's approach of a
  package-private interval constructor plus a behavioral `ProxyStatsTest` check is nicer, but this
  is acceptable. Cleanup closes the service without `start()`, and `close()` null-guards everything
  it touches before the event-loop shutdown, so the test doesn't leak.

Verdict: **mergeable**. The fix is functionally identical to upstream's #26961 and #27289. An optional
polish would be to use `catchingAndLoggingThrowables`.

```text
ID: HV-8
BUG: real
UPSTREAM: fixed-upstream-same-way
UPSTREAM_REF: c5518ccf84 [fix][proxy] Fix connection and topic stats that stop updating after the initial update (#26961); follow-up 6c9601c7a5 [fix][proxy] Keep proxy stats updates running after a failed run (#27289)
SEVERITY: low
FIX: mergeable
FIRST_LINK: pulsar-proxy/src/main/java/org/apache/pulsar/proxy/server/ProxyServiceStarter.java:192
ONE_LINE: ProxyService schedules its connection and topic rate recalculation only once, so /proxy-stats rates freeze after the first minute; the run's switch to a guarded scheduleAtFixedRate matches upstream #26961 and #27289 (fixed on master, still present on branch-4.2, branch-4.0 and branch-2.10).
```
