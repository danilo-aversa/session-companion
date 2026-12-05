// Original AI-authored QA adventure using the published E baseline and A/B contracts.
// No private campaign material, no copied template geometry, no executable content in package.
import {createHash} from "node:crypto";
import {zip} from "../iteration-a/zip-fixtures.mjs";
import {localPng} from "../iteration-a/adventure-fixtures.mjs";
export const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
export const brief={language:"Italian",system:"system-neutral",players:3,minutes:75,tone:"industrial mystery",objective:"restore the water supply before the next tide",boundaries:"no mandatory combat",scenes:[["Arrival",10],["Pump house",20],["Filter chamber",25],["Resolution",10],["Reserve",10]],topology:"Pump house -- shared door -- filter chamber; sealed circular reservoir is inaccessible and intentionally isolated"};
export const identity={id:"qa-saltwater-bell",revision:"r1"};
export const privateMarker="QA_E_PRIVATE_RESERVOIR_571";
const rect=(x,y,width,height)=>({kind:"rectangle",bounds:{x,y,width,height}});
const path=(x,y,x2,y2)=>({kind:"path",start:{x,y},segments:[{kind:"line",to:{x:x2,y:y2}}],closed:false});
const region=(id,label,geometry,locationId,isolated=false)=>({id,label,geometry,locationId,isolated});
const el=(id,kind,label,regionId,geometry,height=3000,material="stone",extra={})=>({id,kind,label,regionId,geometry,z:0,height,material,...extra});
export function originalMap(){
 const pump=rect(0,0,8000,6000);
 const filter={kind:"polygon",outer:[{x:8000,y:0},{x:14000,y:0},{x:16000,y:2000},{x:16000,y:6000},{x:8000,y:6000}],holes:[]};
 const tank={kind:"circle",center:{x:4000,y:12000},radius:2500};
 return {schemaVersion:1,id:"tideworks",title:"Stazione della campana",gridMm:1000,floors:[{id:"ground",label:"Piano di servizio",elevation:0,height:3500,bounds:{x:-1000,y:-1000,width:18000,height:16000},regions:[
  region("pump","Sala pompe",pump,"pump-location"),region("filter","Camera filtri",filter,"filter-location"),region("sealed",privateMarker,tank,"tank-location",true)
 ],elements:[
  el("pump-room","room","Sala pompe","pump",pump),el("filter-room","room","Camera filtri","filter",filter),el("tank-room","room",privateMarker,"sealed",tank),
  el("partition","wall","Parete di servizio","pump",path(8000,0,8000,6000)),
  el("service-door","door","Porta di servizio","pump",path(8000,2500,8000,4000),2200,"metal",{host:{wallId:"partition",start:2500,end:4000}}),
  el("bench","table","Banco strumenti","pump",rect(1200,1000,1800,800),900,"wood"),
  el("parts","crate","Ricambi","pump",rect(1200,4400,900,900),800,"wood"),
  el("filter-table","table","Tavolo campioni","filter",{kind:"circle",center:{x:12500,y:2600},radius:750},900,"metal"),
  el("pier","column","Pilastro","filter",rect(14000,4500,500,500),3500)
 ]}],connections:[{id:"service-link",kind:"door",from:{floorId:"ground",regionId:"pump",point:{x:8000,y:3250}},to:{floorId:"ground",regionId:"filter",point:{x:8000,y:3250}},elementId:"service-door"}]};
}
const chapter1=`# La campana muta {#arrival public}

:::read-aloud public
Il sale incrosta i parapetti. La campana della marea resta immobile, mentre dal collettore arriva un colpo sordo. I recipienti del villaggio sono vuoti.
:::

L'acqua manca: ripristinare il flusso prima della prossima marea. Entrate nella [sala pompe](map:tideworks/ground/pump). L'addetta [Mira](entity:npc/mira) può accompagnare il gruppo.

# Sala pompe {#pump}

:::read-aloud
Un banco porta chiavi e guarnizioni; una cassa custodisce i ricambi. La porta metallica conduce alla camera dei filtri.
:::

La pompa spinge acqua verso i filtri. Mira teme un guasto al galleggiante. Il gruppo può controllare il banco o confrontare le indicazioni della [scheda di servizio](entity:clue/service-card).

:::check
Un esame dei ricambi individua una guarnizione intatta. Se il controllo fallisce, Mira ne trova una nel registro, ma servono cinque minuti.
:::

:::dm-note
La macchina e le condotte sono descritte in prosa: non sono oggetti interattivi automatici del motore. La sala pompe comunica con la camera filtri tramite la sola porta interna disegnata.
:::

Proseguite nella [camera filtri](map:tideworks/ground/filter).
`;
const chapter2=`# Camera filtri {#filter}

:::read-aloud
Una vasca di raccolta vibra dietro la parete. Sul tavolo rotondo tre campioni mostrano sale, sabbia e acqua limpida.
:::

Il filtro è ostruito. Si può pulire la griglia, oppure usare la guarnizione e aprire il bypass manuale. Un esito incerto costa tempo ma non impedisce il progresso.

:::secret
${privateMarker}: il serbatoio circolare è sigillato e non accessibile durante la sessione. Il suo volume è rappresentato a pianta separata; non contiene un passaggio segreto percorribile.
:::

# L'acqua ritorna {#resolution public}

:::read-aloud public
Un filo d'acqua scorre nel canale. Mira batte due volte sulla campana; dal villaggio arriva una risposta.
:::

Se il gruppo è in ritardo, l'acqua torna dopo la marea: gli abitanti dovranno razionarla fino al mattino. Se il bypass è rimasto aperto, Mira chiede di richiuderlo prima di lasciare la stazione.
`;
const entities=[
 {id:"pump-location",type:"location",title:"Sala pompe",description:"Banco, ricambi e porta metallica. Entrata esterna implicita nella scala schematica.",visibility:"public",relationships:[{type:"location",id:"filter-location"}]},
 {id:"filter-location",type:"location",title:"Camera filtri",description:"Tavolo dei campioni, pilastro e impianto descritto in prosa. Accesso dalla sala pompe.",visibility:"private",relationships:[{type:"clue",id:"service-card"}]},
 {id:"tank-location",type:"location",title:privateMarker,description:"Volume sigillato, non raggiungibile. Nessun collegamento navigabile.",visibility:"private",relationships:[]},
 {id:"mira",type:"npc",title:"Mira",description:"Addetta alle pompe. Vuole evitare una marea senza acqua; conosce il registro dei ricambi e indica il bypass se il gruppo esita.",visibility:"public",relationships:[{type:"clue",id:"service-card"}]},
 {id:"service-card",type:"clue",title:"Scheda di servizio",description:"Indica la griglia e la guarnizione del bypass. Si trova sul banco; Mira può spiegarne il contenuto se viene trascurata.",visibility:"private",relationships:[]}
];
export function sourceEntries(revision="r1",assetPadding=0){
 const manifest={format:"session-companion-adventure",schemaVersion:2,...identity,revision,title:"La campana di salamoia",summary:"Breve mistero industriale originale: ristabilire il flusso d'acqua prima della marea.",chapters:[{id:"arrival",title:"La stazione",path:"chapters/arrival.md"},{id:"repair",title:"Riparazione",path:"chapters/repair.md"}],entities:entities.map(e=>({id:e.id,type:e.type,path:"entities/"+e.id+".json"})),assets:[{id:"gauge",path:"assets/gauge.png",mediaType:"image/png",visibility:"private"}],maps:[{id:"tideworks",title:"Stazione della campana",path:"maps/tideworks.json"}]};
 const json=v=>JSON.stringify(v,null,2)+"\n";
 return new Map([["manifest.json",Buffer.from(json(manifest))],["chapters/arrival.md",Buffer.from(chapter1)],["chapters/repair.md",Buffer.from(chapter2)],...entities.map(e=>["entities/"+e.id+".json",Buffer.from(json(e))]),["maps/tideworks.json",Buffer.from(json(originalMap()))],["assets/gauge.png",localPng(2,2,assetPadding)]]);
}
export const archive=files=>zip([...files].map(([name,data])=>({name,data,method:name.startsWith("assets/")?0:8}))).bytes;
export const hashes=files=>Object.fromEntries([...files].map(([name,bytes])=>[name,hash(bytes)]));
// A surgical, user-reviewed edit of one chapter, plus required revision metadata.
export function revisedEntries(){
 const files=sourceEntries("r2");
 files.set("chapters/repair.md",Buffer.from(files.get("chapters/repair.md").toString("utf8").replace("Un esito incerto costa tempo","Un esito incerto costa sette minuti")));
 return files;
}
