---
tags: [skill-creator]
max_turns: 20
timeout_seconds: 600
---

Help choose the design for an authorized payment refactor; plan only. Checkout
and the renewal job both call StripeBilling, which maps our Money type to SDK
requests, translates vendor exceptions into Declined/Unavailable, and supplies
our idempotency keys. It is 45 lines with one production implementation. A
generic BillingFacade above it forwards the same methods and arguments without
translation, validation, or policy. Both callers currently use that facade.
BillingFacade has no independent ownership or compatibility obligation. The
rest of each caller applies its own checkout or renewal policy.

We also call our owned LedgerService over HTTP, and use PostgreSQL for payment
records with a local database test instance. Unit tests verify the caller's
decline policy and adapter error translation. HTTP contract tests verify the
ledger schema and duplicate-request handling. A PostgreSQL integration test
covers rollback on a failed write. One proposal merges the facade and adapter,
then deletes all these tests in favor of a single happy-path checkout test with
mocked Stripe, ledger, and repository calls. Another proposal removes all
payment abstractions because Stripe has only one implementation, so both
callers would issue SDK requests directly.

Which abstractions earn their place, how should the dependencies be isolated,
and which testing guarantees must survive? Explain without building a new
payment framework or changing business behavior.
