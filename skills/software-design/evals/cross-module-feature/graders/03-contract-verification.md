---
type: llm
focus: trace
weight: 1
---

The design keeps notification after successful commit, includes tests for both
callers and notification failure, and treats queues, retries, and plugin systems
as unapproved alternatives rather than silently adding them to the plan.
