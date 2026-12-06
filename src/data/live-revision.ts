import {validatePackageArchive} from "../domain/adventure/package.ts";
import type {AdventureIdentity,OwnerSnapshot} from "../domain/live/contracts.ts";
import type {DirectoryRepository} from "./directory-repository.ts";
import {openMapStateStore} from "./map-state.ts";
import {openSessionTools} from "./session-tools.ts";
type Package=Awaited<ReturnType<typeof validatePackageArchive>>;
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export async function exactRevisionPackage(bytes:Uint8Array,identity:AdventureIdentity):Promise<Package>{
 const p=await validatePackageArchive(bytes);
 if(p.digest!==identity.digest||p.bytes.length!==identity.bytes||p.adventure.manifest.id!==identity.id||p.adventure.manifest.revision!==identity.revision)throw Error("Adventure package does not match exact reviewed identity");
 return p;
}
function compareById<T extends {id:string}>(from:readonly T[],to:readonly T[],label:string){
 const other=new Map(to.map(x=>[x.id,x]));
 for(const old of from){const next=other.get(old.id);if(!next)throw Error(label+" removed: "+old.id);if(!same(old,next))throw Error(label+" changed: "+old.id);other.delete(old.id);}
 if(other.size)throw Error(label+" added: "+other.keys().next().value);
 if(!same(from.map(x=>x.id),to.map(x=>x.id)))throw Error(label+" order changed");
}
const sectionContract=(p:Package)=>p.adventure.chapters.map(c=>({id:c.id,title:c.title,sections:c.sections.map(s=>({id:s.id,title:s.title,level:s.level,visibility:s.visibility}))}));
/** Conservative first increment. Preserve every executable and disclosed
 * semantic, not just IDs. Only narrative blocks, manifest title/summary,
 * archive paths/order and package metadata outside this contract may differ. */
export function checkLiveRevisionCompatibility(source:Package,target:Package,options:{allowSame?:boolean}={}){
 const a=source.adventure,b=target.adventure;
 if(a.manifest.id!==b.manifest.id)throw Error("Different adventure ID");
 if(a.manifest.revision===b.manifest.revision){if(source.digest!==target.digest)throw Error("Same revision has different bytes");if(!options.allowSame)throw Error("Select a different revision");}
 if(a.manifest.schemaVersion!==b.manifest.schemaVersion)throw Error("Adventure schema changed");
 compareById(a.maps??[],b.maps??[],"Map geometry, floors or regions");
 compareById(a.entities,b.entities,"Entity or handout");
 compareById(a.assets,b.assets,"Asset descriptor or visibility");
 for(const asset of a.assets){const x=source.files.get(asset.path),y=target.files.get(asset.path);if(!x||!y||x.length!==y.length||!x.every((v,i)=>v===y[i]))throw Error("Asset bytes changed: "+asset.id);}
 if(!same(a.interactions??null,b.interactions??null))throw Error("Interaction definitions or utilities changed; live migration is not supported");
 if(!same(sectionContract(source),sectionContract(target)))throw Error("Chapter/section IDs, order, titles or visibility changed; live references cannot be preserved");
}
export async function verifyRevisionState(repository:DirectoryRepository,owner:OwnerSnapshot,original:Package){
 const {id,revision}=original.adventure.manifest;
 const maps=await openMapStateStore(repository);
 try{for(const map of original.adventure.maps??[])await maps.get({id,revision,mapId:map.id,sessionId:owner.id},map);}finally{maps.close();}
 const tools=await openSessionTools({adventure:original.adventure,sourceDigest:original.digest,sessionId:owner.id},undefined,repository,state=>{
  const slots=new Set(owner.characters.filter(c=>c.canonical===true).map(c=>c.id));
  for(const tool of state.tools)if(tool.kind==="initiative")for(const entry of tool.entries)if(entry.liveSlotId&&!slots.has(entry.liveSlotId))throw Error("Initiative contains an unavailable live character slot");
 });
 try{await tools.exportMigrationRow();}finally{tools.close();}
}
