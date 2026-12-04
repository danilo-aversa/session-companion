# PD-01C — Adventure Reader and reference system

Status: **Accepted by maintainer — STEP 09, option B**
Date: 2026-12-04
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)
Preceding decisions: [Adventure format](adventure-format.md), [Adventure Studio](adventure-studio.md), [Session management](session-management.md).

## Accepted decision

Provide a native Markdown Reader with controlled semantic components, typed adventure entities, explicit references and a unified searchable reference index. Reader and Reference are complementary views of the same authored content, not separate encyclopedias.

- Reader supports ordered chapters and sections, navigable table of contents, search, bookmarks, restored reading position, contextual entity previews, reverse links and explicit map/handout links.
- Reference supports direct entity lookup and filters. Candidate entity types include locations, NPCs, factions, encounters, events, objectives, treasure, puzzles, clues, handouts, lore and notes; actual initial coverage must follow concrete use cases.
- Canonical entity descriptions are not duplicated across documents. Stable identities are independent of labels and positions. Relationships are explicit and validated, not inferred by AI.
- Semantic Markdown components support RPG-specific presentation such as read-aloud text, DM notes, checks, encounters, secrets and handouts, alongside standard safe Markdown.
- System-specific content, such as a D&D skill check or stat block, remains optional and adapter-aware; a system-neutral adventure must remain usable without it.
- Distinguish authored facts, mutable session state and personal annotations. Reader navigation is independent from map and projector state. Projection/disclosure requires explicit DM action.
- Private DM notes and undisclosed content are excluded from unauthorized player/projection payloads. Safe rendering is required; no arbitrary active HTML or generated executable code.
- Studio and Reader share schemas and production renderers. No separate wiki platform, generalized ontology, knowledge-graph editor or automatic inference in current scope.

## Detailed design pending

Exact entity catalog, relationship semantics, Markdown extensions, reference syntax, indexing and search ranking, annotation storage and permissions, missing-reference diagnostics, accessibility and device layouts. Implement incrementally with real table-use cases. No implementation authorized by this decision alone.
