# HV-72: PulsarClientException.getPreviousExceptions: walk the whole cause chain

## The run's change

Reconstructed per-commit patch: `/Users/viktor.somogyi-vass/.claude/jobs/6de9d14a/tmp/commits-vanilla/HV-072.patch`.
Files: `pulsar-client-api/src/main/java/org/apache/pulsar/client/api/PulsarClientException.java` (shared with other fixes; judge only the hunks that match this subject), `pulsar-client/src/test/java/org/apache/pulsar/client/api/PulsarClientExceptionPreviousExceptionsTest.java`
