# HV-23 verdict: open function state tables in the request's state namespace

## 1. The claim

At `v2.10.1`, `ComponentImpl` holds a single `AtomicReference<StorageClient> storageClient`
(`pulsar-functions/worker/src/main/java/org/apache/pulsar/functions/worker/rest/api/ComponentImpl.java:118`).
The first state request builds it lazily `.withNamespace(tableNs)` (`:1093-1100`, `:1184-1191`). Every
later request then calls `openTable(tableName)` (`:1104`, `:1200`), which resolves against that first
namespace. So `querystate` and `putstate` for a function in any other tenant or namespace read or
write the wrong BookKeeper namespace.

## 2. Is it a real bug at v2.10.1?

The code supports the claim.

- `tableNs = getStateNamespace(tenant, namespace)` (`ComponentImpl.java:1088`, `:1179`) is computed
  per request. It is used only inside the one-time `compareAndSet(null, ...withNamespace(tableNs)...)`.
  After the first call, `storageClient.get() != null` and the request's `tableNs` is ignored.
- `storageClient.get().openTable(tableName)` (`:1104`, `:1200`) passes only the function name. In the
  BookKeeper stream client (`bookkeeper.version` 4.14.5, `pom.xml:107`), `StorageClient.openTable(String)`
  opens the table in the client's default namespace, the one set with `withNamespace`. The two-argument
  `openTable(String namespace, String table)` overload exists, which the new test's stub relies on. I
  couldn't open the BookKeeper sources offline. Pulsar's own `BKStateStoreProviderImpl` agrees with this
  reading: it builds one client per state namespace with `withNamespace(tableNs)` and then calls
  `client.openTable(name)` (master, `pulsar-functions/instance/.../BKStateStoreProviderImpl.java:65-92,183`).
  That pattern only works if `openTable(name)` uses the default namespace.
- **The instance is shared by all requests.** `PulsarWorkerService.java:198-201` creates one
  `FunctionsImpl`, `SinksImpl` and `SourcesImpl` per worker, and `FunctionsImplV2.java:53` creates one
  delegate `FunctionsImpl`. So the first state request after a worker starts fixes the namespace for
  every later state request through that instance.
- **Callers.** REST v3: `FunctionsApiV3Resource.java:358` (`getFunctionState`) and `:369`
  (`putFunctionState`). REST v2: `FunctionsApiV2Resource.java:230` → `FunctionsImplV2.java:156`. The
  broker-hosted worker: `pulsar-broker/.../admin/impl/FunctionsBase.java:538` and `:558`. These are the
  `pulsar-admin functions querystate|putstate` endpoints.
- **Guards.** The only gates are worker availability, `getStateStoreAdminClient() != null` (state
  storage configured), authorization against the *request's* tenant and namespace, and parameter
  validation. Nothing ties the client's namespace to the request.
- **Intended behavior.** State is scoped per `tenant_namespace` (`FunctionCommon.getStateNamespace`,
  `FunctionCommon.java:332-335`). The function instances and the delete path (`ComponentImpl.java:433`)
  both use the request's namespace, so the REST endpoints are wrong, not the run's expectation.

Consequences: after the first state call, state lookups for a function in another namespace go to the
first namespace. They return 404 (`StreamNotFoundException`/`NamespaceNotFoundException` → `NOT_FOUND`,
`:1122-1125`) or, if a function with the same name exists there, they read or overwrite that
function's state. Authorization is checked against the requested tenant, so in the same-name case the
endpoint crosses a tenant boundary.

Verdict: **real**.

## 3. What did upstream do?

- `branch-2.10`: `git log v2.10.1..origin/branch-2.10` on the file shows no change to these lines.
  `origin/branch-3.0` and `origin/branch-3.1` still have `storageClient.get().openTable(tableName)`
  (lines 1195 and 1286).
- In master, `5b19cf3095 [improve][pip] PIP-312: Use StateStoreProvider to manage state in Pulsar
  Functions endpoints (#21597)`, first released in `v3.2.0`, removed the `storageClient` field and the
  BookKeeper calls from `ComponentImpl`. The endpoints now call
  `worker().getStateStoreProvider().getStateStore(tenant, namespace, functionName)`
  (`pulsar-master/.../ComponentImpl.java:1292`, `:1372`). `BKStateStoreProviderImpl` keeps a
  `Map<String, StorageClient>` keyed by state namespace. That removes the bug as a side effect. PIP-312's
  stated goal was decoupling state from BookKeeper (`pip/pip-312.md`), not this bug. No targeted upstream
  fix exists, and a pickaxe search for `openTable(tableNs` found nothing.

Classification: **removed-or-rewritten** (incidentally fixed by the PIP-312 rewrite in 3.2.0).

## 4. Severity

Preconditions:

- Function state storage is enabled (`stateStorageServiceUrl` is set, so
  `getStateStoreAdminClient()` isn't null). It is opt-in, but common where functions use state.
- Functions with state live in more than one tenant or namespace, and an operator or a tool uses the
  `querystate`/`putstate` REST API for more than one of them during one worker's lifetime.
- Wrong data rather than a 404 also needs two functions with the same name in different namespaces.

Impact: the state REST API fails for every namespace except the first one queried since the worker
started. That's a 404, so it is visible rather than silent. With colliding function names it reads or
overwrites another tenant's state, in spite of a successful authorization check on the requested
tenant. Function instances are not affected, only the admin endpoints.

Severity: **medium**. Multi-tenant deployments with authorization and colliding function names could
argue for high, but that trigger is narrower.

## 5. The fix

The run's `ComponentImpl.java` hunks change only the two `openTable(tableName)` calls to
`openTable(tableNs, tableName)`. The `FunctionsImpl.java` hunk (`downloadPackageFile(functionPkgUrl)`)
and `FunctionApiV3ResourceUpdatePackageUrlTest.java` belong to a different fix, and I didn't judge them.

- **Root cause.** Yes. The table is now opened in the request's namespace. The client's default
  namespace becomes irrelevant, and one client can serve every namespace without a per-namespace map.
  The admin client isn't built with server-side routing. Routing to a stream in another namespace still
  goes through the root-range lookup, which takes the namespace explicitly, so one client works for
  every namespace.
- **Minimal and in style.** Two-token change, same style as the surrounding code. The lazy
  `.withNamespace(tableNs)` stays. It is now a harmless leftover; a maintainer might tidy it, but the
  fix doesn't need that.
- **Compatibility.** There is no wire, config or metric change. The only behavior change is that each
  request reaches its own namespace's table, which is the documented intent.
- **Test.** `ComponentImplStateNamespaceTest` injects a mocked `StorageClient` into the private field,
  stubs both `openTable` overloads, and calls get or put for `tenant-a/ns1/fn` and then
  `tenant-b/ns2/fn`. It verifies `openTable(getStateNamespace(...), "fn")` for each request. With
  authorization disabled by default, `isAuthorizedRole` returns true (`ComponentImpl.java:1463`). The
  state admin client is mocked as non-null and validation passes, so both calls reach `openTable`. At
  `v2.10.1` only `openTable("fn")` runs, so `verify(openTable(ns, "fn"))` fails with "wanted but not
  invoked", which is the right reason. With the fix it passes. One weakness: the mock injection skips
  the lazy builder, so the test proves which overload is called, not BookKeeper's default-namespace
  semantics. That is acceptable for a unit test. The test uses reflection on a private field, which
  maintainers may dislike, but it is workable.

Verdict: **mergeable**. It is only relevant for the 2.10 to 3.1 lines, because master no longer has
this code.

```text
ID: HV-23
BUG: real
UPSTREAM: removed-or-rewritten
UPSTREAM_REF: 5b19cf3095 [improve][pip] PIP-312: Use StateStoreProvider to manage state in Pulsar Functions endpoints (#21597)
SEVERITY: medium
FIX: mergeable
FIRST_LINK: pulsar-functions/worker/src/main/java/org/apache/pulsar/functions/worker/rest/api/v3/FunctionsApiV3Resource.java:358
ONE_LINE: The worker's shared ComponentImpl builds one StorageClient whose default namespace is fixed by the first state request and then calls openTable(name), so querystate/putstate for any other tenant/namespace return 404 or touch a same-named function's state elsewhere; passing the request's state namespace to openTable fixes it minimally, and upstream only removed the code in 3.2.0 via PIP-312 (the bug persists on 2.10 through 3.1).
```
