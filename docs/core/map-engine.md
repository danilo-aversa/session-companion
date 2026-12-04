# PD-02 — Map Engine: geometric model

Status: **Accepted by maintainer — STEP 03, option B**
Date: 2026-12-04
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)
Preceding decisions: [Product identity](product-identity.md), [Adventure architecture](adventure-format.md).

## Accepted decision

Use vector 2D plan geometry with explicit vertical information (2.5D). A grid is an optional representation and authoring aid, never the canonical geometry. Full 3D/CAD, physics, automatic line of sight, token simulation and movement are outside the initial product.

The model shall support coordinates and real dimensional scale, polygonal and curved boundaries, openings, floor elevations, vertical extents, overlapping levels, stairs, ramps, lifts, shafts, bridges and multi-level spaces. Vertical sections require sufficient authored geometry; never infer missing volume data from a raster or floor plan. These are architectural capabilities, not a commitment to implement every primitive in the first increment.

Separate five independent concerns:
- Topology: stable location identities, adjacency and connections.
- Geometry: position, shape, dimensions, elevations and extents.
- Appearance: materials, palette, symbols and theme.
- Semantics: purpose and meaning of spaces and objects.
- Session state: discovery, visibility, accessibility and mutable conditions. Visible, discovered, open and accessible are not equivalent.

Use one shared deterministic map renderer with distinct authorized DM/player projections. Geometry validation and visual testing complement human review of architectural plausibility. Intentionally inaccessible or secret spaces and explicitly documented exceptions are not automatically defects.

## Deferred detailed design

Coordinate convention, canonical units and numeric tolerances; primitive schemas and curve representation; containment, intersection and connectivity validation; authoring stages and diagnostics; section capabilities; renderer and component registry; map family priorities, raster imports, projection and reveal policies. Forgia delle Chiavi is a private reference for qualification, not public sample content without authorization.

This decision approves the geometric model and its separation of concerns. Exact schemas, algorithms, implementation scope and release gates remain to be designed. No feature implementation is authorized yet.
