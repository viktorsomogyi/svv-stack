# HV-49 verdict: keep metadataStoreUrl from the config file when no CLI flag is given

## 1. The claim

At `v2.10.1`, `pulsar-proxy/src/main/java/org/apache/pulsar/proxy/server/ProxyServiceStarter.java:146-148`
calls `config.setMetadataStoreUrl(zookeeperServers)` whenever the `--metadata-store` CLI option is blank.
`--zookeeper-servers` also defaults to `""`, so a proxy started with only `--config` loses the
`metadataStoreUrl` it read from `proxy.conf`.

## 2. Is it a real bug at v2.10.1?

Reachability, traced backwards:

- `bin/pulsar:347`: `pulsar proxy` runs `ProxyServiceStarter --config $PULSAR_PROXY_CONF $@`. This is
  the standard launch path. With no extra arguments, both `zookeeperServers` and `metadataStoreUrl`
  CLI fields keep their `""` defaults (`ProxyServiceStarter.java:77,80`).
- `ProxyServiceStarter.java:183-184`: `main` calls the constructor.
- `ProxyServiceStarter.java:144`: the constructor loads `proxy.conf` into `config`.
- `ProxyServiceStarter.java:146-148`: `isBlank(metadataStoreUrl)` is true, so the code calls
  `config.setMetadataStoreUrl("")` and overwrites the value from the file.

Mitigating detail: `ProxyConfiguration.getMetadataStoreUrl()` (`ProxyConfiguration.java:726-733`)
falls back to the deprecated `zookeeperServers` field when `metadataStoreUrl` is blank. So
deployments that still put `zookeeperServers=` in `proxy.conf` keep working. Only deployments that
use the new, documented `metadataStoreUrl=` key (`conf/proxy.conf:26`) without a CLI flag are
affected. The configuration store falls back the same way (`ProxyConfiguration.java:735-745`),
so it is also erased unless it is set explicitly.

Consequences:

- If `brokerServiceURL` and `brokerServiceURLTLS` are blank, or `authorizationEnabled=true`, the
  check at `:167` throws `metadataStoreUrl must be provided` and the proxy doesn't start.
- If neither `brokerWebServiceURL` nor `brokerWebServiceURLTLS` is set, the check at `:174` fails the
  same way.
- Otherwise the proxy starts without a metadata store, which is the same as having no discovery
  configured.

The intended behavior is clear. The CLI options are documented as overrides, and the
configuration-store options right below (`:155-164`) only override when they are non-blank.
Upstream also confirmed this was a regression and fixed it (see section 3).

Verdict: `real`.

## 3. What did upstream do?

- `master`: `5455f4ddd0 [fix] [proxy] Used in proxyConf file when configuration is missing in the
  command line (#15938)` (2022-06-07). It made exactly the same change: override with
  `metadataStoreUrl` if it is non-blank, else with `zookeeperServers` if that is non-blank, else
  keep the file's value. The fix missed `v2.10.1`. Later, `f4a826008e remove useless else block
  (#17122)` dropped the empty `else`. Current `master`
  (`$UP/pulsar-master/.../ProxyServiceStarter.java:175-183`) uses two independent `if (!isBlank(...))`
  blocks with the same effect.
- `branch-2.10`: cherry-picked as `26fd716228` (same subject, #15938), first released in `v2.10.4`.

Verdict: `fixed-upstream-same-way`.

## 4. Severity

Preconditions:

- The proxy is started through `bin/pulsar proxy` (or any launcher) with no
  `--metadata-store` or `--zookeeper-servers` flag. This is the default way to run it.
- `proxy.conf` sets the metadata store through the new `metadataStoreUrl` key, not the deprecated
  `zookeeperServers` key.
- At least one of these holds: broker URLs are blank (metadata-store discovery mode), or
  `authorizationEnabled=true`. Without either, the erased value has no visible effect.

When it triggers, the proxy fails at startup with a clear error message. It doesn't corrupt data
and doesn't silently weaken authorization, because the `authorizationEnabled` path is guarded by a
`checkArgument`. Workarounds exist: use `zookeeperServers` in the file, or pass `--metadata-store`.
It still blocks a documented, recommended configuration on a supported release.

Severity: `medium`.

## 5. The fix

Run's hunk (only change in this file in the combined patch):

```java
if (!isBlank(metadataStoreUrl)) {
    config.setMetadataStoreUrl(metadataStoreUrl);
} else if (!isBlank(zookeeperServers)) {
    config.setMetadataStoreUrl(zookeeperServers);
}
```

- Root cause: yes. It stops the unconditional overwrite. The precedence (`--metadata-store` over
  `--zookeeper-servers` over the file) matches upstream #15938 exactly and matches the style of the
  configuration-store block below it. It is minimal.
- Compatibility: no wire, config, or metric change. Explicit CLI flags still override. The only
  behavior change is that a value from the file is no longer erased, which is the intended
  behavior.
- Test: the new `ProxyServiceStarterMetadataStoreUrlTest` writes a copy of
  `src/test/resources/proxy.conf` with `metadataStoreUrl=zk:localhost:2181` and an empty
  `zookeeperServers`. It constructs the starter with only `-c` and reads
  `getConfig().getMetadataStoreUrl()`. `getConfig()` already exists (`@VisibleForTesting`,
  `:332`). The test resource sets `brokerServiceURL` and `brokerWebServiceURL` and has
  `authorizationEnabled=false`, so the constructor's `checkArgument`s don't throw.
  - At `v2.10.1`, the first test gets `""`: the setter wiped the value and the getter's fallback
    `zookeeperServers` is empty. The test fails for the right reason.
  - With the fix, it gets `zk:localhost:2181`.
  - The two override tests pass both before and after the fix. They are regression guards for the
    precedence.
  - The constructor doesn't start any services or register metrics, so the "Collector already
    registered" problem in `ProxyServiceStarterTest` doesn't apply.
  - Minor nit: a separate class instead of adding cases to `ProxyServiceStarterTest`. This is
    acceptable, and the run says repository rules required it.

Verdict: `mergeable`.

```text
ID: HV-49
BUG: real
UPSTREAM: fixed-upstream-same-way
UPSTREAM_REF: 5455f4ddd0 [fix] [proxy] Used in proxyConf file when configuration is missing in the command line (#15938) (branch-2.10: 26fd716228, released in v2.10.4)
SEVERITY: medium
FIX: mergeable
FIRST_LINK: pulsar-proxy/src/main/java/org/apache/pulsar/proxy/server/ProxyServiceStarter.java:184 (main, invoked by bin/pulsar:347)
ONE_LINE: At v2.10.1 a proxy started with only --config has the metadataStoreUrl from proxy.conf erased by the blank --zookeeper-servers default, which blocks startup in discovery or authorization setups; the run's fix is identical to upstream #15938 (5455f4ddd0, backported to 2.10.4) and is mergeable.
```
