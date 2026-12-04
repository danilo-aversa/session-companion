# PD-02C — Adventure interactions and session state

Status: **Accepted by maintainer — STEP 05, option B**
Date: 2026-12-04
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)
Preceding decisions: [Adventure architecture](adventure-format.md), [Map Engine](map-engine.md), [Map libraries](map-library.md).

## Accepted decision

Use bounded, deterministic declarative interactions instead of static-only reveal or autonomous simulation. Adventure content defines initial state, typed variables and allowed values, conditions, actions and consequences; each session holds its own mutable state independently of the source adventure revision.

- The DM controls narrative adjudication and explicitly triggers actions. The engine checks declared conditions and applies validated consequences. Explicit DM overrides remain available; overrides do not bypass technical validation or authorization.
- Physical state, discovery, visibility and accessibility are independent. Opening a gate does not implicitly reveal the next room.
- Supported behavior families may include doors, lifts, switches, movable bridges, traps, puzzles, event flags, counters, narrative branches, objectives and environment changes, as justified by real use cases.
- No arbitrary executable scripts, continuous physics, autonomous AI adjudication, automated rolls or combat. Keep consequences bounded; validate types, references, permitted transitions and cycles. Reject unbounded or unsafe execution.
- Changes must be atomic, revision-aware and persistable. Retain appropriate history, support undo where safe, export and resume; separate authored content revisions from mutable session state. Multiple independent sessions can reference the same adventure.
- Authorized player/projection views receive only the relevant disclosed data, never private content merely hidden by CSS.

## Detailed design pending

Exact state and behavior schemas, condition operators, transition registry, consequence semantics, history/undo model, conflict handling, migrations and first-release coverage. A finite supported behavior catalog is preferred over a general programming language. No feature implementation is authorized by this decision alone.
