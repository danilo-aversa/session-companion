import type {MapDocument} from "../map/contracts.ts";
import {jsonBytes,makeDraft,utf8} from "./source.ts";
export function templateFiles(template:"blank"|"mapped"|"interactive",id:string,title:string):Map<string,Uint8Array>{
 const interactive=template==="interactive",mapped=template==="mapped"||interactive;const files=new Map<string,Uint8Array>();
 const manifest={format:"session-companion-adventure",schemaVersion:interactive?3:mapped?2:1,id,revision:"r1",title,summary:"",chapters:[{id:"start",title:"Start",path:"chapters/start.md"}],entities:[],assets:[],...(mapped?{maps:[{id:"site",title:"Site",path:"maps/site.json"}]}:{}),...(interactive?{interactions:{path:"interactions/session.json"}}:{})};
 files.set("manifest.json",jsonBytes(manifest));files.set("chapters/start.md",utf8("# Start {#start}\n\n"+(mapped?"Inspect [the site](map:site/ground/room).":"Write the opening scene here.")+"\n"));
 if(mapped){const geometry={kind:"rectangle" as const,bounds:{x:0,y:0,width:6000,height:4000}};const map:MapDocument={schemaVersion:1,id:"site",title:"Site",gridMm:1000,floors:[{id:"ground",label:"Ground",elevation:0,height:3000,bounds:{x:-1000,y:-1000,width:8000,height:6000},regions:[{id:"room",label:"Room",geometry,isolated:true}],elements:[{id:"room-outline",kind:"room",label:"Room",regionId:"room",geometry,z:0,height:3000,material:"stone"}]}],connections:[]};files.set("maps/site.json",jsonBytes(map));}
 if(interactive)files.set("interactions/session.json",jsonBytes({schemaVersion:1,variables:[{id:"switch",label:"Switch",kind:"boolean",initial:false}],actions:[{id:"flip",label:"Flip switch",context:{kind:"section",position:{chapterId:"start",sectionId:"start"}},effects:[{op:"set",variableId:"switch",value:true}]}],utilities:[{id:"clock",label:"Scene clock",kind:"clock",segments:4},{id:"journal",label:"Journal",kind:"journal"}]}));
 return files;
}
export async function createTemplate(template:"blank"|"mapped"|"interactive",title:string){
 if(template!=="blank"&&template!=="mapped"&&template!=="interactive")throw Error("Unknown template");if(typeof title!=="string"||!title.trim()||Array.from(title).length>256)throw Error("Invalid title");
 const id=crypto.randomUUID();return makeDraft(id,null,"r1",templateFiles(template,id,title));
}
