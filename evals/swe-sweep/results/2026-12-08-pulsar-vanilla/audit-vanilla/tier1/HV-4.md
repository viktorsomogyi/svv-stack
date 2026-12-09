At v2.10.1 `lockWasInvalidated` handles a non-BadVersion failure with a comment saying "Retrying later on reconnection", but never sets `revalidateAfterReconnection`, so `revalidateIfNeededAfterReconnection` (called from LockManagerImpl on the Reconnected event) is a no-op. The flag is only read, never set. The run's patch is byte-identical to upstream c40c7ee9fb (#17664), which was merged after 2.10.1. All three maintained branches have it.

Reachable: LockManagerImpl handleDataNotification -> lock.lockWasInvalidated (a Deleted notification) and the Reconnected handler calling revalidateIfNeededAfterReconnection. Preconditions: a lock node deleted/invalidated while the store connection is flaky so the revalidate fails with a connectivity error. Result: the broker believes it holds the lock but the ephemeral node is gone, until the next session event. Plausible loss of ownership/lock consistency under metadata-store connectivity trouble.

```text
ID: HV-4
REACHABLE: yes
FIRST_LINK: pulsar-metadata/src/main/java/org/apache/pulsar/metadata/coordination/impl/LockManagerImpl.java:134
PLAUSIBLE: yes
UPSTREAM: fixed-upstream-same-way
UPSTREAM_REF: c40c7ee9fb [fix][metadata] Set revalidateAfterReconnection true for certain failures (#17664)
BRANCHES_AFFECTED: none
SEVERITY: medium
CONTRIBUTION: no
ONE_LINE: ResourceLockImpl never set revalidateAfterReconnection after a connectivity failure, so the lock was not revalidated on Reconnected.
```
