# PD-01 — Native adventure architecture

Status: **Accepted by maintainer — STEP 02, option B**
Date: 2026-12-04
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)
Preceding decision: [Product identity](product-identity.md)

## Accepted decision

An adventure is a portable, versioned, declarative content artifact, not an independently executable application. Human and AI authors use the same content contracts. Session Companion owns validation, rendering, interactions and live session state.

- Narrative documents use Markdown with controlled semantic extensions.
- Maps, entities and their relationships use validated declarative data; media are referenced assets.
- Stable identities connect locations, map elements, encounters, NPCs, handouts and narrative sections independently of labels or presentation.
- Content revisions, schema versions and mutable session state are distinct. A running session references a specific adventure revision; compatible revisions require explicit migration, not silent replacement.
- Reusable React/SVG/HTML/CSS components and design tokens belong to the software, not generated per adventure.
- No arbitrary executable JS, React, CSS or active HTML in imported packages. Imported descriptions and assets are untrusted; validation and safe rendering are required.
- Interactive mechanisms such as doors, lifts, switches and puzzles may use bounded, versioned declarative behaviors implemented by the engine. A DM retains manual control. No arbitrary scripting runtime or custom executable plugin requirement.
- Legacy standalone HTML adventures are references or conversion inputs, not inherently compatible native packages.
- AI authoring guide, schemas, registry, examples, validation and preview use the same contracts as the application. External AI file-based authoring is possible without an AI account inside the app.

## Proposed package shape (not yet a final schema)

A ZIP container (candidate extension .scadventure) with manifest.json, adventure Markdown, maps JSON, entities JSON, optional character imports, handouts and assets. Exact paths, manifest fields, Markdown extension syntax, ID format, asset limits, compatibility and migration rules require detailed design before coding. Private DM data and original imported assets must not be sent to players or committed to the public repository by default. Public projections derive authorized content only.

This decision approves the declarative architecture, not the exact package schema, map taxonomy, backend, implementation schedule or individual behavior catalog. No feature implementation is authorized yet.
