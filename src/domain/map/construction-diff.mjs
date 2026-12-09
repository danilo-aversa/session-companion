/**
 * Review two already compiled and validated canonical maps. No migration or writes.
 * IDs, not array offsets, are authoritative. Ordering changes are explicit.
 */
const stable=(a,b)=>a<b?-1:a>b?1:0;
function ordered(v){if(Array.isArray(v))return v.map(ordered);if(v&&typeof v==="object")return Object.fromEntries(Object.keys(v).sort(stable).map(k=>[k,ordered(v[k])]));return v;}
const json=v=>JSON.stringify(ordered(v));
function changedFields(a,b){return [...new Set([...Object.keys(a),...Object.keys(b)])].sort(stable).filter(k=>json(a[k])!==json(b[k]));}
function compareRecords(a,b, key){
 const left=new Map(a.map(v=>[key(v),v])),right=new Map(b.map(v=>[key(v),v])),added=[],removed=[],changed=[];
 for(const k of [...new Set([...left.keys(),...right.keys()])].sort(stable)){
  if(!left.has(k))added.push(k);else if(!right.has(k))removed.push(k);else{const fields=changedFields(left.get(k),right.get(k));if(fields.length)changed.push({id:k,fields});}
 }
 return {added,removed,changed};
}
export function diffConstructionMaps(before,after){
 if(before.id!==after.id)throw Error("Map identities differ; compare revisions of the same map");
 const meta=m=>({schemaVersion:m.schemaVersion,title:m.title,gridMm:m.gridMm});
 const floorMeta=f=>({id:f.id,label:f.label,elevation:f.elevation,height:f.height,bounds:f.bounds});
 const regions=m=>m.floors.flatMap(f=>f.regions.map(r=>({floorId:f.id,...r})));
 const elements=m=>m.floors.flatMap(f=>f.elements.map(e=>({floorId:f.id,...e})));
 const floors=compareRecords(before.floors.map(floorMeta),after.floors.map(floorMeta),v=>v.id),
       regionDiff=compareRecords(regions(before),regions(after),v=>v.floorId+"/"+v.id),
       elementDiff=compareRecords(elements(before),elements(after),v=>v.id),
       connections=compareRecords(before.connections,after.connections,v=>v.id);
 const orders=[],order=(scope,a,b)=>{if(json(a)!==json(b))orders.push({scope,before:a,after:b});};
 order("floors",before.floors.map(f=>f.id),after.floors.map(f=>f.id));
 order("connections",before.connections.map(c=>c.id),after.connections.map(c=>c.id));
 const right=new Map(after.floors.map(f=>[f.id,f]));for(const f of before.floors){const n=right.get(f.id);if(!n)continue;order(f.id+"/regions",f.regions.map(r=>r.id),n.regions.map(r=>r.id));order(f.id+"/elements",f.elements.map(e=>e.id),n.elements.map(e=>e.id));}
 const metadata=changedFields(meta(before),meta(after));const changed=metadata.length>0||orders.length>0||[floors,regionDiff,elementDiff,connections].some(d=>d.added.length||d.removed.length||d.changed.length);
 return {mapId:before.id,changed,metadata,floors,regions:regionDiff,elements:elementDiff,connections,orders};
}
