import type {DoorSwing,ElementKind,Material,MapVariant} from "./contracts.ts";
import {resolveDoorVariant} from "./variants.ts";
import {choice,fail,integer,obj} from "./values.ts";
export const DEFAULT_DOOR_SWING:Readonly<DoorSwing>=Object.freeze({hinge:"start",side:"negative",angleDeg:90});
export function validateDoorSwing(kind:ElementKind,material:Material,variant:MapVariant|undefined,value:unknown,path:string):DoorSwing{
 if(kind!=="door"||resolveDoorVariant(variant,material)!=="hinged")fail(path,"Swing is only supported by a hinged door");
 const o=obj(value,["hinge","side","angleDeg"],path,["splitPermille"]),hinge=choice(o.hinge,["start","end","both"] as const,path+"/hinge"),side=choice(o.side,["positive","negative"] as const,path+"/side"),angleDeg=integer(o.angleDeg,path+"/angleDeg",1,180);
 if(Object.hasOwn(o,"splitPermille")&&hinge!=="both")fail(path,"Leaf split is only supported by a double door");
 return {hinge,side,angleDeg,...(Object.hasOwn(o,"splitPermille")?{splitPermille:integer(o.splitPermille,path+"/splitPermille",100,900)}:{})};
}
export function doorLeaves(start:number,end:number,swing:Readonly<DoorSwing>=DEFAULT_DOOR_SWING){
 const d=end-start,sign=swing.side==="positive"?1:-1,angle=sign*swing.angleDeg;
 if(swing.hinge==="both"){const left=d*(swing.splitPermille??500)/1000;return [{pivot:start,direction:1,length:left,angle},{pivot:end,direction:-1,length:d-left,angle:-angle}];}
 return swing.hinge==="start"?[{pivot:start,direction:1,length:d,angle}]:[{pivot:end,direction:-1,length:d,angle:-angle}];
}
