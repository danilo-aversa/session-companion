/** Stable, bounded containment links; never use item names as identity. */
export function safeContainerLinks(entries:readonly {id:string;kind:string;containerId?:string}[]):Map<string,string>{
 const index=new Map(entries.map(e=>[e.id,e])),out=new Map<string,string>();
 for(const e of entries){if(e.containerId===undefined)continue;const parent=index.get(e.containerId);if(!parent||parent.kind!=="container"||parent.id===e.id)continue;
  const seen=new Set([e.id]);let current:typeof parent|undefined=parent,valid=true;
  while(current){if(seen.has(current.id)||seen.size>=8){valid=false;break;}seen.add(current.id);if(current.containerId===undefined)break;const next=index.get(current.containerId);if(!next||next.kind!=="container"){valid=false;break;}current=next;}
  if(valid)out.set(e.id,parent.id);
 }return out;
}
import type {SheetDetails} from "./detail-contracts.ts";
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
/** Non-destructive projection of the retained source; invalid/cyclic links stay flat. */
export function withFoundryContainers(raw:unknown,details:SheetDetails):SheetDetails{
 const index=new Map<string,string>();const items=obj(raw).items;
 if(Array.isArray(items))for(const value of items){const item=obj(value),system=obj(item.system);if(typeof item._id==="string"&&typeof system.container==="string")index.set(item._id,system.container);}
 const candidates=details.entries.map(e=>{const containerId=index.get(e.id);return containerId?{...e,containerId}:e;});
 const links=safeContainerLinks(candidates);
 return {...details,entries:details.entries.map(e=>{const {containerId:_old,...entry}=e;const containerId=links.get(e.id);return containerId?{...entry,containerId}:entry;})};
}
