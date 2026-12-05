import {type CharacterRecord,type CharacterSession,type PlayerSheetDTO,ABILITIES,SKILLS,type Ability,type Skill} from "./contracts.ts";
import {deriveCharacter} from "./rules.ts";
import {validateCharacterSession} from "./session.ts";
/** Public allowlist; no source, notes, provenance, diagnostics, private identifiers or reasons. */
export function playerSheet(record:CharacterRecord,state:CharacterSession):PlayerSheetDTO{
 const s=validateCharacterSession(record,state,state.scope),c=record.source,d=deriveCharacter(c,s);
 return {schemaVersion:1,name:c.name,level:d.level.value,hp:{...s.hp},ac:d.ac.value,initiative:d.initiative.value,speed:d.speed.value,
 abilities:Object.fromEntries(ABILITIES.map(k=>[k,c.abilities[k]])) as Record<Ability,number|null>,
 saves:Object.fromEntries(ABILITIES.map(k=>[k,d.saves[k].value])) as Record<Ability,number|null>,
 skills:Object.fromEntries((Object.keys(SKILLS) as Skill[]).map(k=>[k,d.skills[k].value])) as Record<Skill,number|null>,
 resources:s.resources.filter(r=>r.visibility==="player").map(r=>({name:r.name,kind:r.kind,current:r.current,max:r.max,...(r.level===undefined?{}:{level:r.level})})),
 conditions:s.conditions.filter(c=>c.visibility==="player").map(c=>c.name),inventory:c.items.filter(i=>i.visibility==="player").map(i=>({name:i.name,quantity:s.inventory[i.id]!})),
 attacks:c.attacks.filter(a=>a.visibility==="player"&&(a.itemId===null||c.items.some(i=>i.id===a.itemId&&i.visibility==="player"))).map(a=>({name:a.name,bonus:d.attacks.find(x=>x.id===a.id)?.bonus.value??null})),
 spells:c.spells.filter(s=>s.visibility==="player").map(s=>({name:s.name,level:s.level}))};
}
