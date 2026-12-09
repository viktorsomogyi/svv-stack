# HV-2: interpret backlog quota time limit in seconds for non-precise eviction

## Bug description the run worked from

ID HV-2. Decide on your own: no user is present (headless run). Bug: pulsar-broker/src/main/java/org/apache/pulsar/broker/service/BacklogQuotaManager.java:218-219, dropBacklogForTimeLimit non-precise branch (preciseTimeBasedBacklogQuotaCheck=false default) compares `currentMillis - ledgerInfo.getTimestamp() > quota.getLimitTime()` — ms age vs limit in seconds (BacklogQuota.getLimitTime Javadoc "quota limit in second"; PersistentTopic check uses backlogQuotaLimitInSecond*1000). Effect: consumer_backlog_eviction with message_age quota evicts every closed ledger older than limitTime milliseconds → evicts far more than configured (data loss). 
