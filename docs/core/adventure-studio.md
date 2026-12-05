# PD-01B — Adventure Studio and AI authoring

Status: **Accepted by maintainer — STEP 07, option B**
Date: 2026-12-04
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)
Preceding decisions: [Adventure format](adventure-format.md), [Map library](map-library.md), [Adventure state](adventure-state.md).

## Accepted decision

Provide a lightweight native Adventure Studio plus a versioned external AI Authoring Kit. Human authors and external AI use identical declarative content contracts. Neither an integrated chatbot nor an AI account/API key is required for ordinary preparation and play.

- Studio supports editing Markdown and structured content, chapter organization, typed entities and map/component properties, references, assets, validation and previews rendered by the actual production engines.
- External AI receives a documented authoring guide, narrative and geometry standards, component and behavior registries, schemas, templates, examples and machine-readable validation diagnostics. Keep documentation and executable schemas consistent.
- Authoring workflow: brief and outline; narrative/spatial planning; geometry; narrative, encounters and assets; declarative interactions; validation; actual preview; focused revision; explicit approval and export. Iteration and partial drafts are permitted.
- Accept complete packages and design scoped revision patches with stable identities and base-revision checks. Preserve unrelated work. Show changes and conflicts before accepting a revision. Do not silently overwrite live session state or approved content.
- Separate draft, validated content, approved portable revision and public sharing. Structural validity does not certify narrative quality, rules accuracy or visual quality. Do not publish private content without explicit intent.
- Initially prefer map inspection, typed property editing and actual previews over a full CAD-style graphical editor. Advanced manual drawing, embedded chat and direct AI/MCP integration may follow demonstrated needs. The initial workflow must work without them.
- Use shared validation and renderers across Studio, Reader, Map Viewer and Projection. Human editing and offline preparation remain possible.

## Detailed design pending

Exact authoring surface, semantic Markdown syntax, schema registry, diagnostics format, patch protocol, conflict resolution, draft recovery, preview and acceptance gates, and initial authoring-kit coverage. No feature implementation is authorized by this decision alone.

## Superseding maintainer decision — 2026-12-05
Manual Adventure Studio is retired from the product. All adventure preparation and revision is AI-first, performed externally using the versioned AI Authoring Kit. Session Companion imports, automatically validates, previews/reads and plays complete .scadventure packages. No built-in manual authoring workspace, draft editor, map editor or Studio route in normal application; no further Studio development/QA. Four fixed global destinations: Library, Characters, Live Session, Preferences. Retain the kit, schemas, validators, CLI, declarative contracts, shared map/render engines and any compatibility/recovery code needed to read/export existing user data. Existing Studio source and drafts are preserved inactive; no destructive migration or deletion of user data. Old Studio URLs redirect to Library. Kit download in Preferences > About & diagnostics and public authoring-kit.zip. This overrides earlier PD-01B manual editor approval and related roadmap/iteration requirements, not the AI content standards or runtime. No automatic testing.
