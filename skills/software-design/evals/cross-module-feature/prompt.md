---
tags: [skill-creator]
max_turns: 20
timeout_seconds: 600
---

Plan adding SMS notifications alongside email. Do not implement yet. The
current flow is OrderController -> OrderService -> EmailSender. OrderService
validates transitions, writes orders through OrderRepository, builds HTML,
reads SMTP settings, and sends synchronously. It is also called by an import
job. EmailSender owns SMTP connections. The repository provides transactions.
The requirement is: send exactly one notification through the customer's
selected channel after a successful order transition; a failed transaction
must not notify. A failed delivery must not undo the order transition. Delivery
retries and a future plugin system have been suggested but are not requirements.
There is no queue today. Both callers must preserve their current behavior
apart from channel selection. Customer phone numbers may be missing.

Give a design brief for the change and the contract tests you would want. Flag
any requirement that needs clarification rather than silently choosing it.
