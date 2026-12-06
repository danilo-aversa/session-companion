import type {AdventureIdentity} from "../live/contracts.ts";
import {validId,ENTITY_TYPES,type EntityType} from "./contracts.ts";
import {validateAdventureIdentity} from "../live/validate.ts";
import {exact} from "../character/validate.ts";
export const COMPAT_VIEW_BYTES=3*1024*1024,COMPAT_IMAGE_BYTES=2*1024*1024,COMPAT_WIRE_BYTES=4*1024*1024;
export const COMPAT_TAGS=["p","pre","code","strong","em","ul","ol","li","table","thead","tbody","tr","th","td","aside","h2","h3"] as const;
export type CompatTag=typeof COMPAT_TAGS[number];
export type CompatTarget={kind:"outline"}|{kind:"section";chapterId:string;sectionId:string}|{kind:"entity";type:EntityType;id:string};
export type CompatNode={kind:"text";text:string}|{kind:"element";tag:CompatTag;children:CompatNode[]}|{kind:"jump";label:string;target:CompatTarget}|{kind:"image";assetId:string;alt:string};
export type CompatRequest={identity:AdventureIdentity;target:CompatTarget};
export type CompatView=CompatRequest&{schemaVersion:1;title:string;nodes:CompatNode[]};
const invalid=():never=>{throw Error("Invalid compatibility Reader document")};
function id(v:unknown){if(!validId(v))return invalid();return v}
function text(v:unknown,max=1024*1024){if(typeof v!=="string"||v.length>max)return invalid();return v}
export function compatTarget(v:unknown):CompatTarget{
 if(!v||typeof v!=="object"||Array.isArray(v))return invalid();
 const k=(v as {kind?:unknown}).kind;
 if(k==="outline"){exact(v,["kind"],"Reader target");return {kind:k};}
 if(k==="section"){const o=exact(v,["kind","chapterId","sectionId"],"Reader target");return {kind:k,chapterId:id(o.chapterId),sectionId:id(o.sectionId)};}
 if(k==="entity"){const o=exact(v,["kind","type","id"],"Reader target");if(!ENTITY_TYPES.includes(o.type as EntityType))return invalid();return {kind:k,type:o.type as EntityType,id:id(o.id)};}
 return invalid();
}
export function sameCompatIdentity(a:AdventureIdentity,b:AdventureIdentity){return a.id===b.id&&a.revision===b.revision&&a.digest===b.digest&&a.bytes===b.bytes;}
export function compatRequest(v:unknown):CompatRequest{const o=exact(v,["identity","target"],"Reader request");return {identity:validateAdventureIdentity(o.identity),target:compatTarget(o.target)};}
export function checkedCompatView(raw:unknown,expected:CompatRequest):CompatView{
 const o=exact(raw,["schemaVersion","identity","target","title","nodes"],"Reader view");
 const identity=validateAdventureIdentity(o.identity),target=compatTarget(o.target);
 if(o.schemaVersion!==1||!sameCompatIdentity(identity,expected.identity)||JSON.stringify(target)!==JSON.stringify(expected.target))return invalid();
 let count=0,total=0;
 function str(v:unknown,max=1024*1024){const s=text(v,max);total+=s.length;if(total>COMPAT_VIEW_BYTES)return invalid();return s;}
 function nodes(v:unknown,depth:number):CompatNode[]{
  if(depth>32||!Array.isArray(v)||v.length>65536)return invalid();
  return v.map(item=>{
   if(++count>65536||!item||typeof item!=="object"||Array.isArray(item))return invalid();
   const k=(item as {kind?:unknown}).kind;
   if(k==="text"){const n=exact(item,["kind","text"],"Reader text");return {kind:k,text:str(n.text)};}
   if(k==="element"){const n=exact(item,["kind","tag","children"],"Reader element");if(!COMPAT_TAGS.includes(n.tag as CompatTag))return invalid();return {kind:k,tag:n.tag as CompatTag,children:nodes(n.children,depth+1)};}
   if(k==="jump"){const n=exact(item,["kind","label","target"],"Reader link");return {kind:k,label:str(n.label,4096),target:compatTarget(n.target)};}
   if(k==="image"){const n=exact(item,["kind","assetId","alt"],"Reader image");return {kind:k,assetId:id(n.assetId),alt:str(n.alt,4096)};}
   return invalid();
  });
 }
 return {schemaVersion:1,identity,target,title:str(o.title,4096),nodes:nodes(o.nodes,0)};
}
