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

## Geometry kernel qualification — Direction clarification, 2026-12-05
Do not reimplement a general-purpose computational geometry kernel. Qualify maintained, permissively licensed, browser/Node-compatible dependencies behind a narrow project-owned adapter, shared by runtime and CLI. Preferred candidates: [Clipper2 TypeScript port](https://github.com/countertype/clipper2-ts) for integer polygon boolean operations and offsets; [Flatten.js](https://github.com/alexbol99/flatten-js) for segment/circular arc intersection, distance and containment where needed; [RBush](https://github.com/mourner/rbush) for broad-phase spatial indexing when measured useful; [robust-predicates](https://github.com/mourner/robust-predicates) for robust orientation predicates if the chosen kernel does not supply them. A candidate is not an approved installed dependency. Compare the minimum sufficient set; avoid duplicate geometry kernels with incompatible tolerances. Pin versions and lockfile, verify exact package/repository identity, GPLv2 compatibility including transitive dependencies and license notices, maintenance, security audit, ESM/browser and CLI parity, actual offline build, lazy bundle delta and performance. If a candidate fails, use a demonstrably qualified alternative (e.g. polygon boolean library) or bounded project-specific code only with documented evidence. No network runtime/CDN. No full CAD/3D dependency.
Keep canonical authored geometry independent of external library classes: integer millimetre DTO, explicit floor elevations, bounded curve representation, stable IDs, topology and layer semantics. Adapter owns fixed numeric tolerance, bounded deterministic curve tessellation with documented maximum deviation and resource cap, polygon ring orientation (screen Y down), canonical quantization, validation and normalized output ordering. Do not silently repair malformed input using clipping; reject degeneracy, self-intersection and invalid holes before constructive operations. Integer source coordinates do not eliminate rounding at intersections. Preserve source curves and geometry, derived polygon approximations are not source-of-truth. Validate near-tangent/collinear/coincident edges, tiny gaps/slivers, concave rings and nested holes, large coordinates, invalid topology, transformations, offsets/joins, floor overlap and cross-floor connectivity; compare known independent geometric invariants and fixture oracles, exercise actual browsers + Node and deterministic repeat results. Spatial index is only a broad-phase candidate filter; exact predicate/geometry remains necessary. Enforce bounds before invoking expensive operations, bound intermediate/output complexity and fail closed. Geometry kernel never decides visibility/authorization; project-owned semantics and sanitized projection DTO remain authoritative. Keep SVG renderer software-owned and independent of geometry-library object types. Publish qualification evidence and adapter API before consumers rely on a dependency. Development owns kernel selection and adapter; QA independently challenges geometry and performance; UI/UX consumes compiled geometry, not an independent kernel.


## Architectural renderer — approved Rev. 3 direction (2026-12-06)
The shared SVG renderer composes a bounded, deterministic wall network from compiled centerlines. All variants share the same width, border, butt endpoints and bounded miter joins. Positive-winding compound footprints are painted once for the outline and core; material marks remain clipped to the core and clear of junctions. Hosted openings subtract only collinear intervals, including duplicate shared walls, before network composition, and use the same section at their jambs. Region surfaces are behind architecture; authored room walls suppress synthetic room perimeters; old outline-only rooms retain their fallback. Map schema 2 adds an optional registry-validated variant; map schema 1 remains readable unchanged. Public projection schema 2 carries only the disclosed variant and room-outline flag, accepting older v1 snapshots. Refresh both Master and Projection for new v2 snapshots. The catalog is generated by the existing authoring kit. Visual marks are not physical wall thickness, collision, or door state. Existing UI shell, control and transport authority are preserved. Basalt and Limestone are optional map palettes alongside Blueprint and Obsidian; Projection retains its local Obsidian palette. No new dependencies, automatic tests, private assets or campaign files.


### Operable doors
The Master selects a door or opens its context menu and explicitly opens/closes it. Hinged leaves rotate; the swing arc is dashed. Bulkhead, sliding and gate variants show an open passage; archways are not operable. Closed is the default for legacy maps and sessions. The sparse `openDoors` set is private session state persisted by the existing map state store, including browser IndexedDB; only disclosed open doors carry `doorOpen: true` in the v2 projection. No automatic disclosure, traversal, locks or changes to authored geometry. A reveal reset preserves door state. Projection devices cannot mutate it.

Hinged door presentation (approved polish): 220 ms hinge-local rotation and dashed arc fade; the arc is invisible when fully closed and still follows the existing zoom detail policy. Initial/reconnected rendering uses the saved state immediately, and reduced-motion preferences skip animation. Only the visual transform changes; the state and projection contracts remain unchanged.

## A01 hinged openings (2026-12-09)
Map schema 2 adds optional validated `swing` metadata for hinged doors (start/end/both, side, angle, asymmetric split). Shared renderer uses the same leaf geometry in Master and sanitized Projection. Existing state and old maps retain defaults. Authoring compiler, schema, converter, kit and targeted tests extended together. No new state authority, auto-generated doors, or collision simulation.

## A02 measured curved hosts (2026-12-09)
Canonical wall host intervals accept exact directed subchains of existing curve tessellation. The same measurement supports validation, construction, floor cuts and reverse conversion. Vertex stations use cumulative length rounded to integer mm; non-lattice positions reject. Opening path retains the boundary while rigid leaf uses its chord; shared renderer cuts only actual opening segments. Public filtering unchanged. This is a bounded initial A02 increment, not a complete tangent-continuity/analytic-arc or arbitrary shared-boundary solver.

## A02/A03 follow-up
Construction checks coincident segments of canonical curved tessellations, including reversed duplicates, and refuses implicit shared hosts. Wall network uses density-selected sweep axis and stable sorted output, retaining bounded miter and paint limits. Different tessellations of geometrically equivalent arbitrary curves are not yet a full equivalence solver. A03 room-only world-anchored semantic floor finish supports eight patterns, scale/orientation/intensity, pattern sharing, evenodd holes, pixel LOD and filtered Projection. Legacy absence preserves existing rendering. Local overlays and dynamic conditions deferred; no material-based collision inference.

## A04 first straight-flight increment
Stair metadata is independent of the authored footprint and shares its local/world transform. Validate the flight rectangle inside the footprint and require lower/upper connection points to match declared ends. Existing rise and upper aperture validation remain authoritative. The renderer derives directed ascent and tread positions; no physical simulation or automatic topology. L/U/helical stairs and intermediate landing structures remain open.

A04 composite stair routes support L/U or other non-overlapping straight flights with explicit landings and cumulative rise, through the same map schema, construction transforms, sanitized Projection and shared renderer. Bounded geometry, exact footprint coverage, full edge contacts and endpoint constraints. Spiral/winder and vertically overlapping flights remain separate capabilities.

## A05 bounded spatial solids
Schema 2 adds platform slabs and positive-area/positive-height overlap validation for platform/column/furnishing extrusions. Canonical geometry + z/height is the sole source; public volume is derived only after disclosure and used for top-surface ordering. Schema 1 retains planar collision checks. Regions/floor extents and actual traversal remain unchanged; supports and mezzanine connectivity are not inferred. No 3D renderer or physics.

## A06/A07 first physical-section increment
Explicit barrier line geometry with parapet/balustrade/railing variant, shared dedicated plan symbols, required physical thickness. Optional wall thickness (including opt-in perimeter defaults and overrides) and derived opening thickness preserve source z/height and centerline reference in disclosed compiled section metadata. Graphic wall network and normalized barrier width remain independent. Actual offset footprint, volumetric junctions and lintel/sill geometry still need a later A07 compiler; physical collision is not inferred from strokes. Secondary support and window variants remain open.

## B04/B07 bounded door dynamics
Private lock and discovery policy is separate from door motion. The existing map store/reducer is sole authority for manual commands, including validated sparse overrides and discovery state. Hidden doors never enter the public compiled opening list, so host wall remains continuous; discovery still requires both linked regions to be disclosed. No lock metadata in Projection. Visibility reset clears discoveries, not locks or motion. Tool-variable binding (B06) remains separate and must not introduce dual authority.

B01/B07 moving bridge increment: authored deployed rectangular deck and directed motion axis, retract fraction or raised angle; private versioned stowed state; mechanical availability derived from canonical state, public filtered motion/flag, shared reduced-motion-aware SVG transition. No topology rewrite, no physical dynamics or auto traversal. Legacy bridges remain fixed.


## B06 — bound moving bridges
For a v3 adventure, add optional `bridgeBindings` to `interactions/session.json` (not to the map recipe). A binding identifies one existing moving bridge using `mapId`, `floorId`, `elementId`, an existing boolean `variableId`, and `stowedWhen` (boolean). Example: `{"mapId":"construction-mobile-bridges","floorId":"ground","elementId":"draw-deck","variableId":"bridge-deployed","stowedWhen":false}`. Author ordinary set effects, including contextual manual actions if desired. The boolean variable is the sole authority: never also write the bound bridge into the map store. One binding per target; multiple bridges may deliberately share a variable. No arbitrary code, auto-trigger, or implicit region disclosure. The Live Director derives motion from a confirmed, scoped tools snapshot; its bridge menu opens contextual interactions. Undo uses the existing tool transition. If no confirmed snapshot is available, the Director must not publish guessed geometry. The standalone map workspace refuses to open maps with bound bridges until local tools and local projection authority are integrated; the live Director is the supported route for this increment. Geometry, construction recipes and map schema are unchanged. Public projection carries only disclosed geometry and motion, never the binding or variable.


## B02 — Two-stop moving lifts

On a schema-2 authored lift add `liftInitial: "lower"` or `"upper"`. Omit the field for a legacy static lift. The existing explicit lift connection supplies the two landings; exactly one authored upper vertical opening must contain the complete lower cabin footprint. The engine derives a landing view, not a second lift element in the source. The private map session stores a single stop override relative to the authored default. Master may call the cabin to either stop, from either landing; current elevation derives from the corresponding floor. The public view depicts the cabin or an empty shaft only when both endpoint regions are disclosed. It never contains private IDs, target-floor labels or stop metadata. Standalone session controls update the already authorized projection subset, and a cross-tab stop change suspends a stale view. The operation is an atomic confirmed arrival, not continuous animation, passenger transport or multi-stop scheduling. See `examples/construction/moving-lift.recipe.json`.


## B03 — Portcullises and retractable wall panels

Use an explicit schema-2 door with variant `portcullis` or `sliding-wall`, a straight hosted opening and a declared door connection. Both inherit the existing versioned door open/closed state, lock and independent secret discovery. The portcullis rises out of the plan; the sliding wall retreats toward the directed opening start. Their visual transition does not move tokens or affect traversal until the authoritative command is applied. Jamb width and wall-network section remain shared. Hidden openings are not cut from the public wall until discovered and both endpoint regions disclosed. No automatic wall placement, no separate state or continuous collision simulation. See `examples/construction/moving-barriers.recipe.json`. Floor hatches and arbitrary translated wall structures remain outside this increment.


## B03 — Floor hatches

A schema-2 upper `vertical-opening` can declare `hatchPolicy: {"connectionId":"vertical-link","initiallyOpen":false}`. The referenced stairs, ramp or shaft must end at this single explicit aperture, with matching region and intersecting footprint. A lift is not supported by this policy. The private state stores one override relative to the authored default; open/close in Director or standalone changes only the mechanical availability of that connection. Both endpoints must be revealed before the upper hatch geometry or open/closed public state is sent. The public DTO carries no connection ID or private policy. Example: `examples/construction/hatch.recipe.json`. This is a fixed-footprint cover, not a physical hinge/trajectory simulation. Arbitrary translated walls remain outside this increment.
