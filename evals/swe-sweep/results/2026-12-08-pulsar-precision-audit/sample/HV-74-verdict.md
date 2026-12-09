# HV-74 verdict: stop getTenantAdmin after rejecting a non-super-user

## Scope of the fix

The combined patch touches `TenantsBase.java` in three hunks. Only the first
hunk belongs to HV-74: it adds `return;` after `asyncResponse.resume(e)` in
`getTenantAdmin`. Its test is `TenantsBaseGetTenantAdminTest`. The other two
hunks, which add `return;` in the force-delete catch and remove the extra
`resume(noContent)`, belong to a separate force-delete fix and its test,
`TenantsBaseForceDeleteTest`. I judge only the first hunk.

## 1. The claim

At `pulsar-broker/src/main/java/org/apache/pulsar/broker/admin/impl/TenantsBase.java:94-98`,
`getTenantAdmin` catches the exception from `validateSuperUserAccess()` and
resumes the `AsyncResponse` with it, but has no `return`. Execution falls
through to `tenantResources().getTenantAsync(tenant)` (line 100), which reads
the tenant from the metadata store and calls `asyncResponse.resume(...)` a
second time.

## 2. Is it a real bug at v2.10.1?

Yes. The code at v2.10.1 lines 91-109 is:

```java
try {
    validateSuperUserAccess();
} catch (Exception e) {
    asyncResponse.resume(e);
}

tenantResources().getTenantAsync(tenant).whenComplete((tenantInfo, e) -> { ... asyncResponse.resume(...) ... });
```

Reachability: `org.apache.pulsar.broker.admin.v2.Tenants`
(`pulsar-broker/src/main/java/org/apache/pulsar/broker/admin/v2/Tenants.java:28,32`,
`@Path("/tenants")`, `extends TenantsBase`) exposes the method as
`GET /admin/v2/tenants/{tenant}`. The v1 `Properties` class
(`admin/v1/Properties.java:32`) exposes it too. Any authenticated
non-super-user who calls `pulsar-admin tenants get <t>` hits the fall-through
when `authenticationEnabled=true`. `validateSuperUserAccess()`
(`PulsarWebResource.java:239`) throws a `RestException` or a
`WebApplicationException` on denial.

The sibling `getTenants` method, a few lines above at lines 66-71, has the
`return;`. The omission is plainly an oversight, not intent.

Impact: the first `resume(e)` runs synchronously, so the client gets the 403
or 401. Jersey's `AsyncResponse.resume` returns `false` and does nothing once
the response is already resumed, so tenant info doesn't leak and the
authorization boundary holds. The damage is limited to an unauthorized caller
triggering an unnecessary metadata-store read and, if that read fails, a
misleading `ERROR` log ("Failed to get Tenant"). The code is wrong and the
fall-through is reachable through realistic use, but the observable effect is
small.

Verdict: `real`, with low impact.

## 3. What did upstream do?

`git log v2.10.1..origin/master -- TenantsBase.java` includes
`5fedf63a43 [improve][broker] Make some methods in TenantsBase async. (#15603)`
(2022-05-16, first released in v2.11.0). That commit rewrote `getTenantAdmin`
as `validateSuperUserAccessAsync().thenCompose(__ -> getTenantAsync(...))...exceptionally(...)`,
so a failed check short-circuits the chain and the response is resumed only
once. Current master (`$UP/pulsar-master`, lines 92-109) keeps that shape and
uses `validateBothSuperUserAndTenantOperation(tenant, TenantOperation.GET_TENANT)`.
`branch-2.10` has no commits to this file after v2.10.1, so the 2.10 line
still has the bug.

Result: `fixed-upstream-differently`, through the async rewrite rather than an
added `return`.

## 4. Severity

Preconditions:

- `authenticationEnabled=true`.
- An authenticated client that isn't a super-user calls
  `GET /admin/v2/tenants/{tenant}` (or the v1 equivalent).
- No timing requirement.

Effect: the request is still correctly rejected. The broker does one wasted
metadata read per rejected request and, rarely, logs a spurious error. Nothing
leaks and nothing is corrupted. Severity: `low`.

## 5. The fix

The fix adds a single `return;` after `asyncResponse.resume(e);`. That is the
root cause: a missing early exit. It is minimal and matches the sibling
`getTenants` method in the same file. It doesn't change any public behavior,
wire format, config or metric. The client already received the first resume,
so the only change is that the redundant read and the second resume no longer
happen. No caller can break.

The test, `TenantsBaseGetTenantAdminTest.testNonSuperUserIsRejectedOnce`:

- It uses an anonymous `TenantsBase` and overrides `tenantResources()`
  (protected at `PulsarWebResource.java:1050`), `clientAppId()` (public at
  `:133`) and `validateSuperUserAccess()` (public at `:239`). All signatures
  match, so it compiles.
- At v2.10.1, the mock `AsyncResponse` records two `resume` calls: the 403,
  then `TenantInfo` from the completed future. The test fails on
  `resumed.size() == 1` and on `verify(tr, never()).getTenantAsync(...)`. That
  is the right reason.
- With the fix there is exactly one resume, a 403 `RestException`, and no
  metadata read, so the test passes.
- It is deterministic: synchronous, with no sleeps.
- One cosmetic point: the `getTenantAsync` stub is never used once the fix is
  in, so a strict-stubs runner would flag it. This repo's TestNG with plain
  `mock()` doesn't, so no change is needed.

Verdict: `mergeable`. It is a reasonable backport-style fix for 2.10. On
master the method already has the async form.

```text
ID: HV-74
BUG: real
UPSTREAM: fixed-upstream-differently
UPSTREAM_REF: 5fedf63a43 [improve][broker] Make some methods in TenantsBase async. (#15603)
SEVERITY: low
FIX: mergeable
FIRST_LINK: pulsar-broker/src/main/java/org/apache/pulsar/broker/admin/v2/Tenants.java:32
ONE_LINE: At v2.10.1, getTenantAdmin resumes the 403 for a non-super-user but then falls through, does a needless metadata read and resumes again (no data leaks because the first resume wins); the added return is the correct minimal fix, which upstream made in 2.11 by rewriting the method as an async chain (#15603).
```
