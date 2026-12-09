# External AI authoring workflow — initial E-01 guide

You are authoring a native Session Companion adventure, not writing an executable application. Use the same supported contracts as a human author. Obtain the exact kit version and compatible engine source before generating content. Read this workflow, Narrative Standard, Spatial Standard, executable A/B contracts, current generated registry, schemas and examples. If a capability is absent from the installed registry/schema, report it and choose a faithful supported alternative; do not invent fields or custom HTML/JS/CSS. Character JSON is a separate C contract. Interactions not supported by the installed engine are manual prose; do not claim automatic execution.

## Inputs and outputs
Brief (outside package): requested language/system/edition, duration and audience, level/player count if applicable, setting/tone, premise, desired maps and constraints, content boundaries, references the user authorizes. Output separate planning notes and a source directory containing manifest.json and only its declared chapters/entities/maps/assets. Use v2 for mapped adventures, v1 for no maps if appropriate. Stable IDs are ASCII 1–128 characters [A-Za-z0-9_-], paths canonical and case-insensitively unique. Keep private inputs local; never commit them to public repository or upload without explicit approval. Do not include authoring plans, tool logs, credentials or unsupported files in package. Native raster assets only approved formats, no remote images or active SVG.
 
## Execution order
- Resolve consequential assumptions and time budget; outline scenes, choices, alternatives, clues, encounter objectives and ending conditions.
- Create spatial program/topology and stable location/entity IDs. Build canonical geometry, architecture, infrastructure if relevant, purposeful furnishings and linked narrative using exact registry. Keep private facts private and use explicit visibility. Do not conflate content revision and session state.
- Produce complete declared source, validate with actual shared CLI under repository pinned Node and exact dependencies. Existing commands (already available in A/B):
```sh
node scripts/adventure.mjs pack ./my-source ./my-adventure-r1.scadventure
node scripts/adventure.mjs validate ./my-adventure-r1.scadventure
```
Use new output filenames; pack refuses overwrite and validates first. The validator returns actual JSON diagnostic code/path/optional line/message and nonzero exit on failure. Correct source and repeat. If tooling unavailable, provide source with exact instructions and mark validation NOT_RUN; ask author to return diagnostic, never claim a test or import not performed.
- Inspect actual production Reader/map preview in Studio or imported package, not a separate invented drawing. Review narrative, geometry/physical plausibility, density and table usefulness independently of structural validity. Report known limitations, intentional abstractions and unresolved review items. Provide actual validation command/result, exact package digest when observed, source and target revision. Human explicitly approves import/export; no automatic live session update.

## Scoped revision workflow
Provide previous exact source and base revision/digest, explicit change request and allowed scope. Preserve stable IDs and untouched files. Plan impacted references/connections before editing. Generate new revision, not overwrite base. E patch schema and CLI will define exact envelope and bounded dry run; use published version only after implementation, not invented placeholder commands. Compare affected files/IDs/visibility/geometry, validate whole candidate, review diff and actual previews, explicit approval. If base/draft changed, resolve conflict against latest source, do not force apply. Keep unchanged bytes and existing active session as-is.

## Reusable author instruction (template)
"Read the Session Companion authoring kit at the provided version, including executable schemas, actual primitive/component registry and narrative/spatial standards. Create the requested adventure as native declared source, not HTML or JS. Plan a playable session and purposeful maps before writing. Use only supported geometry and semantic Markdown; keep secret/private content separate, link real stable IDs. Validate and pack with the actual shared CLI if available, correct all hard diagnostics, inspect the real preview, review editorial quality and return evidence. If you cannot run a tool, explicitly label NOT_RUN. When revising, preserve unrelated bytes/IDs and use the exact base digest and new revision; don't update any live session. Return source, package if produced, and concise review/limitations."

This guide does not guarantee that ChatGPT has automatic access to local files, a runtime or an MCP server. Versioned kit export and actual validator provide a file-based workflow first.

## Optional map construction recipes — Studio E
Read [Map Construction Engine](map-construction.md) and its exact recipe schema/examples. When available, author declared geometry using relative frames, profiles, repeat keys and explicit walls/opening hosts; use `node scripts/map-construction.mjs compile recipe.json new-map.json` to produce the canonical declared map. Keep recipe source outside the playable package. Do not claim support for later A/B/C/F components, automatic opening placement, arbitrary CSG or live structural migration. Preserve explicit IDs and source revisions.
