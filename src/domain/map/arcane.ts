import type {ArcaneMotif,ArcanePolicy,ArcaneState,PublicArcaneEffect,CompiledShape,ElementKind,FloorPattern,MapSessionState} from "./contracts.ts";
import {bool,choice,fail,integer,obj,point} from "./values.ts";
import {containsPoint,consume,type WorkBudget} from "./kernel.ts";
export const ARCANE_STATES=["latent","active","exhausted"] as const;
export const ARCANE_MOTIFS=["circle","seal","rune","portal","field"] as const;
export const ARCANE_LIMITS={minRadiusMm:100,maxRadiusMm:100000,minSpokes:3,maxSpokes:16} as const;
export function isArcaneState(v:unknown):v is ArcaneState{return ARCANE_STATES.includes(v as ArcaneState);}
export function validateArcaneMotif(kind:ElementKind,pattern:FloorPattern|undefined,value:unknown,path:string):ArcaneMotif{
 if(!["terrain","platform"].includes(kind)||pattern!=="arcane")fail(path,"Arcane motif requires an arcane terrain or platform finish");
 const o=obj(value,["kind","center","radiusMm","angleMilliDeg","spokes"],path);
 return {kind:choice(o.kind,ARCANE_MOTIFS,path+"/kind"),center:point(o.center,path+"/center"),radiusMm:integer(o.radiusMm,path+"/radiusMm",ARCANE_LIMITS.minRadiusMm,ARCANE_LIMITS.maxRadiusMm),angleMilliDeg:integer(o.angleMilliDeg,path+"/angleMilliDeg",0,359999),spokes:integer(o.spokes,path+"/spokes",ARCANE_LIMITS.minSpokes,ARCANE_LIMITS.maxSpokes)};
}
export function validateArcaneFootprint(m:ArcaneMotif,shape:CompiledShape,path:string,budget:WorkBudget){
 consume(budget,shape.outer.length+shape.holes.reduce((n,h)=>n+h.length,0));
 if(!shape.closed||!containsPoint(shape,m.center)||m.radiusMm>Math.max(shape.bounds.width,shape.bounds.height)||Math.abs(m.center.x)+m.radiusMm>1000000||Math.abs(m.center.y)+m.radiusMm>1000000)fail(path,"Arcane center/radius outside geometry or coordinate limits");
}
export function validateArcanePolicy(kind:ElementKind,hasMotif:boolean,value:unknown,path:string):ArcanePolicy{
 if(kind!=="terrain"||!hasMotif)fail(path,"Arcane effect requires explicit non-solid terrain and motif");
 const o=obj(value,["initial","public"],path);return {initial:choice(o.initial,ARCANE_STATES,path+"/initial"),public:bool(o.public,path+"/public")};
}
export function validatePublicArcaneEffect(kind:ElementKind,hasMotif:boolean,value:unknown,path:string):PublicArcaneEffect{
 if(kind!=="terrain"||!hasMotif)fail(path,"Arcane effect requires a non-solid motif");
 const o=obj(value,["state","z","height"],path),z=integer(o.z,path+"/z"),height=integer(o.height,path+"/height",1,1000000);if(z+height>1000000)fail(path,"Arcane extent outside coordinate domain");return {state:choice(o.state,ARCANE_STATES,path+"/state"),z,height};
}
export function currentArcaneState(e:{id:string;arcaneEffect?:{initial:ArcaneState}},s:Pick<MapSessionState,"arcaneOverrides">):ArcaneState|undefined{return e.arcaneEffect?s.arcaneOverrides?.find(x=>x.effectId===e.id)?.state??e.arcaneEffect.initial:undefined;}
