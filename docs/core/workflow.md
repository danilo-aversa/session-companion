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

## Autonomous execution — mandatory (Direction clarification, 2026-12-04)

A mandate is an outcome and acceptance boundary, not a maximum list of individual edits. Work independently on all relevant increments until the outcome is demonstrated. Read current main instructions and the latest issue comments, then implement -> run -> inspect failures -> diagnose -> correct -> regress -> polish -> rerun -> publish. Repeat as needed. Do not stop at an initial scaffold, first commit, static check, failed command, preliminary analysis, notification to another role or first defect report. Interim commits, issue comments and draft PRs are progress, not delivery. No arbitrary time or commit targets.

- Resolve defects in your ownership autonomously, including root-cause fixes, reasonable refactors, additional test coverage, edge cases, error recovery, accessibility, performance and polish needed by the accepted scope. Acceptance gates are a floor, not a checklist ceiling. Do not weaken tests, budgets or security to get a pass.
- If an issue belongs to another role, publish a minimal reproduction, proposed correction and regression, coordinate directly on GitHub, and continue all independent work. QA remains independent; may prepare isolated candidate patches and verify them, not silently change production ownership. Owners fix and retest demonstrated defects without waiting for a separate assignment.
- Diagnose environmental blockers using available authorized methods: examine logs, dependency/cache state, exact checkout/ref, normal CI and alternate permitted execution environments. Never bypass administrator restrictions, forge lockfiles/results, expose secrets or use unapproved paid infrastructure. When one path is blocked, pursue other useful verification and implementation. Standard PR-triggered free CI within the existing project is authorized; manual dispatch, deployment, paid resources and cloud provisioning remain Direction-controlled.
- A draft PR may be opened before another branch is merged. Coordinate shared contracts and an exact integration candidate on a non-main ref; Direction owns composition/integration approval. Do not make other teams wait for a main merge just to publish work or test compatible sources together. Report source refs and integrated candidate separately.
- Stop only when all achievable acceptance work and reasonable hardening are completed, or when a concrete external dependency/permission makes further meaningful work impossible after reasonable permitted alternatives are exhausted. State the exact evidence, residual work, attempted alternatives and minimum human action needed. Do not request approval for routine in-scope engineering choices. Escalate only consequential product/scope changes, irreversible actions, costs, privacy/security boundaries, genuine ownership conflicts or real external blockers.
- Final delivery is explicit and evidence-based: PR, exact SHA, functional outcomes, tests actually run with failures and NOT_RUN, unresolved defects and next action. Partial delivery is not acceptance, and the mandate stays active. Do not inflate work with unnecessary features or paperwork.

## Parallel advancement — maintainer instruction, 2026-12-05
Implementation of the next increment need not wait for outstanding qualification of the preceding increment. Direction explicitly authorizes separate non-main workstreams on an identified shared candidate base. Keep the prior qualification branch independent; propagate relevant corrections forward by exact reviewed composition, not by overwriting role branches. No release or main integration of an unqualified composition, no weakening of acceptance criteria. Roles continue independent implementation and QA without idle handoffs. Release and acceptance gates are still mandatory; test completion is not a prerequisite for starting isolated next-increment development.


## Previous coordination hold — 2026-12-06 (SUPERSEDED)

CHAT02 continues under maintainer control. CHAT03/04/05 pause new work, save coherent in-flight changes and report exact refs; await explicit new mandate. See `docs/checkpoint/direction.md` latest integration hold. On confirmed UI completion compose full app from exact current cloud candidate and owner deltas, compile and practically verify before promoting full source to existing main, preserving history/docs/workflows. Subsequent development restarts from that actual main. No native work, new suites, forced ref resets or premature publishing.


## Ripresa operativa dal main — 2026-12-06

ACTIVE; supersedes the coordination hold above. Maintainer authorizes restart CHAT03/04/05 from complete current main, while CHAT02 continues under Danilo's exclusive UI direction. Main is the single current source baseline, not a documentation-only branch. Each role starts from exact current main on a new non-destructive role branch, targets main in PR, integrates small coherent working increments promptly via Direction's reviewed normal merge/commit; preserve other owners' concurrent changes and current UI. Never replace main with stale role tree, force-reset refs, or accumulate large parallel release candidates. Before each integration compare current main and overlap, reconcile functional bindings with 02; perform exact build/targeted relevant checks, fix actual blockers, publish existing Pages flow on reviewed main source. No automatic test suites, unapproved paid resources, native Host work or legacy cloud authority. Existing Supabase project and three relay migrations retained; no reset or automatic DB deploy. Priority real browser Master+phone QR, role claim, canonical operation, durable persistence and reconnect; then Reader/Projection/maps/tools and remaining D&D functionality. Do not equate build with game acceptance. CHAT02 may continue its own UI workflow; do not override it or commission extra visual work.
