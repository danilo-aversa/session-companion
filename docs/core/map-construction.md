# Map Construction Engine — Studio E, first increment

Mandate: [Issue #93](https://github.com/danilo-aversa/session-companion/issues/93#issuecomment-7473951551), 2026-12-07. G approved; E-first, D-last. Explicit authoring-only exception to pre-game freeze; no session/runtime/transport/UI/schema migration or automatic publication.

Spatial-first, renderer-independent, parametric-first and author-controlled. Recipe version 1 compiles to existing map v2; production facade uses existing geometryValue, compileGeometry, Clipper2, validateMap. No new dependencies. The pure expander resolves frames and references, named repeats, explicit straight hosts, selected perimeter edges, versioned element templates and named-frame constraints. Clipper2 operations produce bounded canonical planar polygons (single connected output); unsupported geometry fails diagnostically. Existing canonical source geometry is not silently rewritten. JSON input bounded and non-executable. No runtime execution or duplicate persisted session authority.

Contract and commands: [authoring guide](../authoring/map-construction.md), [schema](../../src/domain/map/construction.schema.json), synthetic examples in examples/construction. AI kit generates compiled examples using production facade. Preserve old package and map format; package validation still verifies location/entity references. Recipe stays outside package source. Version and SHA-256 readout, explicit revision. Full composite DSL, volumetric collision/CSG, curved automatic perimeters and host openings, physical wall thickness, general solver, direct live edits, visual renderer changes deferred. Do not mark E01–E07 complete solely because initial implementation exists.

Targeted verification: node --test scripts/map-construction.test.mjs; compile both fixtures and build kit at exact commit. No automatic workflows. Actual browser/physical acceptance separate.

Parameter binding increment: typed bounded integer/enum values on allowlisted prototype fields; local profile transforms; explicit keyed placements. Still no general-purpose script evaluator, arbitrary property paths or nested module language.

E06/E07 increment: explicit declared-extrusion overlap and conservative XYZ envelope-clearance constraints, synthetic two-floor lift connection, deterministic read-only revision diff by stable identity. Does not extend live revision migration or infer physical wall thickness.

Hardening: explicit local boundary selections, local-region and oriented edge anchors, intentional relative opening placement. Legacy world perimeter behavior is unchanged; no canonical map or renderer change.

E05/F05 foundation: bounded version-pinned assembly groups of explicit templates, per-child typed values/overrides/omission, relative XYZ transforms and named repeat keys. No recursive expansion, automatic topology or prefab requirement.

E07 hardening: source-map report, canonical diagnostic provenance, inspect CLI, property-order-independent revision diff, bounded file read and canonical schema drift check at kit generation. Reports private to authoring; no projection or package changes.

Cycle 2 extends the foundation with stable local boundary selections, deliberate host placement, bounded assemblies, diagnostic provenance and inspect; kit 1.3.0 generates five synthetic recipe/map/report sets once the actual build succeeds. See checkpoint for verification limits.

E01/E05 refinements: bounded shared dimensions with explicit allowlisted targets and exact affine integer formulas; lazy cross-floor anchors inherit XY orientation with receiving floor-relative Z. Stable source identities are checked before expansion; door endpoint generation is direction-independent.

E01/E02: bounded directed path-guide measurement over canonical compiled points, profile-path anchors and keyed path stations. Same tessellation and orientation conventions; no second curve flattener and no curved-host cut implementation before A02.

E04 supports explicit componentAt selection of disconnected planar operation results with bounded contour/hole checks, no implicit largest-component heuristic. Canonical parse diagnostics with collection indices resolve through the expanded draft to source IDs when unambiguous.

E07: exact canonical-map to explicit-recipe conversion, with explicit element-order permutation and strict roundtrip comparison; schema v1→v2 is the only declared normalization. Existing runtime maps/session data are never modified. The kit build checks roundtrips for each synthetic fixture.


### E-to-A integration boundary
E exposes shared dimensions, cross-floor anchors, directed tessellated path stations, explicit planar-component selection, and verified explicit map-to-recipe conversion as candidate authoring capabilities. A must extend canonical contracts and matching authoring schema/compiler/registry/decompiler/kit together; curved-host cutting, swing metadata, actual thickness and 3D overlap remain A work. The exact production dependency/build gate remains mandatory before integration. See the [checkpoint](../checkpoint/map-construction.md).
