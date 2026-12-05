import {zip} from "../iteration-a/zip-fixtures.mjs";
import {packageFile} from "../iteration-a/adventure-fixtures.mjs";
import {fullMap,performanceMap} from "./map-fixtures.mjs";
export {packageFile};
export const key={id:"qa-observatory",revision:"r1"};
export function mappedEntries({map=fullMap(),chapter="# Entry {#entry public}\n\n[Explore the observatory](map:observatory/lower/hall).",revision="r1"}={}){
 const manifest={format:"session-companion-adventure",schemaVersion:2,...key,revision,title:"QA Observatory",summary:"Independent synthetic geometry and topology qualification.",chapters:[{id:"entry",title:"Entry",path:"chapters/entry.md"}],entities:[{id:"entry-location",type:"location",path:"entities/entry-location.json"}],assets:[],maps:[{id:map.id,title:map.title,path:"maps/observatory.json"}]};
 return [{name:"manifest.json",data:JSON.stringify(manifest),method:8},{name:"chapters/entry.md",data:chapter,method:8},{name:"entities/entry-location.json",data:JSON.stringify({id:"entry-location",type:"location",title:"Entry",description:"A public entry.",visibility:"public",relationships:[]}),method:8},{name:"maps/observatory.json",data:JSON.stringify(map),method:8}];
}
export function mappedPackage(options){return zip(mappedEntries(options)).bytes;}
export function mappedPerformancePackage(){
 const map=performanceMap();
 return mappedPackage({map,revision:"perf",chapter:"# Hall {#hall}\n\n[Large hall](map:qa-perf/floor/hall)."});
}
