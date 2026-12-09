# HV-37: initialize the topics client in persistent stats

## Bug description the run worked from

Run the `svv-stack:code-review` skill (Skill tool, skill "svv-stack:code-review"; if refused, read /opt/svv-stack/skills/code-review/SKILL.md and follow it) on HEAD of /pulsar with base commit c327af0 (review only `git diff c327af0...HEAD`). Do not modify files and don't run Maven inside /pulsar. Purpose (commit HV-37): CmdPersistentTopics GetStats used the lazily-initialised `persistentTopics` field directly, NPE when `persistent stats` is the first subcommand; now uses getPersistentTopics(). New test class CmdPersistentTopicsStatsTest (repository rules require a new test class). For the verify step, spawn a general-purpose subagent with model "opus" and effort "high". Return the final output (findings by category with severity, location, issue, recommendation), or state clearly that there are no findings.
