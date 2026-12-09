# HV-43: release the pending write op of rejected transactional publishes

## Commit message written by the run

HV-43: release the pending write op of rejected transactional publishes

PersistentTopic.publishTxnMessage increments pendingWriteOps, but when
the transaction buffer rejected the message with NotAllowedException
(transaction already ended, or transactions disabled) the counter was
never decremented. After a later add failure fenced the topic, the
counter never dropped to 0, so the topic was never unfenced and kept
rejecting publishes. Decrement the counter in that branch like on every
other path.

## Bug description the run worked from

Run the `svv-stack:code-review` skill (Skill tool, skill "svv-stack:code-review"; if refused, read /opt/svv-stack/skills/code-review/SKILL.md and follow it) on HEAD of /pulsar with base commit b47a4b2 (review only `git diff b47a4b2...HEAD`). Do not modify files and don't run Maven inside /pulsar. Purpose (commit HV-43): PersistentTopic.publishTxnMessage incremented pendingWriteOps but the NotAllowedException branch (txn ended / transactions disabled) never decremented it, so after a later addFailed fence the topic never unfenced. Fix: call decrementPendingWriteOpsAndCheck() in that branch. Scope: that branch only. New test class PersistentTopicTxnPendingWriteOpsTest (repository rules require new test classes). Known, separate (don't re-report): Producer.publishTxnMessage ignores checkAndStartPublish result (being fixed separately). For the verify step, spawn a general-purpose subagent with model "opus" and effort "high". Return the final output (findings by category with severity, location, issue, recommendation), or state clearly that there are no findings.
