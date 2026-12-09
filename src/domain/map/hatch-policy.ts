import type {Connection,ElementKind,HatchPolicy,MapDocument,MapSessionState} from "./contracts.ts";
import {bool,fail,id,obj} from "./values.ts";
export function validateHatchPolicy(kind:ElementKind,value:unknown,path:string):HatchPolicy{
 if(kind!=="vertical-opening")fail(path,"Hatch requires an explicit upper vertical opening");
 const o=obj(value,["connectionId","initiallyOpen"],path);return {connectionId:id(o.connectionId,path+"/connectionId"),initiallyOpen:bool(o.initiallyOpen,path+"/initiallyOpen")};
}
export function hatchIsOpen(policy:HatchPolicy,id:string,state:Pick<MapSessionState,"hatchOverrides">):boolean{return policy.initiallyOpen!==Boolean(state.hatchOverrides?.includes(id));}
export function hatchConnectionAvailable(map:MapDocument,state:MapSessionState,c:Connection):boolean{
 const hatch=map.floors.find(f=>f.id===c.to.floorId)?.elements.find(e=>e.hatchPolicy?.connectionId===c.id);
 return !hatch?.hatchPolicy||hatchIsOpen(hatch.hatchPolicy,hatch.id,state);
}
