# Authoring kit

## Iteration A — native adventure v1

- [Authoring guide](iteration-a-guide.md): external authoring, revision workflow, validator and synthetic example.
- [Executable contract](iteration-a-contract.md): exact schema, ZIP, Markdown, references, visibility, diagnostics, limits and storage.
- [Manifest schema](../../src/domain/adventure/manifest.schema.json), [entity schema](../../src/domain/adventure/entity.schema.json), [TypeScript contracts](../../src/domain/adventure/contracts.ts).
- [Original Lantern Vault source](../../fixtures/iteration-a/lantern-vault) and [binary package](../../fixtures/iteration-a/lantern-vault.scadventure).

Validation: `node scripts/adventure.mjs validate fixtures/iteration-a/lantern-vault.scadventure`. Authoring: `node scripts/adventure.mjs pack <source-directory> <output.scadventure>`. Node version is pinned by the repository. No AI account required inside the app.

The Foundation synthetic JSON import remains a separate legacy contract; it is not a native adventure package. Maps and Adventure Studio contracts are future iterations; see [Adventure format](../core/adventure-format.md), [Map library](../core/map-library.md), [Adventure Studio](../core/adventure-studio.md). Do not publish private reference content or execute imported code.
