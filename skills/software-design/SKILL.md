---
name: software-design
description: Guard holistic codebase design through deep modules and clear ownership. Use proactively before and during structural features or refactors affecting responsibilities, shared interfaces, dependencies, state ownership, or cross-module flows, even without an explicit design request. Use reactively for code reviews and architecture or maintainability assessments.
---

# Software design

Read `<svv-stack>/docs/conventions.md` first. It defines the verbs this skill
uses.

Optimize for a human understanding a behavior and changing it safely. Inspect
collaborating modules, not just edited functions. Use this model throughout:

- A **module** is a function, class, package, or subsystem with an interface
  and an implementation. Its **interface** includes everything callers must
  know: types, invariants, errors, ordering, lifecycle, ownership, and costs.
- **Depth** is useful behavior behind an interface that is simple to learn and
  use. It produces **leverage** for callers: less coordination and internal
  knowledge for the same capability. Count concepts and obligations, not lines
  or methods; one entry point with many modes can still be shallow.
- **Locality** concentrates knowledge, change, and verification with the module
  that owns them. Judge an improvement across the whole flow: simplifying one
  function by scattering its rules among callers makes the design worse.
- A **module boundary** separates responsibilities and hides implementation
  details; the **interface** defines the contract across it. Where behavior
  must vary or dependencies need isolation, allow implementations to be
  substituted without changing callers. An **adapter** satisfies the interface
  at a module boundary. Keep internal module boundaries private when callers
  have no reason to know them.
- Apply the **deletion test** to an abstraction: mentally inline or remove it.
  Does total complexity disappear, or do its rules and coordination reappear
  across callers? Keep it when the hidden knowledge, ownership, or isolation
  earns its cost. A thin adapter can earn its place by isolating volatility;
  a pass-through label alone is not a verdict.

## 1. Set the scope and mode

Establish the affected behavior and constraints from the request, repository
instructions, design records, and domain language. Separate facts from
assumptions; ask about material unknown requirements.

- **Design mode:** Plan before structural implementation, check for drift during
  it, and verify afterward. Plan-only requests end with the brief and proposed
  verification. Preserve the caller's chosen approach and approval gates.
- **Review mode:** Inspect without editing. Reuse the caller's fixed base and
  diff range, or establish a bounded review scope.

Judge scope by changes to responsibilities, shared contracts, dependencies,
state ownership, or cross-module flows, not patch size. For changes preserving
these, check the interface and callers briefly; skip a formal design brief.

## 2. Map the affected design

Trace an affected behavior and failure path through callers, implementations,
dependencies, and tests, including relevant unchanged callers. Bound exploration
to these contracts unless evidence requires expanding it.

Map each affected responsibility and interface to its owner, hidden knowledge,
and collaborators. Include mutable state, invariants, lifetimes, side effects,
sequencing, transactions, and recovery where relevant. Distinguish code
dependency direction from runtime calls, data flow, and events.

Finish when every affected contract has an owner and explained dependencies,
or an explicit gap. Note existing conventions and verification constraints.

## 3. Apply the design lenses

Assess depth, leverage, locality, and the deletion test. Apply KISS, YAGNI,
DRY, separation of concerns, high cohesion and low coupling, composition over
inheritance, Law of Demeter, and SOLID (SRP, OCP, LSP, ISP, DIP) as contextual
trade-offs, not a checklist for adding abstractions.

- Share knowledge that changes together, not merely similar syntax.
- Split independently changing concerns; keep cohesive invariants together.
- Support demonstrated variation and consumer needs, not speculative frameworks.
  Direct calls, functions, or existing types may suffice.
- Prefer behavior over navigating collaborator internals; ordinary data access
  and fluent interfaces need not introduce forwarding layers.
- Check behavioral substitution: accepted inputs, guarantees, errors, state
  effects, ordering, and lifecycle, not just type compatibility.

Report consequential trade-offs rather than a principle-by-principle scorecard.

When changing a module boundary around I/O or a remote dependency, or deepening
a cluster of shallow modules, consult
[Dependency and testing choices](references/dependencies.md). It helps choose
isolation and verification without requiring a new layer.

## 4. Design before implementing

Before structural implementation, write a concise brief in the conversation or
existing plan:

1. Required behavior, constraints, and non-goals.
2. Changes to the mapped responsibilities, interfaces, dependencies, and state
   ownership; identify what stays unchanged.
3. The simplest approach and, when a meaningful trade-off exists, a realistic
   alternative, including extending the current design. Compare leverage,
   locality, and the deletion test; explain conflicting principles.
4. Caller, data, or configuration compatibility and migration, plus contract
   and failure tests.

Proceed when affected interfaces and owners are accounted for within the
approved scope. Ask before expanding scope or making unauthorized breaking
changes. After structural implementation slices, check for drift: scattered
coordination, caller flags, cycles, or leaked concerns. Resolve drift before
building on it.

## 5. Verify the resulting design

Recheck the mapped flow, owners, dependency direction, and contracts against the
resulting design, including unchanged callers and applicable failure cases.

After implementation, run tests for changed contracts and applicable architecture
checks. Prefer observable interfaces and contract tests across substitutes.
Retire tests only after their useful guarantees remain covered; keep focused
internal tests where they add coverage. Imports alone do not prove the absence
of runtime or temporal coupling.

In review mode, inspect verification evidence and run permitted checks without
editing. Distinguish reasoning, tests inspected, and checks run; report gaps.

## 6. Report actionable outcomes

In design mode, summarize the chosen structure, material trade-offs, resolved
drift, verification, and remaining risks.

In review mode, give a short structural assessment and one finding per problem:
severity (`Critical`, `Warning`, or `Suggestion`), `path:line` and collaborators,
concrete behavioral or maintenance consequence, and the smallest cohesive fix
with a verification proposal. Separate introduced problems from existing debt
and broader follow-ups. Preferences, metric thresholds, and speculative needs
are not blocking findings. State when no actionable findings remain.

When another review workflow calls this skill, return the assessment and
candidate findings for its validation and reporting; use its output format.
