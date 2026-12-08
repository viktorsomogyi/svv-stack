---
name: domain-modeling
description: Build and sharpen the domain model while designing features, clarifying terms, changing relationships and boundaries, or writing or editing GLOSSARY.md or domain ADRs. Challenge language and stress-test concrete scenarios. Use when shaping or maintaining the model, not merely reading its vocabulary.
---

# Domain modeling

Read `<svv-stack>/docs/conventions.md` first. It defines the verbs this skill uses.

## Establish context

Read repository instructions, relevant glossaries, ADRs, and nearby code and tests.
If `GLOSSARY-MAP.md` exists, use it to locate the relevant context. Otherwise
use the root `GLOSSARY.md`. Ask the user if the context is ambiguous. Create
files only when there is resolved content to record; preserve existing formats.

## Model as you design

Repeat this loop for each affected concept or relationship, rather than
documenting an already-chosen design afterward:

1. **Sharpen language.** Compare terms with the glossary. Call out conflicts
   immediately: “The glossary defines Account as an organization; do you mean
   that or a person?” Propose a canonical term and distinguish near-synonyms.
   Keep different meanings scoped to their contexts.
2. **State the model.** Name the concepts, identity, ownership, cardinality,
   lifecycle, and invariants relevant to this decision. Express relationships
   as domain sentences: “An Order has one Customer; a Customer has many Orders.”
   Separate established rules from hypotheses.
3. **Stress-test.** Walk a normal example and concrete counterexamples through
   each proposed relationship or invariant. Probe applicable cases: zero or
   many related objects, reassignment, partial completion, deletion, retries,
   and out-of-order changes. State the initial facts, action, expected outcome,
   and rule tested. Ask the user one decisive question when the outcome is
   unknown; revise the model and replay affected scenarios.
4. **Check reality.** Inspect relevant code and tests. For a codebase-wide
   terminology or invariant sweep, spawn a subagent on role `explore` with the
   context, candidate rules, and bounded paths. Require read-only findings with
   `path:line` evidence, contradictions, and unknowns. Distinguish implemented
   behavior from intended rules; ask the user which should change when they
   disagree. Keep code changes outside this skill unless requested.
5. **Capture immediately.** Once resolved with the user or authoritative
   evidence, update the glossary and qualifying ADRs before moving on. Keep
   unresolved proposals in the conversation, not as accepted definitions.

## Maintain GLOSSARY.md

Keep context-specific domain language only: definitions, distinctions, and
essential domain relationships. Leave implementation details, specifications,
decision rationale, and session notes elsewhere. Use one or two sentences per
term. Bold references to other glossary terms; add avoided synonyms and links
when useful:

```markdown
# Ordering

## Language

**Customer**: A person or organization that places an **Order**.
_Avoid_: Account, buyer.
```

When a meaning changes, reconcile affected entries and references in scope;
report code or external terminology that still needs migration.

## Maintain ADRs

Record a domain-term, boundary, or design decision when it has meaningful
reversal cost, would surprise a future reader, and resolves a real trade-off.
Routine definitions need only the glossary. Use `docs/adr/NNNN-slug.md`, taking
the next unused number in the relevant context's ADR directory.

Write a short title and 1–3 sentences covering context, decision, and why.
Add alternatives, consequences, the decisive scenario, or glossary links only
when they add value. Mark unapproved choices as proposed. Revise proposed
records; supersede accepted decisions with a new linked ADR, preserving the
old rationale.

## Finish

Report model changes, scenarios checked, glossary/ADR paths changed, and
remaining questions or implementation drift. Stop when every in-scope change
has a precise definition, tested relationships, and a recorded resolution or
explicit open question. Distinguish scenario reasoning from tests actually run.
