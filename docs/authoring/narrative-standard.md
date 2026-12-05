# Narrative Standard — initial editorial baseline (E-01)

Purpose: an adventure the DM can conduct directly at the table, not a novel, a loose plot summary or a transcript. These are flexible recommendations; the user's brief overrides editorial targets. Runtime invariants remain in the native schemas/validator and executable contracts. No new fields or semantic tags are introduced here.

## Brief and session pacing
Record outside the package: system/edition, language, player count and level if relevant, target play duration, tone, setting, premise, content boundaries, desired agency, required maps and constraints. State assumptions instead of guessing when a missing fact materially affects play. Plan a beginning, playable escalation, resolution and optional material. Allocate actual table minutes to scenes, travel, puzzles, likely combat, breaks and a flexible reserve (initial suggestion 10–15%). Do not equate reading time with play time. For a one-shot, distinguish must-run and optional scenes, allow shortening without breaking essential clues; avoid brittle single-success gates.

## DM-first structure
- Start with a concise overview (roughly 150–300 words): premise, player objective, actual situation, stakes, main factions/actors and expected ending conditions. Add an at-a-glance route/scene index and practical preparation notes; reveal secrets only to DM.
- For each significant scene/location, provide purpose and entry trigger; sensory read-aloud (usually 30–80 words, 2–5 sentences); what is actually happening and what is immediately visible; significant interactions or choices; checks only where uncertainty matters, with consequence for success/failure and alternative progress; relevant NPC/encounter/clue/handout links; secrets and escalation/exit conditions if relevant. Small transit locations may be 20–60 words, main playable sections often 120–300 words total, pivotal scenes may exceed this. Avoid forced sections with no information. Use tables or short one-level lists when faster to scan. Distinguish direct player-facing text from actionable DM information. No word-count rejection.
- NPC reference: role, motive, knowledge, behavior under pressure, useful cue, relationship links; initial 60–150 words for a substantial NPC. Clue: what it reveals, how discovered, what it enables, alternative if missed. Encounter: goal, setup, participants, tactics/terrain cues, stakes, exit and consequences; use system-specific supported guidance, not fabricated official stats. Handout: exact intended public content and release condition described privately. Canonical entity descriptions are not repeated across chapters; link to typed reference and summarize only immediate table-use facts.
- Write descriptions from observable details, not compulsory player feelings/actions. Avoid lengthy atmospheric monologues, redundant headings, summaries repeated below every section, excessive checks, false choice or gate by one die roll. Preserve tone and language across revisions. Explain unusual environmental mechanisms sufficiently for a DM to improvise; use functional causal chains instead of decorative pseudo-engineering. A map link identifies the real region; do not describe inaccessible routes as open or invent unrepresented architectural features without noting abstraction.

## Exact native syntax
Read iteration-a-contract.md and iteration-b-contract.md. A chapter begins with an explicit stable heading, e.g.:
```md
# Chamber of the lens {#lens-chamber}

:::read-aloud
A pale beam crosses the stone floor. The brass lens trembles above its housing.
:::

The chamber is a calibration station. Inspect [the hall](map:meridian/ground/hall).

:::dm-note
If the players interrupt the mechanism, describe the change before adjudicating consequences.
:::

:::check
A suitable investigation check may identify the obstructed mechanism. On failure, the group can still examine the adjacent controls, at the cost of time.
:::
```
The map link is illustrative syntax using the existing Meridian fixture IDs; only include links whose targets exist in your own package. Supported semantic blocks are read-aloud, dm-note, check, encounter, secret, handout. Private by default. Explicit public heading plus explicitly public semantic block required for public eligibility; never make DM notes or secrets public. For actual public disclosure choose safe text, not private names in labels. Do not use nested lists, unsupported components, arbitrary HTML, generated JavaScript or invented interactive tags. Entity kinds currently location, npc, encounter, clue, objective, handout, lore. Any unsupported concept is expressed as text or existing typed entity, not a new unvalidated type. Automatic interactions await F; manual descriptions do not execute.

## Review checklist (human, with optional advisory lint)
Check that the brief is honored; estimated scene times are plausible; core progress has alternatives; every significant scene has a purpose, readable entry and consequences; secrets cannot leak through public sections/assets/labels; names/IDs/map links agree; every map location needed during play has usable context; encounters are consistent with the system and level without overclaiming balance; no contradictory facts, filler, copyrighted copied content, invented stat sources, impossible geometry or irrelevant detail. Verify the actual rendered Reader and map, not just raw Markdown. Record exceptions and review evidence; structural validation does not certify narrative quality.