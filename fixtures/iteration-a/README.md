# The Last Lantern — original synthetic mini-adventure
A short system-neutral investigation with a gate, NPC, clue, objective, encounter, handout and lore; three possible endings, pacing cues, original raster illustration and typed references. No personal or campaign material. 
- Native artifact: lantern-vault.scadventure (deterministic STORE ZIP generated from lantern-vault/). Verify with node scripts/adventure.mjs validate fixtures/iteration-a/lantern-vault.scadventure.
- Rebuild into a new path with node scripts/adventure.mjs pack fixtures/iteration-a/lantern-vault /tmp/lantern-vault.scadventure; compare exact bytes.
- Negative cases must be generated from synthetic sources: traversal, duplicate case paths, unknown revision/version, undeclared file, invalid CRC, broken reference, malformed UTF-8, remote image, script-like HTML, public secret, oversized raster. Do not execute package content.
