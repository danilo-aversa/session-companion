import {type CharacterRecord,type CharacterSession,type PlayerSheetDTO,type SessionResource,ABILITIES,SKILLS,type Ability,type Skill} from "./contracts.ts";
import {activityStatValues} from "./activity-stats.ts";
import {projectGameplay} from "./gameplay-profile.ts";
import {publicSummary} from "./public-summary.ts";
import {activityResourceId} from "./foundry-details.ts";
import {characterViewSource} from "./importer.ts";
import {publicPlayState} from "./public-play.ts";
import {privateDetailIds,publicSheetDetails,publicDetailEntries} from "./public-details.ts";
import {deriveCharacter} from "./rules.ts";
import {validateCharacterSession} from "./session.ts";
/** Contradictory native visibility must not leak a private activity's name or ID. */
function visibleResource(r:SessionResource,c:ReturnType<typeof characterViewSource>,hidden:ReadonlySet<string>):boolean{
 if(r.visibility!=="player")return false;
 if(r.id.startsWith("uses-"))return !hidden.has(r.id.slice(5));
 if(!r.id.startsWith("activity-"))return true;
 const key=/^activity-(\d+)-/.exec(r.id);if(!key)return false;const n=Number(key[1]),prefix=key[0].length;
 if(!Number.isSafeInteger(n)||n<1||n>128||r.id[prefix+n]!=="-")return false;
 const itemId=r.id.slice(prefix,prefix+n),activityId=r.id.slice(prefix+n+1);
 if(activityResourceId(itemId,activityId)!==r.id||hidden.has(itemId))return false;
 const e=c.details?.entries.find(e=>e.id===itemId);
 return e?.visibility==="player"&&e.activities.some(a=>a.id===activityId&&a.visibility==="player");
}
/** Public allowlist; no source, notes, provenance, diagnostics, private identifiers or reasons. */
export function playerSheet(record:CharacterRecord,state:CharacterSession):PlayerSheetDTO{
 const s=validateCharacterSession(record,state,state.scope),c=characterViewSource(record),d=deriveCharacter(c,s),hidden=privateDetailIds(record);
 return baseSheet(c,s,d,hidden);
}
function baseSheet(c:ReturnType<typeof characterViewSource>,s:CharacterSession,d:ReturnType<typeof deriveCharacter>,hidden:ReadonlySet<string>):PlayerSheetDTO{
 return {schemaVersion:1,name:c.name,level:d.level.value,hp:{...s.hp},ac:d.ac.value,initiative:d.initiative.value,speed:d.speed.value,
 abilities:Object.fromEntries(ABILITIES.map(k=>[k,c.abilities[k]])) as Record<Ability,number|null>,
 saves:Object.fromEntries(ABILITIES.map(k=>[k,d.saves[k].value])) as Record<Ability,number|null>,
 skills:Object.fromEntries((Object.keys(SKILLS) as Skill[]).map(k=>[k,d.skills[k].value])) as Record<Skill,number|null>,
 resources:s.resources.filter(r=>visibleResource(r,c,hidden)).map(r=>({name:r.name,kind:r.kind,current:r.current,max:r.max,...(r.level===undefined?{}:{level:r.level})})),
 conditions:s.conditions.filter(c=>c.visibility==="player").map(c=>c.name),inventory:c.items.filter(i=>i.visibility==="player"&&!hidden.has(i.id)).map(i=>({name:i.name,quantity:s.inventory[i.id]!})),
 attacks:c.attacks.filter(a=>a.visibility==="player"&&!hidden.has(a.id)&&(a.itemId===null||c.items.some(i=>i.id===a.itemId&&i.visibility==="player"&&!hidden.has(i.id)))).map(a=>({name:a.name,bonus:d.attacks.find(x=>x.id===a.id)?.bonus.value??null})),
 spells:c.spells.filter(s=>s.visibility==="player"&&!hidden.has(s.id)).map(s=>({name:s.name,level:s.level}))};
}

/** Transport must opt into v2 only after its strict validator and authority support it. */
export type PlayerProjectionPolicy="legacy"|"gameplay-first"|"gameplay-first-v2"|"mobile-v5";
export function playerSheetV2(record:CharacterRecord,state:CharacterSession,policy:PlayerProjectionPolicy="legacy"):PlayerSheetDTO{
 const s=validateCharacterSession(record,state,state.scope),c=characterViewSource(record),d=deriveCharacter(c,s),hidden=privateDetailIds(record),base=baseSheet(c,s,d,hidden);
 const items=c.items.filter(i=>i.visibility==="player"&&!hidden.has(i.id)),spells=c.spells.filter(i=>i.visibility==="player"&&!hidden.has(i.id)),attacks=c.attacks.filter(a=>a.visibility==="player"&&!hidden.has(a.id)&&(a.itemId===null||items.some(i=>i.id===a.itemId)));
 const resources=s.resources.filter(r=>visibleResource(r,c,hidden));
 const play=s.play?publicPlayState(record,s.play):undefined;
 const head:PlayerSheetDTO={...base,schemaVersion:2,summary:publicSummary(c,s,d,hidden,policy==="mobile-v5"),...(play?{play}:{}),
  inventory:base.inventory.map((r,i)=>({...r,id:items[i]!.id})),
  spells:base.spells.map((r,i)=>({...r,id:spells[i]!.id})),
  attacks:base.attacks.map((r,i)=>({...r,id:attacks[i]!.id})),
  resources:base.resources.map((r,i)=>{const source=resources[i]!,candidate=source.id.startsWith("uses-")?source.id.slice(5):undefined;
   const activity=c.details?.entries.flatMap(e=>e.activities.map(a=>({entry:e,activity:a}))).find(x=>x.entry.visibility==="player"&&x.activity.visibility==="player"&&activityResourceId(x.entry.id,x.activity.id)===source.id);
   return {...r,sourceId:source.id,reset:source.reset,...(activity?{itemId:activity.entry.id,activityId:activity.activity.id}:{}),...(candidate&&(items.some(e=>e.id===candidate)||spells.some(e=>e.id===candidate)||(!hidden.has(candidate)&&c.details?.entries.some(e=>e.id===candidate&&e.visibility==="player")))?{itemId:candidate}:{})};
  })
 };
 const size=new TextEncoder().encode(JSON.stringify(head)).length;
 const initialBudget=64*1024-size-128;
 // New live projections reserve space for the actual visible gameplay policy
 // before reference descriptions. Legacy projections remain reproducible for
 // exact persisted canonical bindings. Private entries cannot inflate this estimate.
 const reserve=c.gameplay?(policy!=="legacy"
  ?new TextEncoder().encode(JSON.stringify(projectGameplay(c.gameplay,{...head,details:{version:1,sections:[],entries:publicDetailEntries(record),omittedEntries:0,omittedSections:0,omittedDescriptions:0}}))).length+64
  :Math.min(12000,new TextEncoder().encode(JSON.stringify(c.gameplay)).length+64)):0;
 const budget=initialBudget-Math.min(Math.max(0,initialBudget-512),reserve);
 const details=publicSheetDetails(record,budget,policy==="gameplay-first-v2"||policy==="mobile-v5"?"play-first":"legacy")??(record.origin==="native"&&c.details===undefined&&budget>256?{version:1 as const,sections:[],entries:[],omittedEntries:0,omittedSections:0,omittedDescriptions:0}:undefined);
 if(!details)return base;
 const visible=new Set([...head.inventory,...head.spells,...head.attacks,...details.entries].map(e=>e.id));
 if(play)head.play={...play,favorites:play.favorites.filter(id=>visible.has(id))};
 head.resources=head.resources.map(r=>{if(r.itemId===undefined)return r;const entry=details.entries.find(e=>e.id===r.itemId);if(visible.has(r.itemId)&&(r.activityId===undefined||entry?.activities.some(a=>a.id===r.activityId)))return r;const {itemId:_id,activityId:_activity,...rest}=r;return rest;});
 const result={...head,details};
 if(c.gameplay&&result.summary){
  const gameplay=projectGameplay(c.gameplay,result),available=64*1024-new TextEncoder().encode(JSON.stringify(result)).length-64;
  // Keep the projection bounded even for very large imports; never disclose an omitted target.
  const projected={...gameplay,activities:[] as typeof gameplay.activities};
  const fits=()=>new TextEncoder().encode(JSON.stringify(projected)).length<=available;
  if(policy!=="legacy"){
   // Never silently remove recovery/depletion or costs for an activity that
   // remains in the editable snapshot. Reference pages still carry omitted text.
   if(new TextEncoder().encode(JSON.stringify(gameplay)).length>available)return base;
   result.summary={...result.summary,gameplay};
  }else if(fits()){for(const a of gameplay.activities){projected.activities.push(a);if(!fits()){projected.activities.pop();break;}}result.summary={...result.summary,gameplay:projected};}
  const stats=activityStatValues(c,s,d).filter(a=>details.entries.some(e=>e.id===a.entryId&&e.activities.some(x=>x.id===a.activityId)));
  const included:typeof stats=[];
  for(const a of stats){included.push(a);if(new TextEncoder().encode(JSON.stringify({...result,summary:{...result.summary,activityStats:included}})).length>64*1024-128){included.pop();break;}}
  if(included.length)result.summary={...result.summary,activityStats:included};
 }
 return result;
}
