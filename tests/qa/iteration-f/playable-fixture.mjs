// Independent original QA E map, extended as an F playable adventure.
// No private user material, production fixture or generated production expected outputs.
import {sourceEntries as legacySource,archive,hash,hashes,originalMap,privateMarker} from "../iteration-e/original-adventure.mjs";
import {localPng} from "../iteration-a/adventure-fixtures.mjs";
export {archive,hash,hashes};
export const key={id:"qa-f-tide-gate",revision:"r1"};
export const title="La campana e la chiusa";
export const secret="QA_F_PRIVATE_JOURNAL_631";
export const hiddenHandout="QA_F_PRIVATE_HANDOUT_632";
export const publicHandout="La chiusa è aperta. Evacuare il pontile.";
export const location={chapterId:"arrival",sectionId:"pump"};
export const brief={system:"D&D 2024 or system-neutral manual adjudication",players:3,minutes:75,tone:"industrial emergency",scenes:[["Arrival",10],["Pump switch and locked gate",20],["Filter chamber and rescue",25],["Handout, resolution and journal",10],["Reserve",10]],path:"arrival → pump → gate → filter → resolution; if stuck, Mira assists (manual override); loss of time changes outcome, never mandatory combat."};
const eq=(variableId,value)=>({op:"eq",variableId,value});
const set=(variableId,value)=>({op:"set",variableId,value});
const inc=(variableId,delta)=>({op:"increment",variableId,delta});
export function interactionDocument(){return {schemaVersion:1,variables:[
 {id:"gate-open",label:"Service gate open",kind:"boolean",initial:false},
 {id:"pressure",label:"Pump pressure",kind:"integer",min:0,max:3,initial:0},
 {id:"flow",label:"Water flow",kind:"enum",values:["blocked","bypass","restored"],initial:"blocked"}
],actions:[
 {id:"prime",label:"Prime pump",context:{kind:"section",position:{...location}},condition:{op:"lt",variableId:"pressure",value:3},effects:[inc("pressure",1)]},
 {id:"unlock",label:"Unlock service gate",context:{kind:"element",mapId:"tideworks",floorId:"ground",elementId:"service-door"},condition:{op:"all",conditions:[{op:"gte",variableId:"pressure",value:2},eq("gate-open",false),{op:"not",condition:eq("flow","restored")}]},effects:[set("gate-open",true)]},
 {id:"drain",label:"Drain pump",context:{kind:"region",ref:{mapId:"tideworks",floorId:"ground",regionId:"pump"}},condition:{op:"gt",variableId:"pressure",value:0},effects:[inc("pressure",-1)]},
 {id:"bypass",label:"Open manual bypass",context:{kind:"section",position:{chapterId:"repair",sectionId:"filter"}},condition:{op:"all",conditions:[eq("gate-open",true),{op:"any",conditions:[{op:"gte",variableId:"pressure",value:2},eq("flow","bypass")]}]},effects:[set("flow","bypass")]},
 {id:"restore",label:"Restore flow",context:{kind:"section",position:{chapterId:"repair",sectionId:"filter"}},condition:{op:"all",conditions:[eq("gate-open",true),eq("flow","bypass")]},effects:[set("flow","restored"),{op:"request-disclosure",handoutId:"evacuation"}]},
 {id:"atomic-overflow",label:"Unsafe overpressure test",context:{kind:"entity",ref:{type:"location",id:"pump-location"}},effects:[set("gate-open",true),inc("pressure",3),inc("pressure",1)]},
 {id:"seal",label:"Close service gate",condition:eq("gate-open",true),effects:[set("gate-open",false)]}
],utilities:[
 {kind:"initiative",id:"rescue",label:"Manual rescue order"},
 {kind:"clock",id:"tide",label:"Rising tide",segments:6},
 {kind:"timer",id:"breath",label:"Air reserve",durationMs:60000},
 {kind:"journal",id:"log",label:"Station log"},
 {kind:"handout",id:"notices",label:"Public notices"},
 {kind:"party",id:"crew",label:"Crew"}
]};}
const json=v=>Buffer.from(JSON.stringify(v,null,2)+"\n");
export function source(revision="r1"){
 const files=legacySource(revision),manifest=JSON.parse(files.get("manifest.json").toString("utf8"));
 Object.assign(manifest,key,{revision,schemaVersion:3,title,summary:"Original QA playable industrial emergency, manual adjudication and explicit disclosure.",interactions:{path:"interactions/session.json"}});
 for(const entity of [
  {id:"evacuation",type:"handout",title:"Avviso del pontile",description:publicHandout,visibility:"public",relationships:[]},
  {id:"private-orders",type:"handout",title:hiddenHandout,description:"Private station instructions, never publish.",visibility:"private",relationships:[]},
  {id:"rescue",type:"encounter",title:"Soccorso ai filtri",description:"Manually establish order; each player chooses a rescue or repair task. No automatic rolls or damage.",visibility:"private",relationships:[{type:"location",id:"filter-location"}]}
 ]){const path="entities/"+entity.id+".json";manifest.entities.push({id:entity.id,type:entity.type,path});files.set(path,json(entity));}
 manifest.assets.push({id:"notice-image",path:"assets/notice.png",mediaType:"image/png",visibility:"public"});files.set("assets/notice.png",localPng());
 const a=files.get("chapters/arrival.md").toString("utf8").replace("La pompa spinge acqua verso i filtri.","La pompa spinge acqua verso i filtri. La porta è inizialmente bloccata. Nel pannello delle azioni, il DM può azionare la pompa due volte e sbloccare la porta; se il gruppo fallisce, Mira aiuta e il DM può confermare lo sblocco manuale. Aprire la porta non rivela la mappa: il DM decide la rivelazione separatamente.");
 const b=files.get("chapters/repair.md").toString("utf8").replace("Il filtro è ostruito.","Il filtro è ostruito. Aprite il bypass e ripristinate il flusso. Il DM gestisce [il soccorso](entity:encounter/rescue) in ordine di iniziativa manuale, usa il timer per la riserva d'aria e avanza la marea a ogni ritardo. Nessuna scadenza applica automaticamente effetti.").replace("Se il gruppo è in ritardo,","Dopo aver ripristinato il flusso, il DM può pubblicare esplicitamente [l’avviso](entity:handout/evacuation) e registrare l’esito nel diario. Se il gruppo è in ritardo,");
 files.set("chapters/arrival.md",Buffer.from(a));files.set("chapters/repair.md",Buffer.from(b));files.set("manifest.json",json(manifest));files.set("interactions/session.json",json(interactionDocument()));return files;
}
export function packageBytes(revision="r1"){return archive(source(revision));}
export const mapSource=originalMap;
export const forbidden=[secret,hiddenHandout,privateMarker,"private-orders","tank-location","QA_F_PRIVATE"];
export const tool=(state,id)=>state.tools.find(t=>t.id===id);
export const command=(state,action,requestId=crypto.randomUUID())=>({schemaVersion:1,requestId,expectedVersion:state.version,action});
