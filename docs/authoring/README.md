# Authoring kit

## Iteration A — native adventure v1

- [Authoring guide](iteration-a-guide.md): external authoring, revision workflow, validator and synthetic example.
- [Executable contract](iteration-a-contract.md): exact schema, ZIP, Markdown, references, visibility, diagnostics, limits and storage.
- [Manifest schema](../../src/domain/adventure/manifest.schema.json), [entity schema](../../src/domain/adventure/entity.schema.json), [TypeScript contracts](../../src/domain/adventure/contracts.ts).
- [Original Lantern Vault source](../../fixtures/iteration-a/lantern-vault) and [binary package](../../fixtures/iteration-a/lantern-vault.scadventure).

Validation: `node scripts/adventure.mjs validate fixtures/iteration-a/lantern-vault.scadventure`. Authoring: `node scripts/adventure.mjs pack <source-directory> <output.scadventure>`. Node version is pinned by the repository. No AI account required inside the app.

The Foundation synthetic JSON import remains a separate legacy contract; it is not a native adventure package. Adventure Studio contracts are future iterations; see [Adventure format](../core/adventure-format.md), [Map library](../core/map-library.md), [Adventure Studio](../core/adventure-studio.md). Do not publish private reference content or execute imported code.

## Iteration B — native adventure v2, Map Engine

- [Executable map contract](iteration-b-contract.md), [map schema](../../src/domain/map/map.schema.json), [projection schema](../../src/domain/map/projection.schema.json), [v2 manifest schema](../../src/domain/adventure/manifest-v2.schema.json).
- [Geometry qualification](geometry-qualification.md) and [third-party notices](geometry-notices.md).
- [Original Meridian Observatory source](../../fixtures/iteration-b/meridian-observatory) and [binary package](../../fixtures/iteration-b/meridian-observatory.scadventure).

Validate: `node scripts/adventure.mjs validate fixtures/iteration-b/meridian-observatory.scadventure`. Pack: `node scripts/adventure.mjs pack fixtures/iteration-b/meridian-observatory <new-file.scadventure>`. Source is immutable by revision: change revision for any authored modification. Draft topology first (floor bounds/elevation, region footprints, isolated spaces and connections), then architecture/openings, vertical apertures and infrastructure, furnishing/materials, and Reader links. Use authored analytic primitives only; derived rings are not source. An opening is bound to an exact straight host interval; a connector must fit its owning region and have valid target endpoints. The validator rejects invalid geometry rather than repairing it. The fixture contains no private campaign material. Map session state is independent local browser data, not an authored package or portable session backup. Projection is same-origin only, does not render private text or unrevealed geometry, and requires explicit publication.
