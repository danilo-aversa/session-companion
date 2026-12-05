// G.1 independent synthetic adventure: original QA bell station plus a service loft.
// No maintainer content, no unsupported decorative or executable geometry.
import {source,archive,hash,forbidden as baseForbidden} from "./playable-fixture.mjs";
export {archive,hash};
export const key={id:"qa-g1-bell-tower",revision:"r1"};
export const title="La campana e la torre di servizio";
export const loftSecret="QA_G1_LOFT_PRIVATE_771";
export const privateMarkers=[...baseForbidden,loftSecret,"loft-secret","loft-hidden-room"];
const json=x=>Buffer.from(JSON.stringify(x,null,2)+"\n");
const rect=(x,y,width,height)=>({kind:"rectangle",bounds:{x,y,width,height}});
const point=(x,y)=>({x,y});
const element=(id,kind,label,regionId,geometry,z,height,material="stone")=>({id,kind,label,regionId,geometry,z,height,material});
export function towerSource(){
 const files=source(),manifest=JSON.parse(files.get("manifest.json")),map=JSON.parse(files.get("maps/tideworks.json")),interactions=JSON.parse(files.get("interactions/session.json"));
 Object.assign(manifest,key,{title,summary:"Original QA scenario: repair the pump, ascend to the service loft and signal the village."});
 const loc={id:"loft-location",type:"location",title:"Torre di servizio",description:"La scala sale a un piano irregolare con un vuoto tecnico e un banco di segnalazione.",visibility:"private",relationships:[{type:"location",id:"pump-location"}]};
 manifest.entities.push({id:loc.id,type:loc.type,path:"entities/loft-location.json"});files.set("entities/loft-location.json",json(loc));
 const stair=rect(4200,1000,1800,1500),loft={kind:"polygon",outer:[point(0,0),point(7500,0),point(8500,2500),point(8500,6500),point(0,6500)],holes:[[point(1000,3500),point(1000,5000),point(2500,5000),point(2500,3500)]]};
 map.floors[0].elements.push(element("loft-stairs","stairs","Scala di servizio","pump",stair,0,3500));
 map.floors.push({id:"loft",label:"Piano superiore",elevation:3500,height:3000,bounds:{x:-1000,y:-1000,width:16000,height:10000},regions:[{id:"signal-room",label:"Sala segnali",geometry:loft,isolated:false,locationId:loc.id},{id:"loft-secret",label:loftSecret,geometry:rect(11000,5000,2000,2000),isolated:true}],elements:[
 element("loft-room","room","Sala segnali","signal-room",loft,3500,3000),
 element("loft-aperture","vertical-opening","Vano scala","signal-room",stair,3500,3000),
 element("loft-wall","wall","Parapetto a gomito","signal-room",{kind:"path",start:point(3000,3500),segments:[{kind:"line",to:point(3000,5500)},{kind:"line",to:point(5000,5500)}],closed:false},3500,1000),
 element("signal-bench","table","Banco segnali","signal-room",rect(5600,3500,1800,800),3500,900,"wood"),
 element("loft-hidden-room","room",loftSecret,"loft-secret",rect(11000,5000,2000,2000),3500,3000)
 ]});
 map.connections.push({id:"loft-link",kind:"stairs",from:{floorId:"ground",regionId:"pump",point:point(4500,1600)},to:{floorId:"loft",regionId:"signal-room",point:point(5500,1600)},elementId:"loft-stairs"});
 const chapter=files.get("chapters/repair.md").toString("utf8").replace("# L'acqua ritorna",`# Torre di servizio {#loft}

Salite per la [scala di servizio](map:tideworks/ground/pump) e raggiungete la [sala segnali](map:tideworks/loft/signal-room). Il vuoto tecnico nella pianta non è pavimento percorribile. La squadra può segnalare l'esito dopo aver ripristinato il flusso.

:::secret
${loftSecret}: il vano isolato non è accessibile né visibile al gruppo.
:::

# L'acqua ritorna`);
 interactions.variables.push({id:"signal-sent",label:"Village signal sent",kind:"boolean",initial:false});
 interactions.actions.push({id:"signal",label:"Signal the village",context:{kind:"section",position:{chapterId:"repair",sectionId:"loft"}},condition:{op:"all",conditions:[{op:"eq",variableId:"flow",value:"restored"},{op:"eq",variableId:"signal-sent",value:false}]},effects:[{op:"set",variableId:"signal-sent",value:true},{op:"request-disclosure",handoutId:"evacuation"}]});
 files.set("chapters/repair.md",Buffer.from(chapter));files.set("manifest.json",json(manifest));files.set("maps/tideworks.json",json(map));files.set("interactions/session.json",json(interactions));return files;
}
export const towerBytes=()=>archive(towerSource());
