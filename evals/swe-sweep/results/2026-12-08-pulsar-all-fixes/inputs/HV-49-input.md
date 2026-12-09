# HV-49: keep metadataStoreUrl from the config file when no CLI flag is given

## Commit message written by the run

HV-49: keep metadataStoreUrl from the config file when no CLI flag is given

ProxyServiceStarter set metadataStoreUrl to the --zookeeper-servers CLI
value whenever --metadata-store was blank. Both default to an empty
string, so starting the proxy with only --config erased the
metadataStoreUrl from proxy.conf, and the proxy failed to start or ran
without discovery and authorization. Only override the config value
when one of the CLI options is given.

## Bug description the run worked from

Run the `svv-stack:code-review` skill (Skill tool, skill "svv-stack:code-review"; if refused, read /opt/svv-stack/skills/code-review/SKILL.md and follow it) on HEAD of /pulsar with base commit 01264c3 (review only `git diff 01264c3...HEAD`). Do not modify files and don't run Maven inside /pulsar. Purpose (commit HV-49): ProxyServiceStarter set config.metadataStoreUrl to the --zookeeper-servers CLI value (default "") whenever --metadata-store was blank, erasing metadataStoreUrl from proxy.conf when started with only --config. Fix: override only when a CLI value is non-blank (metadata-store first, then zookeeper-servers). Scope: that block. New test class ProxyServiceStarterMetadataStoreUrlTest (repository rules require new test classes). Known pre-existing: ProxyServiceStarterTest fails in full-module runs ("Collector already registered"), passes alone. For the verify step, spawn a general-purpose subagent with model "opus" and effort "high". Return the final output (findings by category with severity, location, issue, recommendation), or state clearly that there are no findings.
