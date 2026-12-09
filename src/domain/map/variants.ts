import type {ElementKind,Material,MapVariant} from "./contracts.ts";
import {fail} from "./values.ts";

/** Appearance only: the registry never changes source geometry, traversal or disclosure. */
export const WALL_VARIANTS=["masonry","brick","rock","fence","metal"] as const;
export const DOOR_VARIANTS=["hinged","bulkhead","gate","sliding","portcullis","sliding-wall","archway"] as const;
export const BARRIER_VARIANTS=["parapet","balustrade","railing"] as const;
export const MECHANISM_VARIANTS=["lever","valve","pressure-plate","trap","generator","pump","panel","container"] as const;
export const NATURAL_SOLID_VARIANTS=["boulder","stalagmite","stalactite","trunk"] as const;
export const CONDUIT_VARIANTS=["pipe","channel","duct","cable"] as const;
export const MAP_VARIANTS={
 wall:{masonry:"Regular masonry / neutral continuous wall",brick:"Brickwork, repeated joints",rock:"Bare natural rock, restrained irregular interior mark",fence:"Fence, rail and posts within the common section",metal:"Metal panel, rail and panel joints"},
 door:{hinged:"Single hinged leaf, conventional plan arc",bulkhead:"Industrial double panel or fire bulkhead",gate:"Grated gate",sliding:"Sliding double panel",portcullis:"Vertically raised grated barrier","sliding-wall":"Retractable wall panel in an explicit opening",archway:"Open architectural arch; does not change game accessibility"},
 barrier:{parapet:"Low continuous protective wall",balustrade:"Repeated balusters on a continuous line",railing:"Open rail and posts"},
 column:{boulder:"Natural solid rock",stalagmite:"Ground-grown rock formation",stalactite:"Overhead rock formation",trunk:"Solid tree trunk"},
 conduit:{pipe:"Closed pipe",channel:"Open channel",duct:"Ventilation duct",cable:"Cable or conduit"},
 mechanism:{lever:"Lever",valve:"Valve","pressure-plate":"Pressure plate",trap:"Trap",generator:"Generator",pump:"Pump",panel:"Control panel",container:"Container"}
} as const;
export function validateVariant(kind:ElementKind,value:unknown,path:string):MapVariant{
 const allowed:readonly string[]=kind==="wall"?WALL_VARIANTS:kind==="door"?DOOR_VARIANTS:kind==="barrier"?BARRIER_VARIANTS:kind==="mechanism"?MECHANISM_VARIANTS:kind==="conduit"?CONDUIT_VARIANTS:kind==="column"?NATURAL_SOLID_VARIANTS:[];
 if(typeof value!=="string"||!allowed.includes(value))fail(path,"Unsupported variant for component");
 return value as MapVariant;
}
export function isLinearMovingBarrier(variant:MapVariant|undefined){return variant==="portcullis"||variant==="sliding-wall";}
export function resolveWallVariant(variant:MapVariant|undefined,material:Material):typeof WALL_VARIANTS[number]{
 return WALL_VARIANTS.includes(variant as typeof WALL_VARIANTS[number])?variant as typeof WALL_VARIANTS[number]:material==="metal"?"metal":"masonry";
}
export function resolveDoorVariant(variant:MapVariant|undefined,material:Material):typeof DOOR_VARIANTS[number]{
 return DOOR_VARIANTS.includes(variant as typeof DOOR_VARIANTS[number])?variant as typeof DOOR_VARIANTS[number]:material==="metal"?"bulkhead":"hinged";
}
