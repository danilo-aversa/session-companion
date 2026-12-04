# PD-07 — Software architecture and infrastructure

Status: **Accepted by maintainer — STEP 12, option B**
Date: 2026-12-04
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)
Preceding decisions: [Session management](session-management.md), [UI/UX](ui-ux.md).

## Accepted decision

Use a modular monolith in a single repository: strict TypeScript, React, Vite, SVG maps, centralized CSS design tokens, JSON Schema and safe Markdown. Separate domain engines, presentation and data adapters. Use IndexedDB for local persistence, GitHub Pages for static distribution, and Supabase as the approved shared-service direction, subject to security, quota and feasibility qualification before deployment. Vitest, Playwright and GitHub Actions provide automated verification and deployment.

- Geometry, rules, validation and state-transition logic must be testable independently of React, browser and backend where applicable. Share schemas and validators with the external authoring kit and a CLI.
- One canonical implementation per responsibility; explicit module boundaries, shared contracts and dependency direction. Avoid speculative abstractions, unnecessary dependencies and duplicated engines.
- Local preparation and solo use must not require the cloud. Shared multi-device synchronization requires an available authoritative service. No secrets in the public frontend; enforce authorization and data isolation server-side. Private assets and adventures are not published to GitHub.
- No Electron, mandatory local server, native executable, microservices or custom backend without demonstrated requirements. No mandatory paid infrastructure; verify actual free-tier conditions and do not guarantee future pricing.
- FUNCTIONAL-FIRST. Security, performance, accessible responsive UI, import validation, recovery and meaningful automated tests begin in Foundation. Qualify actual Pages deployment, PC, iPad, Android and iPhone workflows before claiming corresponding support. Distinguish automated browser emulation from physical-device evidence.

## Detailed design pending

Exact supported dependency versions, package manager, module paths, schema implementation, backend project/configuration, authentication and synchronization protocol, storage limits and conflict recovery, CI checks and release gates. Supabase service configuration and deployment remain unauthorized until the relevant implementation mandate. No feature implementation is authorized by this decision alone.
