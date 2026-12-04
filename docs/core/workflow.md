# PD-08 — Development organization and quality

Status: **Accepted by maintainer — STEP 13, option B**
Date: 2026-12-04
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)
Preceding decisions: [Architecture](architecture.md), [UI/UX](ui-ux.md).

## Roles

- CHAT 01 — Direction: permanent decisions, detailed specifications, roadmap, scoped mandates, integration and final acceptance.
- CHAT 02 — UI/UX: visual identity, shared UI library, accessible responsive interfaces and renderers within assigned ownership.
- CHAT 03 — Development: domain engines, contracts, importers, persistence, synchronization and infrastructure within assigned ownership.
- CHAT 04 — Testing & QA: independent functional, security, compatibility, visual and performance qualification.

Use lean coordination, clear ownership and dependencies, scoped branches and PRs. No artificial parallelism, overlapping edits or Workbench-scale reservation/check-in bureaucracy. Direction integrates after appropriate independent verification. A replacement chat inherits the role from repository instructions, current checkpoint and active mandate, not from assumptions.

## Documentation

GitHub is the authoritative project source. AGENTS.md is the entry point; docs/core contains durable decisions and specifications; docs/checkpoint holds current status; docs/chronology records historical deliveries; docs/authoring contains public authoring contracts and examples. Issues carry mandates and defects; PRs carry implementation and evidence. Avoid duplicated authoritative information.

## Quality and cycle

Design -> implementation -> independent qualification -> integration -> acceptance of exact integrated composition -> checkpoint. FUNCTIONAL-FIRST: each increment leaves a runnable product. Require deterministic domain tests, negative schema/geometry/security fixtures, import/export/recovery checks, shared UI compliance, human-reviewed visual baselines, measured performance and actual Pages deployment verification. Qualify relevant desktop, iPad, iPhone and Android workflows; distinguish browser emulation from physical-device evidence. Never claim a pass for a test not run. Record failures, limitations and blockers. Protect private adventure/player data in fixtures and published examples.

## Detailed design pending

Branch/merge rules, initial mandates, CI commands and gates, quantitative performance budgets, exact acceptance matrix and milestone roadmap. The role system and quality principles are approved, but no feature implementation is authorized by this decision alone.
