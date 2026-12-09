# HV-42: SystemTopicBasedTopicPoliciesService: avoid NPE cleaning cache when reader creation fails

## The run's change

Reconstructed per-commit patch: `/Users/viktor.somogyi-vass/.claude/jobs/6de9d14a/tmp/commits-vanilla/HV-042.patch`.
Files: `pulsar-broker/src/main/java/org/apache/pulsar/broker/rest/TopicsBase.java`, `pulsar-broker/src/main/java/org/apache/pulsar/broker/service/SystemTopicBasedTopicPoliciesService.java`, `pulsar-broker/src/test/java/org/apache/pulsar/broker/service/SystemTopicPoliciesReaderFailureTest.java`
