import type {MapDocument,Geometry,MapElement} from "../map/contracts.ts";
import {jsonBytes,utf8} from "./source.ts";
/** Original synthetic short adventure. Public authoring sample, not private campaign material. */
export function originalExample():Map<string,Uint8Array>{
 const files=new Map<string,Uint8Array>(),rect:Geometry={kind:"rectangle",bounds:{x:0,y:0,width:6000,height:6000}},curved:Geometry={kind:"path",start:{x:6000,y:0},segments:[{kind:"line",to:{x:9000,y:0}},{kind:"arc",center:{x:9000,y:3000},to:{x:9000,y:6000},clockwise:true},{kind:"line",to:{x:6000,y:6000}},{kind:"line",to:{x:6000,y:0}}],closed:true};
 const line=(y:number,Y:number):Geometry=>({kind:"path",start:{x:6000,y},segments:[{kind:"line",to:{x:6000,y:Y}}],closed:false});
 const e=(id:string,kind:MapElement["kind"],regionId:string,geometry:Geometry,height:number,material:MapElement["material"]="stone"):MapElement=>({id,kind,regionId,label:id.replaceAll("-"," "),geometry,z:0,height,material});
 const map:MapDocument={schemaVersion:1,id:"sluice",title:"The Last Sluice",gridMm:1000,floors:[{id:"ground",label:"Sluice station",elevation:0,height:4000,bounds:{x:-1000,y:-1000,width:14000,height:8000},regions:[{id:"intake",label:"Intake office",geometry:rect,isolated:false,locationId:"intake"},{id:"control",label:"Control chamber",geometry:curved,isolated:false,locationId:"control"}],elements:[e("intake-room","room","intake",rect,4000),e("control-room","room","control",curved,4000),e("partition","wall","intake",line(0,6000),4000),{...e("service-door","door","intake",line(2400,3600),2400,"metal"),host:{wallId:"partition",start:2400,end:3600}},e("ledger-table","table","intake",{kind:"rectangle",bounds:{x:800,y:800,width:1800,height:900}},900,"wood"),e("spare-crate","crate","intake",{kind:"rectangle",bounds:{x:4000,y:500,width:1000,height:900}},1100,"wood"),e("control-column","column","control",{kind:"circle",center:{x:10500,y:3000},radius:450},4000),e("maintenance-table","table","control",{kind:"circle",center:{x:8500,y:1600},radius:650},1000,"metal")]}],connections:[{id:"service-link",kind:"door",from:{floorId:"ground",regionId:"intake",point:{x:6000,y:3000}},to:{floorId:"ground",regionId:"control",point:{x:6000,y:3000}},elementId:"service-door"}]};
 const entities=[{id:"intake",type:"location",title:"Intake office",description:"Operators record flow and store spare seals here. The ledger table is a clue station; the spare crate is useful cover and supplies.",visibility:"private",relationships:[{type:"clue",id:"ledger"}]},{id:"control",type:"location",title:"Control chamber",description:"A curved chamber built around a supporting pier. The maintenance table provides a work surface; the control mechanism is abstracted in prose.",visibility:"private",relationships:[{type:"npc",id:"keeper"}]},{id:"keeper",type:"npc",title:"Keeper Sera",description:"Sera wants to prevent flooding without destroying the upstream wetlands. She admits the seal jam when shown the ledger and will operate the bypass if protected.",visibility:"private",relationships:[{type:"clue",id:"ledger"}]},{id:"ledger",type:"clue",title:"Flow ledger",description:"The last three readings disagree with the open gate indicator. The spare seal can temporarily divert the flow. Sera or visible watermarks provide the same clue if missed.",visibility:"private",relationships:[]}];
 files.set("manifest.json",jsonBytes({format:"session-companion-adventure",schemaVersion:2,id:"last-sluice",revision:"r1",title:"The Last Sluice",summary:"A jammed floodgate threatens a low-lying settlement. Investigate, choose a costly remedy and evacuate before the river rises.",chapters:[{id:"session",title:"The rising river",path:"chapters/session.md"}],entities:entities.map(x=>({id:x.id,type:x.type,path:"entities/"+x.id+".json"})),assets:[],maps:[{id:map.id,title:map.title,path:"maps/sluice.json"}]}));
 files.set("maps/sluice.json",jsonBytes(map));for(const x of entities)files.set("entities/"+x.id+".json",jsonBytes(x));
 files.set("chapters/session.md",utf8(`# Overview {#overview}

A floodgate is jammed open. The settlement below will flood unless the party helps the operator divert or stop the flow. The real problem is a failed seal, not sabotage. Sera concealed the previous failure because the replacement parts were delayed. The party can repair the seal, open the bypass at the cost of the upstream reed beds, or evacuate and abandon the station. No single roll gates progress.

Preparation: use physical dice if desired. Set a visible fictional clock with three rising-water stages; advance after a costly delay, never merely for reading. Expected session: 10 minutes briefing, 20 investigation, 35 control chamber, 15 resolution, 10 flexible reserve. System-neutral; choose checks and hazards appropriate to the group's system.

# Intake office {#intake}

:::read-aloud
Water beats against the masonry in irregular pulses. A soaked ledger lies open on a wooden table, and a crate of spare seals leans against the northern wall. Beyond the metal door, a bell rings twice, then falls silent.
:::

See [the intake office](map:sluice/ground/intake). The [flow ledger](entity:clue/ledger) shows the mismatch. Search the crate for a replacement seal or inspect watermarks to identify the problem. Either route works; a failed check costs a clock stage or a damaged tool, not the clue.

:::dm-note
At the first stage the service door becomes difficult to move. At the second stage, rushing water cuts off safe work at the gate. The approach remains available for evacuation. If the group spends time debating, show rising water before advancing.
:::

# Control chamber {#control}

:::read-aloud
The curved stone wall catches the roar of the river. A brass indicator shudders above a workbench, while the central pier divides the cramped chamber. A keeper stands with both hands on the release lever, unable to move it alone.
:::

See [the control chamber](map:sluice/ground/control) and [Keeper Sera](entity:npc/keeper). She explains the bypass. The players can brace the release while she replaces the seal, divert water immediately, or escort her outside. Repair requires two coordinated tasks; let clever preparations replace a check. On failure, the seal buys enough time to evacuate, but another clock stage passes.

:::check
Use a suitable system-specific check only if risk remains. Success stabilizes the gate; failure changes the cost and leaves the bypass or evacuation available. The pier offers shelter from spray, not immunity to flooding.
:::

# Resolution {#resolution}

If repaired, the water recedes and Sera documents the failure. If diverted, the settlement survives but the wetlands require restoration. If evacuated, the party saves lives and the station is lost. Ask which cost the characters accept; the outcome follows their actions rather than an imposed ending.
`));
 return files;
}
