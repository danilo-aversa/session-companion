import {LIMITS,reject,type Adventure} from "../adventure/contracts.ts";
import {digestBytes,packageZipLimits,writeZip} from "../adventure/zip.ts";
import {validatePackageArchive} from "../adventure/package.ts";
import {parseStrictJson} from "../adventure/json.ts";
import {visitInlines} from "../adventure/markdown.ts";
import {STUDIO_LIMITS,type DraftSource,type RevisionPatch,type PatchOperation,type PatchPayload,type PatchReview,type FileImpact,type IdImpact,type DraftEdit} from "./contracts.ts";
import {checkTarget,draftPath,editFiles,ordered,packDraft,sha,shape,snapshotDigest,stableId,utf8} from "./source.ts";
function payload(v:unknown,path:string):PatchPayload{
 const o=shape(v,["encoding","data"],[],path);if((o.encoding!=="utf8"&&o.encoding!=="base64")||typeof o.data!=="string")reject("PATCH_PAYLOAD",path,"Invalid payload");return {encoding:o.encoding,data:o.data};
}
export function decodePayload(p:PatchPayload,path:string):Uint8Array{
 const limit=packageZipLimits.entry(path);if(p.encoding==="utf8"){if(p.data.length>limit)reject("PATCH_LIMIT",path,"Payload too large");const bytes=utf8(p.data);if(bytes.length>limit||!/\.(?:json|md)$/.test(path))reject("PATCH_PAYLOAD",path,"Invalid text payload");return bytes;}
 if(p.data.length>4*Math.ceil(limit/3)||p.data.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(p.data))reject("PATCH_PAYLOAD",path,"Invalid or oversized base64");
 const raw=atob(p.data);if(raw.length>limit||btoa(raw)!==p.data)reject("PATCH_PAYLOAD",path,"Noncanonical base64");return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
export function parsePatch(bytes:Uint8Array):RevisionPatch{
 if(bytes.byteLength>STUDIO_LIMITS.patchBytes)reject("PATCH_LIMIT","patch","Patch exceeds limit");
 const o=shape(parseStrictJson(bytes,"patch"),["schemaVersion","adventureId","baseRevision","baseDigest","targetRevision","operations"],["expectedDraftDigest"],"patch");
 if(o.schemaVersion!==1||!sha(o.baseDigest)||(Object.hasOwn(o,"expectedDraftDigest")&&!sha(o.expectedDraftDigest))||!Array.isArray(o.operations)||o.operations.length===0||o.operations.length>STUDIO_LIMITS.operations)reject("PATCH_SCHEMA","patch","Invalid patch version/digests/operation count");
 const seen=new Set<string>();let decoded=0;
 const operations:PatchOperation[]=o.operations.map(v=>{
  const a=shape(v,["op","path"],["expectedSha256","payload"],"operation");if(typeof a.path!=="string"||!draftPath(a.path)||seen.has(a.path.toLowerCase()))reject("PATCH_PATH","patch","Invalid or duplicate path");const path=a.path;seen.add(path.toLowerCase());
  if(a.op==="remove"){shape(v,["op","path","expectedSha256"],[],path);if(path==="manifest.json"||!sha(a.expectedSha256))reject("PATCH_SCHEMA",path,"Invalid remove");return {op:"remove",path,expectedSha256:a.expectedSha256};}
  if(a.op!=="add"&&a.op!=="replace")reject("PATCH_SCHEMA",path,"Unknown operation");
  shape(v,a.op==="add"?["op","path","payload"]:["op","path","expectedSha256","payload"],[],path);
  const p=payload(a.payload,path);decoded+=decodePayload(p,path).byteLength;if(decoded>LIMITS.total)reject("PATCH_LIMIT",path,"Decoded payload exceeds limit");
  if(a.op==="add")return {op:"add",path,payload:p};if(!sha(a.expectedSha256))reject("PATCH_SCHEMA",path,"Missing old digest");return {op:"replace",path,expectedSha256:a.expectedSha256,payload:p};
 });
 return {schemaVersion:1,adventureId:stableId(o.adventureId,"adventureId"),baseRevision:stableId(o.baseRevision,"baseRevision"),baseDigest:o.baseDigest,targetRevision:stableId(o.targetRevision,"targetRevision"),...(sha(o.expectedDraftDigest)?{expectedDraftDigest:o.expectedDraftDigest}:{}),operations};
}
function inventory(a:Adventure){
 const ids=new Map<string,{scope:string;id:string;value:string}>();const refs:string[]=[],visibility:string[]=[];
 const add=(scope:string,id:string,v:unknown)=>ids.set(JSON.stringify([scope,id]),{scope,id,value:JSON.stringify(v)});
 for(const c of a.chapters){add("chapter",c.id,c);for(const s of c.sections){add("section/"+c.id,s.id,s);visibility.push(JSON.stringify([c.id,s.id,s.visibility]));for(const b of s.blocks)if(b.kind==="semantic")visibility.push(JSON.stringify([c.id,s.id,b.semantic,b.visibility]));visitInlines(s.blocks,n=>{if(n.kind==="entity"||n.kind==="section"||n.kind==="map"||n.kind==="image")refs.push(JSON.stringify([c.id,s.id,n]));});}}
 for(const e of a.entities){add("entity/"+e.type,e.id,e);visibility.push(JSON.stringify([e.id,e.visibility]));refs.push(JSON.stringify([e.id,e.relationships]));}
 for(const asset of a.assets){add("asset",asset.id,asset);visibility.push(JSON.stringify([asset.id,asset.visibility]));}
 for(const m of a.maps??[]){add("map",m.id,m);for(const f of m.floors){add("floor/"+m.id,f.id,f);for(const r of f.regions){add("region/"+m.id+"/"+f.id,r.id,r);refs.push(JSON.stringify([m.id,f.id,r.id,r.locationId]));}for(const e of f.elements){add("element/"+m.id+"/"+f.id,e.id,e);refs.push(JSON.stringify([m.id,f.id,e.id,e.regionId,e.host,e.locationId]));}}for(const c of m.connections){add("connection/"+m.id,c.id,c);refs.push(JSON.stringify([m.id,c]));}}
 for(const v of a.interactions?.variables??[])add("variable",v.id,v);for(const action of a.interactions?.actions??[]){add("interaction",action.id,action);refs.push(JSON.stringify([action.id,action.context,action.effects,action.condition]));}for(const tool of a.interactions?.utilities??[])add("utility",tool.id,tool);
 return {ids,refs:JSON.stringify(refs.sort()),visibility:JSON.stringify(visibility.sort()),geometry:JSON.stringify(a.maps??[])};
}
export async function stagePatch(d:DraftSource,bytes:Uint8Array):Promise<{draft:DraftSource;review:PatchReview}>{
 const p=parsePatch(bytes);if(!d.base||d.adventureId!==p.adventureId||d.base.revision!==p.baseRevision||d.base.digest!==p.baseDigest)reject("PATCH_BASE","patch","Immutable base mismatch");
 if(await snapshotDigest(d)!==d.digest||(p.expectedDraftDigest===undefined?d.baseSnapshotDigest!==d.digest:p.expectedDraftDigest!==d.digest))reject("PATCH_STALE","patch","Exact current draft digest required");
 checkTarget(p.targetRevision,d.base);if(!p.operations.some(o=>o.path==="manifest.json"&&o.op==="replace"))reject("PATCH_REVISION","manifest.json","Explicit manifest replacement required");
 const edits:DraftEdit[]=[],files:FileImpact[]=[];
 for(const o of p.operations){const old=d.files.get(o.path),before=old?await digestBytes(old):null;if(o.op==="add"?old!==undefined:before!==o.expectedSha256)reject("PATCH_CONFLICT",o.path,"File precondition failed");
  const next=o.op==="remove"?null:decodePayload(o.payload,o.path);
  edits.push(next?{kind:o.op==="add"?"add":"replace",path:o.path,bytes:next}:{kind:"remove",path:o.path});
  files.push({path:o.path,kind:o.op==="add"?"added":o.op==="remove"?"removed":"changed",before,after:next?await digestBytes(next):null,beforeBytes:old?.length??0,afterBytes:next?.length??0});
 }
 const draft:DraftSource={...d,files:editFiles(d.files,edits),targetRevision:p.targetRevision};draft.digest=await snapshotDigest(draft);
 const candidate=await packDraft(draft);
 // A patch requires a structurally valid prior snapshot for complete before/after review.
 const prior=await validatePackageArchive(writeZip(ordered(d.files)));if(prior.adventure.manifest.id!==d.adventureId)reject("PATCH_BASE","manifest.json","Prior identity mismatch");const a=inventory(prior.adventure),b=inventory(candidate.adventure);
 const ids:IdImpact[]=[];for(const [k,x] of a.ids){const y=b.ids.get(k);if(!y||y.value!==x.value)ids.push({scope:x.scope,id:x.id,kind:y?"changed":"removed"});}for(const [k,y] of b.ids)if(!a.ids.has(k))ids.push({scope:y.scope,id:y.id,kind:"added"});
 return {draft,review:{draftId:d.id,version:d.version,digest:d.digest,targetRevision:draft.targetRevision,candidateDigest:draft.digest,files,ids,referencesChanged:a.refs!==b.refs,visibilityChanged:a.visibility!==b.visibility,geometryChanged:a.geometry!==b.geometry,priorAdventure:prior.adventure,adventure:candidate.adventure,candidateFiles:new Map([...draft.files].map(([p,b])=>[p,Uint8Array.from(b)]))}};
}
