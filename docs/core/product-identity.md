# PD-00 — Product identity: system-neutral core

Status: **Accepted by maintainer — STEP 01, option B**
Date: 2026-12-04
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)

Session Companion is an open-source browser-based companion for in-person tabletop RPGs. It supports human adjudication, physical dice and paper notes rather than replacing them.

## Accepted decision

- The adventure, map, reader, projection, library and session infrastructure is independent of any particular RPG rules system.
- D&D 2024 (5.5e) is the first officially supported rules adapter, including character sheets, basic deterministic calculations and Foundry actor JSON import.
- Additional systems can be introduced through explicit adapters later; a universal rules editor, scripting language or multi-system character builder is not required in the initial release.
- Rules-specific concepts belong to adapters or explicitly typed optional content, not mandatory fields in the core adventure/map schema.
- The core must allow an adventure with no character engine or rules adapter selected.
- No digital dice engine, automatic attack resolution, targeting, token movement or tactical VTT simulation.

## Design implications

Use a portable system-neutral content model and shared renderers. Character sheet layout, derived statistics, resource semantics, validation and source import may be system-specific. Preserve the ruleset and version on rules-dependent data; unknown adapters must not silently apply D&D rules. The first independent acceptance scenario includes an adventure usable without a D&D sheet, plus separate D&D 2024 character tests.

The remaining product blueprint in Issue #1 is still a proposal. This decision does not approve any particular stack, package schema, hosting backend, UI layout or implementation milestone. No feature implementation is authorized by this decision alone.
