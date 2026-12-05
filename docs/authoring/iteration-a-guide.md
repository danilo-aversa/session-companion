# Author a native adventure outside Session Companion
A-01 / version 1 — original authoring and revision workflow. No AI account required inside the app. Keep source material private unless deliberately published.
 
## 1. Start from the validated example
Copy the directory fixtures/iteration-a/lantern-vault to a new working directory. Do not copy real campaign/player data into the repository. Use the exact schemas in src/domain/adventure/manifest.schema.json and entity.schema.json. The valid binary sample is fixtures/iteration-a/lantern-vault.scadventure.
 
Directory:
```text
manifest.json
chapters/arrival.md
chapters/vault.md
entities/keeper.json
assets/copper-seal.png
```
Every file except manifest.json must be declared in its descriptor list; every declaration must exist. No directory entries, executable content, unknown extra files, links to disk paths or absolute paths. Use canonical ASCII names and only approved extensions. 
 
## 2. Establish identities before writing
Choose a stable adventure ID (e.g. lantern-vault), revision ID (r1), chapter/section IDs (arrival/shore), entity IDs (keeper, seal), asset IDs (copper-seal). IDs are case-sensitive ASCII [A-Za-z0-9_-], 1–128 characters; paths must be unique ignoring case. Entity IDs are globally unique inside their category; type must agree with the descriptor. Display names can change without changing stable IDs. Never reuse an ID to mean a different narrative object. When revising, preserve existing IDs and references wherever the same object remains; assign a new revision ID for any changed bytes, including ZIP repackaging. Exact same original bytes are idempotent. Different bytes under the same stored identity/revision are rejected.
 
## 3. Write readable sections and typed references
Each chapter starts with a heading carrying an explicit section ID. Section titles are plain text. Ordinary paragraphs, soft line breaks, emphasis, strong text, one-level ordered/unordered lists, pipe tables, fenced code and inline code are supported. Raw HTML, custom components, nested lists and unsupported extensions are not a route to execution. Use explicit semantic fences (one nesting level only). Example:
```md
# At the gate {#gate public}

:::read-aloud public
The lantern turns toward you.
:::

A **copper seal** fits the lock. Inspect [the clue](entity:clue/seal).
Continue to [the shore](section:arrival/shore).
![Copper seal](asset:copper-seal)

:::dm-note
The lock is a distraction. Do not expose this text.
:::
```
Semantic kinds: read-aloud, dm-note, check, encounter, secret, handout. The private default is intentional; only explicit public sections and explicitly public semantic blocks inside them are eligible. dm-note/secret cannot be public. Entities and assets require explicit visibility. Entity descriptions are plain text, relationships typed as {"type":"clue","id":"seal"}. Use local asset references, not remote image URLs. HTTPS links are explicit user-initiated external navigation only, no automatic fetch. Code is literal, not a script.
 
## 4. Validate and pack
Use pinned Node from .nvmrc and the shared CLI:
```sh
node scripts/adventure.mjs pack ./my-source ./my-adventure-r1.scadventure
node scripts/adventure.mjs validate ./my-adventure-r1.scadventure
```
The pack command writes a deterministic ZIP32 STORE archive to a new file, refuses overwrite and symlinks, and validates before writing. External ZIP32 STORE/raw DEFLATE packages are accepted under the same strict limits. The CLI outputs JSON containing success and identity/digest or a diagnostic code, path, optional source line and message. A nonzero exit is a rejection, not a warning to ignore. Fix source, rerun, do not edit the resulting package in place.
 
## 5. Failure examples
| Invalid source | Expected result |
| --- | --- |
| [x](entity:npc/absent) | REFERENCE with chapter path/line |
| ![x](https://example.invalid/x.png) | ASSET_URL |
| [x](javascript:alert) | LINK_URL |
| Raw HTML tag | HTML |
| Heading without {#id} | SECTION_ID |
| :::secret public | PRIVACY |
| ../escape.txt inside ZIP | ZIP_PATH |
| Duplicate JSON property | JSON_DUPLICATE |
| Raster with invalid chunk CRC | ASSET_IMAGE |
 
The independent QA fixture generators under tests/qa/iteration-a construct hostile archives programmatically. They are not example adventures and must not be executed as content.
 
## 6. Import, recover and revise
Open Adventures from the legacy Library; import the native package, consult its ordered chapters/sections and typed entities, use search/bookmarks, and export the original revision file. Native .scbackup replaces only the native library on explicit restore; it includes original package bytes and per-revision bookmarks/resume state. Keep Foundation legacy JSON backups separately. No automatic migration or merging of authored revisions, no silent overwrite, no upload to cloud. Browser storage is not durable by guarantee; retain external copies of both backups.
 
## 7. Instructions for an external authoring AI
Supply this guide, the executable schemas, the exact contract, and original synthetic example (or your own authorized source). Ask the AI to produce a directory of declarative files, not generated HTML/JS/CSS. Require a manifest with exact paths, explicit stable IDs, typed references, revision identity and visibility. For changes, provide the previous source and instruct it to preserve stable IDs and create a new revision ID. Ask it to run the same CLI validator and correct every diagnostic; independently inspect the produced package before importing it. Keep confidential prose in private sections/semantic blocks/entities; marking text public is an explicit author decision and cannot be inferred by the software. The future public DTO is a constrained eligibility model, not an actual player transmission service. No passwords, credentials, or personal player records belong in the package.
