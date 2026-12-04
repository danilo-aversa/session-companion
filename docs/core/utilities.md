# PD-06 — Utilities and DM tools

Status: **Accepted by maintainer — STEP 10, option B**
Date: 2026-12-04
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)
Preceding decisions: [Adventure state](adventure-state.md), [Character engine](character-engine.md), [Adventure Reader](adventure-reader.md).

## Accepted decision

Provide a shared native registry of configurable, reusable utilities. Distinguish universal utilities, ruleset adapter utilities and adventure-specific instances composed from supported types and parameters. Do not build a generalized dashboard/automation authoring platform.

- Candidate universal types: timers, narrative clocks, journal, manual trackers, handouts, audio links, reference tables and projection controls.
- Candidate D&D 2024 types: manual initiative and encounter trackers, party overview, imported creature/reference data, resource and XP bookkeeping.
- Adventure-specific instances may configure these types and bind them to existing declared state and authorized entities. Use canonical state instead of duplicating adventure, character or projection engines.
- Utilities support contextual launch from Reader/maps, pinning and multiple concurrent instances where meaningful. Use shared component library, documented versioned schemas and validation.
- Separate private DM, player-owned and explicitly public data; never disclose hidden content. DM controls actions; physical dice and manual adjudication remain central. No digital dice engine, targeting, automatic attack/damage resolution or VTT mechanics.
- Distinguish persistent session records from ephemeral tools. Define revision-aware updates, recovery and conflict behavior. No arbitrary executable widgets or scripts.
- External audio links must not require a paid integration; full playback/mixing is deferred until a concrete requirement justifies it.
- Start with a small useful catalog; the examples above are candidate families rather than a commitment to implement all of them in the first release.

## Detailed design pending

Exact initial catalog, instance schemas, canonical data bindings, permissions, persistence and timer semantics, responsive UI, accessibility and acceptance fixtures. No feature implementation is authorized by this decision alone.
