import type {SlotProfile,SlotPool} from "./slot-profile.ts";
import {slotId} from "./slot-profile.ts";
import {arr,exact,invalid,num,nullable,choice,bounded} from "./validate.ts";
export function validateSlotProfile(value:unknown):SlotProfile{
 const p="character/slotProfile",x=exact(value,["version","pools"],p);
 if(x.version!==1)invalid(p,"Unsupported slot profile");
 const pools:SlotPool[]=arr(x.pools,p,10).map(v=>{const r=exact(v,["kind","level","max","current","origin"],p),kind=choice(r.kind,["slot","pact"] as const,p),level=num(r.level,p,1,kind==="pact"?5:9),max=nullable(r.max,v=>bounded(v,p)),current=nullable(r.current,v=>bounded(v,p));if(current!==null&&(max===null||current>max))invalid(p,"Current requires a known sufficient capacity");return {kind,level,max,current,origin:choice(r.origin,["progression","override","review"] as const,p)};});
 if(new Set(pools.map(slotId)).size!==pools.length||pools.filter(r=>r.kind==="pact").length>1)invalid(p,"Duplicate spell or pact pool");
 return {version:1,pools};
}
