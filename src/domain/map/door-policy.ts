import type {DoorPolicy,ElementKind,Material,MapVariant,MapElement,MapSessionState} from "./contracts.ts";
import {bool,fail,obj} from "./values.ts";
import {resolveDoorVariant} from "./variants.ts";
export function isOperableDoor(e:MapElement){return e.kind==="door"&&resolveDoorVariant(e.variant,e.material)!=="archway";}
export function validateDoorPolicy(kind:ElementKind,material:Material,variant:MapVariant|undefined,value:unknown,path:string):DoorPolicy{
 if(kind!=="door"||resolveDoorVariant(variant,material)==="archway")fail(path,"Door policy requires an operable door");
 const o=obj(value,["initiallyLocked","concealed"],path);
 return {initiallyLocked:bool(o.initiallyLocked,path+"/initiallyLocked"),concealed:bool(o.concealed,path+"/concealed")};
}
export function doorIsLocked(e:MapElement,state:Pick<MapSessionState,"lockOverrides">):boolean{
 return Boolean(e.doorPolicy?.initiallyLocked)!==Boolean(state.lockOverrides?.includes(e.id));
}
export function doorIsDiscovered(e:MapElement,state:Pick<MapSessionState,"discoveredDoors">):boolean{
 return !e.doorPolicy?.concealed||Boolean(state.discoveredDoors?.includes(e.id));
}
