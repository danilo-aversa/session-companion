/** Source-backed spell migration and granting-item resolution for Foundry 6.1.2.
 * Independently normalize documented stored fields; never execute Foundry code.
 * Ambiguous or hidden granting items remain unresolved. */
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[])=>keys.reduce<unknown>((a,k)=>obj(a)[k],v);
const identifier=(v:unknown):v is string=>typeof v==="string"&&/^[a-z0-9-]{1,128}$/.test(v);
export function foundrySpellMethod(raw:unknown):unknown{
 const s=obj(read(raw,"system"));
 if(Object.hasOwn(s,"method"))return s.method;
 const legacy=read(s,"preparation","mode");
 return legacy==="always"||legacy==="prepared"?"spell":legacy;
}
export function foundrySpellPreparation(raw:unknown):0|1|2|null{
 const s=obj(read(raw,"system"));
 if(Object.hasOwn(s,"prepared"))return s.prepared===0||s.prepared===1||s.prepared===2?s.prepared:null;
 if(read(s,"preparation","mode")==="always")return 2;
 const prepared=read(s,"preparation","prepared");return typeof prepared==="boolean"?(prepared?1:0):null;
}
export function resolveFoundryCastingClass(raw:unknown,items:readonly unknown[],visible:(item:unknown)=>boolean):string|null{
 const all=items.map(obj);
 const unique=(matches:Record<string,unknown>[])=>matches.length===1&&visible(matches[0])?matches[0]!:null;
 const byIdentifier=(key:string,type?:string)=>unique(all.filter(i=>(type===undefined||i.type===type)&&read(i,"system","identifier")===key));
 const advancementRoot=(item:unknown)=>{
  const origin=read(item,"flags","dnd5e","advancementRoot")??read(item,"flags","dnd5e","advancementOrigin");
  if(typeof origin!=="string")return null;
  const match=/^([A-Za-z0-9]{16})(?:\.[A-Za-z0-9]{16})?$/.exec(origin);
  return match?unique(all.filter(i=>i._id===match[1])):null;
 };
 const source=read(raw,"system","sourceItem"),legacy=read(raw,"system","sourceClass");
 let granting:Record<string,unknown>|null;
 if(typeof source==="string"&&source!==""){
  const match=/^(?:([a-z][a-z0-9-]*):)?([a-z0-9-]{1,128})$/.exec(source);
  if(!match)return null;
  granting=byIdentifier(match[2]!,match[1]);
 }else if(source==null||source===""){
  granting=identifier(legacy)?byIdentifier(legacy,"class"):advancementRoot(raw);
 }else return null;
 if(!granting)return null;
 if(granting.type!=="class"&&granting.type!=="subclass")granting=advancementRoot(granting);
 if(!granting)return null;
 const cls=granting.type==="class"?granting:granting.type==="subclass"&&identifier(read(granting,"system","classIdentifier"))?byIdentifier(String(read(granting,"system","classIdentifier")),"class"):null;
 return cls&&typeof cls._id==="string"?cls._id:null;
}
