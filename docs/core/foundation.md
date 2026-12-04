# Foundation — implementation mandate FND-01

Date: 2026-12-04. Direction working specification implementing approved STEP 01–14. Practical path names, budgets and first-slice details below are Direction defaults, not separately user-approved product decisions. Change with documented evidence; no scope expansion.

## Scope and boundaries

Build one functioning browser app, not empty architecture or nonfunctional menu placeholders. First local slice: open home/library, import a tiny synthetic versioned adventure manifest (JSON fixture, not final ZIP package), validate it, persist it, reopen after refresh, inspect its title/summary and delete with confirmation; export and reimport a portable local backup. Invalid data must leave previous valid state intact. This is a Foundation storage/validation smoke slice, not Iteration A's complete adventure contract. Version explicitly and plan migration; no claim complete native format. Minimal navigation exposes only functioning surfaces plus a clearly labeled future status. Local use does not require credentials or network after cached app assets are available.

Development owns build and application integration, src/domain, src/data, src/app entry/router, tooling and CI/deployment. UI/UX owns src/ui, src/views and design tokens, gallery and styles. QA owns tests/qa and independent evidence; coordinate shared APIs and config via issues before editing another role's files. Development provides initial scaffold and interfaces first; UI/UX can draft design decisions and library specifications immediately; implementation rebases on scaffold. QA designs acceptance fixtures immediately, then runs against exact candidate. Direction controls integration order and final acceptance.

## Technical baseline

Strict TypeScript + React + Vite, one root package and lockfile. Select a current supported stable Node LTS and compatible pinned stable dependencies (verify official docs before selection; no experimental runtime requirement), document exact versions and reproducible commands. Prefer npm unless a concrete reason supports another manager; use one lockfile only. Base path supports GitHub Pages repository subpath; navigation reload and direct entry must work, hash routing acceptable. Use IndexedDB with explicit versioning, transactions, error states, quota/eviction warnings, import size bound (initial fixture maximum 1 MiB), safe JSON parse + schema validation, no dynamic script execution. No external fonts or runtime CDN required. Cache only application assets with versioned offline strategy; do not cache private API payloads in shared service worker caches. Explicit backup/restore and delete actions; failed restore must be atomic. Never assume browser storage durable. Do not create Supabase resources now; document future adapter boundary without fake backend. No actual player authorization or multi-device support in Foundation.

## Minimum UI

Responsive neutral shell, usable Library/home with import/export, detail, delete confirmation, empty/error/loading states, settings limited to functioning preferences/backup. Shared UI tokens and production primitives (button, input/file import, dialog, status, navigation, empty/error state) with semantic accessible markup and a real development-only gallery. Theme architecture separates application/adventure/map presentation; only implement necessary initial light/dark or neutral theme variants, no speculative full theme catalog. UI compliance check with passing/failing fixtures and reviewed screenshot baselines. No fake live controls.

## QA and acceptance gates

1. Clean checkout reproducible install, lint, typecheck, unit tests, production build; package audit report with relevant risks triaged.
2. Actual browser flow: valid synthetic import -> list/detail -> reload -> export -> reset/delete -> reimport; duplicate ID handling documented; invalid JSON/schema/version/oversize and script-like input safe; failed backup restore preserves original state. No private fixtures.
3. Offline after one successful online load: reopen, use local library and backup; service-worker update/recovery tested; explicit unavailable initial offline condition. Storage error and quota simulation; no data loss on malformed import.
4. Production subpath build and actual GitHub Pages publication verified by Direction; CI must not publish failed candidate. PR checks run without cloud secrets. If Pages cannot be configured using available tools, record precise manual action and verify after configuration; no false deployment claim.
5. Playwright Chromium, Firefox, WebKit automated desktop (1440x900), tablet (820x1180) and phone (390x844) representative views; assess keyboard, focus, touch targets, contrast, overflow, long names and meaningful errors. Physical Windows/desktop, iPad, Android/iPhone tests where available; unavailable tests explicitly NOT_RUN, never equate emulation with actual devices. Direction distinguishes provisional acceptance from qualified support.
6. Initial measurable budgets (proposed operational targets): initial compressed JS <=250 KiB, compressed CSS <=60 KiB (report actual gzip sizes); on declared reference desktop with warm cache usable Library <=2 s median over 5 runs; import+validate+persist 1 MiB <=1 s median over 5 runs; basic UI interaction p95 <=100 ms for a documented 50-action sample; report hardware/browser/cache and raw measurements. Treat missed targets as defects or documented evidence-based revised budgets, not automatic passes. Avoid claiming physical mobile performance from desktop emulation.
7. Actual UI library checks and reviewed visual references; zero unhandled runtime exceptions in smoke tests. Report exact commit and commands for every result.

## Exclusions

Full adventure ZIP/Markdown Reader, geometry renderer, character sheets/Foundry importer, cloud auth/sync, Studio, utilities, rule automation and Character Builder. No app-specific content from Forgia uploaded. No license change. Foundation exits only after independent qualification and Direction review of exact merged composition. Future features require later mandates.
