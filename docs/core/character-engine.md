# PD-04 — Character Engine

Status: **Accepted by maintainer — STEP 08, option B amended**
Date: 2026-12-04
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)
Preceding decisions: [Product identity](product-identity.md), [Session management](session-management.md).

## Accepted scope

Implement a native, versioned character data model, JSON import/export, a deterministic basic rules engine and usable desktop/mobile sheets. D&D 2024 (5.5e) is the first officially supported rules adapter; the application core remains system-neutral.

**No Character Builder is in the current scope.** The maintainer explicitly removes guided character creation, class/species/background selection, advancement wizards, feat/spell selection workflows and builder-specific compendium requirements from the current product plan. A future independent builder may produce the same native character JSON, but must not be a prerequisite or receive speculative implementation work now.

## Data boundary

- Native character JSON is a documented, versioned interchange contract, not tied to Foundry or any future builder. Human authors, AI tools and external applications can produce it directly.
- A Foundry actor JSON adapter is the first external importer (reference target: Foundry VTT 14.371, dnd5e 6.1.2). Other formats can have explicit adapters. Validate and normalize all imported data; retain original source privately where applicable, provenance and diagnostics. Do not silently drop unsupported data or execute imported formulas/scripts.
- Separate source inputs, derived statistics, modifiers/overrides and mutable resources. Show calculation breakdowns, missing inputs and unsupported rule cases. Do not claim complete Foundry or D&D rules parity.
- Basic deterministic calculations: ability modifiers, proficiency, skill/save bonuses, AC, initiative modifier, attack/spell modifiers, XP thresholds, supported multiclass and spell capacity, encumbrance and supported resource maxima. Exact coverage and test cases require detailed design.
- Manual management of HP, slots/charges, conditions, consumables, notes and inventory as supported; rest resets only with explicit confirmation and supported rules. Editable imported fields and explicit overrides support corrections and play; this is not a guided character-building or leveling workflow.
- No digital dice engine, targeting, automated attack/damage resolution or VTT mechanics.
- Character archive records and session-specific mutable state are separate. Access to sheets and modifications must be authorized; never silently overwrite reusable archive state. Public content must be appropriately licensed; private character imports are not redistributed.

## Detailed design pending

Native JSON schema, importer coverage and migration rules, modifier precedence, calculation contracts, field-editing permissions, public SRD licensing boundaries and acceptance fixtures (including real martial and caster exports). Prioritize reliable import, faithful display, basic calculations and manual session use. A future Character Builder is explicitly deferred, not a planned current increment. No feature implementation is authorized by this decision alone.
