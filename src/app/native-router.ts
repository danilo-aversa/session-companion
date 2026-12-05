import {validId,ENTITY_TYPES,type EntityType} from "../domain/adventure/contracts";
export type NativeRoute={page:"native-library"}|{page:"reader";id:string;revision:string;chapterId?:string;sectionId?:string}|{page:"reference";id:string;revision:string;entityType?:EntityType;entityId?:string};
export function readNativeRoute(hash:string):NativeRoute|null{
 const p=hash.split("/");if(p[0]!=="#"||p[1]!=="adventures")return null;
 if(p.length===2)return {page:"native-library"};
 const [, ,id,revision,view,a,b]=p;if(!validId(id)||!validId(revision))return {page:"native-library"};
 if(view==="reader"&&p.length===5)return {page:"reader",id,revision};
 if(view==="reader"&&p.length===7&&validId(a)&&validId(b))return {page:"reader",id,revision,chapterId:a,sectionId:b};
 if(view==="reference"&&p.length===5)return {page:"reference",id,revision};
 if(view==="reference"&&p.length===7&&ENTITY_TYPES.includes(a as EntityType)&&validId(b))return {page:"reference",id,revision,entityType:a as EntityType,entityId:b};
 return {page:"native-library"};
}
export function nativeHash(route:NativeRoute):string{
 if(route.page==="native-library")return "#/adventures";
 const prefix="#/adventures/"+route.id+"/"+route.revision+"/"+route.page;
 return route.page==="reader"&&route.chapterId&&route.sectionId?prefix+"/"+route.chapterId+"/"+route.sectionId:route.page==="reference"&&route.entityType&&route.entityId?prefix+"/"+route.entityType+"/"+route.entityId:prefix;
}
export function navigateNative(route:NativeRoute){location.hash=nativeHash(route);}
