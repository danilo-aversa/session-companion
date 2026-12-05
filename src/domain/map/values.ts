import {reject,validId} from "../adventure/contracts.ts";
import {MAP_LIMITS,type Point,type Bounds} from "./contracts.ts";
export function fail(p:string,m:string):never{return reject("MAP_VALIDATION",p,m);}
export function obj(v:unknown,required:string[],p:string,optional:string[]=[]):Record<string,unknown>{if(!v||typeof v!=="object"||Array.isArray(v))fail(p,"Expected object");const o=v as Record<string,unknown>;if(required.some(k=>!Object.hasOwn(o,k))||Object.keys(o).some(k=>!required.includes(k)&&!optional.includes(k)))fail(p,"Unknown or missing field");return o;}
export function array(v:unknown,p:string,max:number,min=0):unknown[]{if(!Array.isArray(v)||v.length<min||v.length>max)fail(p,"Collection size outside limits");return v;}
export function id(v:unknown,p:string):string{if(!validId(v)||/[^A-Za-z0-9_-]/.test(v))fail(p,"Invalid stable ID");return v;}
export function integer(v:unknown,p:string,min:number=-MAP_LIMITS.coordinate,max:number=MAP_LIMITS.coordinate):number{if(typeof v!=="number"||!Number.isSafeInteger(v)||v<min||v>max)fail(p,"Integer outside bounds");return v;}
export function bool(v:unknown,p:string):boolean{if(typeof v!=="boolean")fail(p,"Expected boolean");return v;}
export function label(v:unknown,p:string):string{if(typeof v!=="string"||!v.trim()||Array.from(v).length>256||/[\u0000-\u001f<>]/.test(v))fail(p,"Invalid plain-text label");return v;}
export function choice<T extends string>(v:unknown,values:readonly T[],p:string):T{if(!values.includes(v as T))fail(p,"Unsupported enum value");return v as T;}
export function point(v:unknown,p:string):Point{const o=obj(v,["x","y"],p);return {x:integer(o.x,p+"/x"),y:integer(o.y,p+"/y")};}
export function bounds(v:unknown,p:string):Bounds{const o=obj(v,["x","y","width","height"],p),x=integer(o.x,p+"/x"),y=integer(o.y,p+"/y"),width=integer(o.width,p+"/width",1,2*MAP_LIMITS.coordinate),height=integer(o.height,p+"/height",1,2*MAP_LIMITS.coordinate);if(x+width>MAP_LIMITS.coordinate||y+height>MAP_LIMITS.coordinate)fail(p,"Bounds outside coordinate domain");return {x,y,width,height};}
export function unique<T>(xs:T[],key:(x:T)=>string,p:string){if(new Set(xs.map(key)).size!==xs.length)fail(p,"Duplicate identity");}
export function insideBounds(a:Bounds,b:Bounds):boolean{return b.x>=a.x&&b.y>=a.y&&b.x+b.width<=a.x+a.width&&b.y+b.height<=a.y+a.height;}
export function intersectBounds(a:Bounds,b:Bounds):Bounds|null{const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y),right=Math.min(a.x+a.width,b.x+b.width),bottom=Math.min(a.y+a.height,b.y+b.height);return right>x&&bottom>y?{x,y,width:right-x,height:bottom-y}:null;}
export function envelope(points:Point[]):Bounds{if(!points.length)fail("geometry","Empty shape");let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;for(const p of points){x=Math.min(x,p.x);y=Math.min(y,p.y);r=Math.max(r,p.x);b=Math.max(b,p.y);}return {x,y,width:r-x,height:b-y};}
