# HV-82: PulsarClientException.setPreviousExceptions: walk the cause chain via e.getCause()

## The run's change

Reconstructed per-commit patch: `/Users/viktor.somogyi-vass/.claude/jobs/6de9d14a/tmp/commits-vanilla/HV-082.patch`.
Files: `pulsar-client-api/src/main/java/org/apache/pulsar/client/api/PulsarClientException.java` (shared with other fixes; judge only the hunks that match this subject), `pulsar-client/src/test/java/org/apache/pulsar/client/api/PulsarClientExceptionSetPreviousExceptionsTest.java`
