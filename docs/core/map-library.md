# PD-02B — Parametric map libraries and construction standards

Status: **Accepted by maintainer — STEP 04, option B**
Date: 2026-12-04
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)
Preceding decision: [Map Engine](map-engine.md)

## Accepted decision

Use versioned, parametric, composable map components. Avoid both a fixed prefab-only catalog and arbitrary per-adventure executable graphics. Human and AI authors use the same declarative contracts; the application owns renderers and validation.

Organize the catalog into three logical families:
- Geometry: rectangles, polygons, circles, arcs, curves, sectors, paths, holes and bounded composition.
- Architecture: rooms, walls, openings, doors, windows, columns, stairs, ramps, lifts, bridges, railings and other structural elements.
- Objects: furniture, containers, equipment, infrastructure, terrain and vegetation, with connection points where relevant.

These examples indicate the intended scope, not a mandatory initial inventory. Each supported component has a stable type identity and schema version, documented parameters and constraints, dimensions/footprint and anchors where meaningful, deterministic shared rendering, supported theme variants, validation, authoring examples and functional/visual regression tests. Reusable declarative compositions must be bounded and validated; no arbitrary executable code or active markup. Geometry, physical footprint, cosmetic styling and mutable game state remain separate. Extend the library when concrete use cases justify it.

## Construction standard

Use a staged, iterative authoring process: spatial program and topology; architecture; functional infrastructure where relevant; furnishing; presentation; gameplay links. Validate each applicable stage and preserve stable identities and unaffected geometry during revisions. Do not require industrial infrastructure for ordinary maps. Record intentional exceptions. Automated checks detect geometric and structural errors but cannot certify engineering realism or narrative quality.

The exact primitive registry, coordinate conventions, tolerances, composition operators, visual themes, validation algorithms and first-release coverage remain detailed design work. No implementation authorized by this decision alone.
