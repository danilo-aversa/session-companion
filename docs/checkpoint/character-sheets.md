# CHAT 05 — Character Sheets & D&D Engine

2026-12-05 — ACTIVE / partial delivery, mandate #69, draft PR #70. Dedicated branch `iteration-f/character-sheets`; original integration baseline `ce492e678d6f7844848c99da44d26d98be01550d5f23d1cf4c86760ddb0b42d7`. Latest code head before this checkpoint: `7f3cf65a68db0058ccb8caddc1c6720244deda8bac611cd80686a3b6f325ad8c`. No merge, release or change to published application.

## Reference inspection
- User-supplied Foundry 14.371, dnd5e 6.1.2 and Swipe 2.14.2 archives inspected locally: actor model, sheet/HP/use/quantity templates, advancement, spell/item/activity/effect structures, and mobile interaction patterns. Independent implementation; no proprietary/noncommercial source, assets or private character export committed.
- Real supplied actor: 63 embedded items, 13 spells. Paladin 8, stored Constitution 16 and explicit first-level maximum/remaining average HitPoints choices imply baseline 76 HP (stored current 76, stored max absent). Stored class-level and numeric advancement references imply resource maxima 40 and 2; second resource recovery is +1 on short rest, all on long rest. AC, initiative, speed and other effect-dependent values remain reviewable rather than invented.

## Implemented code
- `src/domain/character/hp.ts`, shared `HealthAdjustment.tsx`, native and remote sheet consumers: explicit damage/healing amounts, temporary HP absorption, capped healing, stale draft handling using existing command paths.
- Native character schema v2 with versioned bounded detail contracts, strict validation, separately retained original, v1 compatibility and legacy archive read adapter. Foundry item, spell, feature, activity, identity, biography and descriptive metadata retained in normalized text/fields. Unidentified/private data filtered; no arbitrary HTML, script, roll or formula execution.
- Shared `SheetDetails.tsx`: collapsible grouped details, spell search, school/preparation filters, activity summaries, desktop/mobile layout; local quantity controls retained. Shared reader supports bounded v2 detail DTO when supplied. No raw image/network loads from source.
- `foundry-baselines.ts`: restricted source-backed HP calculation, numeric class/advancement use maxima, class spell association; explicit partial short/full long recovery integrated in native rest path. Diagnostics updated for resolved values. Descriptions use inert text; public secret markup excluded, malformed public markup fails closed.
- `public-details.ts` exports bounded allowlisted projection and strict validator. `playerSheetV2` is opt-in. Existing v1 transport remains default until CHAT 03 updates validators, seed and authority. Public DTO can omit over-budget details with explicit count; no silent claim of full remote parity.

## Coordination and ownership
- CHAT 02 #63: 7446388187; preserve import identity/archive/library/shell changes; no overlapping edits.
- CHAT 03 #62: 7446388712, 7446517074; #69 contract comment 7446516656. Requested live v2 validators/seed/authority, inventory/rest commands, bounded detail access. CHAT 03 owns shared transport/authority. No response or integrated implementation verified at this checkpoint.
- Direction candidate 60e7448d22a9d6ff5039bddca4cf182ea101f22016a158426ad9bf71fd1c1ed7 reviewed for changed paths; dedicated branch preserved, no reset/rebase.

## Verification
- Eight targeted Node assertions of the isolated HP helper passed: temporary absorption, spillover, zero floor, maximum cap, immutable input, invalid negative/fraction/out-of-range amounts.
- Read-only inspection of supplied actor verified the stored advancement choices, class level, use references, recovery entries, and effect change keys. This is source inspection, not proof of execution of the complete importer.
- Repository checkout attempted from runtime; GitHub DNS/network unavailable. No full TypeScript compilation, browser execution, backup/restore round-trip or two-device sync demonstrated. No automated suite, workflow or deployment triggered. All other checks NOT RUN.

## Remaining work / acceptance blockers
- Wire and verify real v2 seed, authority, transport, restart persistence and remote mutation; coordinate with CHAT 03. Verify actual import/reopen of private actor locally and compare displayed values with Foundry. Public signaling remains unconfigured in baseline.
- Complete mutable status/death saves/exhaustion/inspiration, equipped/attuned/prepared toggles, currency, favorites, full effect and action support, richer source-safe description presentation, all sheet sections and full player parity. Unsupported active effects, computed values and arbitrary formulas must remain explicit review items.
- Integrated build and targeted real browser/device acceptance remain required. This is a partial implementation, not closure or certification of #69.
