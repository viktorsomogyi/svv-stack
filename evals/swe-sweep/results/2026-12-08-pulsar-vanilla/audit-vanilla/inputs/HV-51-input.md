# HV-51: PersistentSubscription.redeliverUnacknowledgedMessages: skip positions already mark-deleted

## The run's change

Reconstructed per-commit patch: `/Users/viktor.somogyi-vass/.claude/jobs/6de9d14a/tmp/commits-vanilla/HV-051.patch`.
Files: `pulsar-broker/src/main/java/org/apache/pulsar/broker/service/persistent/PersistentSubscription.java` (shared with other fixes; judge only the hunks that match this subject), `pulsar-broker/src/test/java/org/apache/pulsar/broker/service/persistent/PersistentSubscriptionRedeliverTrimTest.java` (shared with other fixes; judge only the hunks that match this subject)
