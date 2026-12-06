export type MapRoute={page:"map";id:string;revision:string;mapId:string;floorId?:string;regionId?:string;entityType?:never;entityId?:never};
import {validId,ENTITY_TYPES,type EntityType} from "../domain/adventure/contracts";
import {requiresHostRegrant} from "./host-launch-contract";
export type NativeRoute=MapRoute|{page:"native-library"}|{page:"reader";id:string;revision:string;chapterId?:string;sectionId?:string}|{page:"reference";id:string;revision:string;entityType?:EntityType;entityId?:string};
export function readNativeRoute(hash:string):NativeRoute|null{
 if(requiresHostRegrant(hash))return {page:"native-library"};
 const p=hash.split("/");if(p[0]!=="#"||p[1]!=="adventures")return null;
 if(p.length===2)return {page:"native-library"};
 const [, ,id,revision,view,a,b,c]=p;if(!validId(id)||!validId(revision))return {page:"native-library"};
 if(view==="map"&&validId(a)){if(p.length===6)return {page:"map",id,revision,mapId:a};if(p.length===8&&validId(b)&&validId(c))return {page:"map",id,revision,mapId:a,floorId:b,regionId:c};}
 if(view==="reader"&&p.length===5)return {page:"reader",id,revision};
 if(view==="reader"&&p.length===7&&validId(a)&&validId(b))return {page:"reader",id,revision,chapterId:a,sectionId:b};
 if(view==="reference"&&p.length===5)return {page:"reference",id,revision};
 if(view==="reference"&&p.length===7&&ENTITY_TYPES.includes(a as EntityType)&&validId(b))return {page:"reference",id,revision,entityType:a as EntityType,entityId:b};
 return {page:"native-library"};
}
export function nativeHash(route:NativeRoute):string{
 if(route.page==="native-library")return "#/adventures";
 const prefix="#/adventures/"+route.id+"/"+route.revision+"/"+route.page;
 if(route.page==="map")return prefix+"/"+route.mapId+(route.floorId&&route.regionId?"/"+route.floorId+"/"+route.regionId:"");
 return route.page==="reader"&&route.chapterId&&route.sectionId?prefix+"/"+route.chapterId+"/"+route.sectionId:route.page==="reference"&&route.entityType&&route.entityId?prefix+"/"+route.entityType+"/"+route.entityId:prefix;
}
export function navigateNative(route:NativeRoute){location.hash=nativeHash(route);}
