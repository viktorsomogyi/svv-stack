# Dependency and testing choices

Use this reference when a design changes a module boundary around I/O or remote
calls, or combines shallow modules into a deeper one. Choose the simplest module
boundary and interface that keep policy understandable and tests trustworthy.
A deeper module can span several internal modules or deployments; depth does
not require merging everything into one class, process, or file.

## Classify the dependency

Classify each affected dependency by what it does and who controls its contract.
Use the category to expose constraints, not as an automatic architecture rule.

| Category | Design choice | Verification |
| --- | --- | --- |
| **In-process**: computation or memory with no external I/O | Keep cohesive behavior behind its owning module's interface. Use direct calls or a small collaborator; add a module boundary or support substitution only for a demonstrated need. | Exercise observable results and state transitions. Keep focused algorithm or invariant tests when they add coverage. |
| **Local-substitutable**: storage or I/O with a practical local test substitute | Keep storage details internal when callers need only domain behavior. Reuse an existing client or repository contract if sufficient. | Exercise the flow with a local instance or stand-in. Identify differences from production in transactions, concurrency, errors, and durability; cover material gaps with real-system tests. |
| **Remote, owned**: another service whose contract the team controls | Keep transport details behind a consumer-appropriate contract when isolation helps. A small function or adapter may suffice. Preserve the remote ownership and failure model even if the logical module spans deployments. | Combine fast policy tests with contract or integration checks across the actual wire contract. Check applicable timeouts, partial failure, ordering, and idempotency; an in-memory adapter cannot prove these. |
| **External**: a third-party system whose behavior the team does not control | Isolate vendor-specific types and volatile behavior where they would leak into policy. Wrap only the capabilities the consumer needs; an adequate existing SDK abstraction may already provide the required isolation. | Use a controlled fake or mock for policy tests, plus sandbox, contract, or integration checks where available. Track assumptions that cannot be checked locally. |

Return a short decision when needed: dependency category, contract owner, where
the module boundary lies, what it hides, and how verification covers its real
behavior.

## Justify the module boundary

Prefer evidence of independently varying implementations, volatile details,
ownership, or required test isolation over hypothetical extensibility. Count
adapters as evidence, not a threshold: one production implementation can
justify isolation behind a module boundary, while adding a fake does not by
itself justify a new interface.

Apply the deletion test from the skill. An adapter that translates vendor
errors or contains transport knowledge can provide locality despite being
small. A wrapper that only renames an already sufficient contract may add
learning cost without useful isolation. Keep construction and wiring at a
composition point; expose internal dependencies to callers only when they are
part of the caller's real contract.

## Preserve verification while deepening

1. Inventory the guarantees in existing tests: normal behavior, edge cases,
   failure recovery, and critical invariants.
2. Test the cohesive behavior through the resulting interface. Keep adapter and
   integration tests that verify contracts the higher-level tests do not reach.
3. Compare old and new coverage before retiring redundant tests. Remove tests
   of obsolete wiring or private shape only when their useful behavioral
   guarantees are retained. Keep targeted internal tests for algorithms,
   concurrency, or diagnostics when public-interface tests would obscure them.

Treat every substitute as a model with limits. A passing mocked test shows how
the module handles the modeled response, not that production will produce it.
