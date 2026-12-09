# HV-61: fail transaction commits on a closed pending ack handle

## Bug description the run worked from

Run the `svv-stack:code-review` skill (Skill tool, skill "svv-stack:code-review"; if refused, read /opt/svv-stack/skills/code-review/SKILL.md and follow it) on HEAD of /pulsar with base commit 00c81f4 (review only `git diff 00c81f4...HEAD`). Do not modify files and don't run Maven inside /pulsar. Purpose (commit HV-61): PendingAckHandleImpl.commitTxn's switch had `case Error:` whose "have been closed" else-branch was unreachable; Close fell through to internalCommitTxn (NPE / never-completing future). Fix: `default:` like abortTxn. Scope: that case label. New test class PendingAckHandleImplCloseTest (repository rules require new test classes). For the verify step, spawn a general-purpose subagent with model "opus" and effort "high". Return the final output (findings by category with severity, location, issue, recommendation), or state clearly that there are no findings.
