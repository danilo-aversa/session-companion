// Translate only unambiguous canonical validation paths. Retain the original path.
export function constructionDiagnostic(error,trace,expanded){
 const d=error?.diagnostic;
 if(!d||typeof d.path!=="string")return null;
 const prefix="construction/result/";
 if(!d.path.startsWith(prefix))return d;
 const parts=d.path.slice(prefix.length).split("/");
 let found;
 const byId=(kind,id,floorId)=>trace.find(t=>t.kind===kind&&t.id===id&&(floorId===undefined||t.floorId===floorId));
 const indexAt=(items,value)=>/^\d+$/.test(value??"")?items?.[Number(value)]:undefined;
 if(parts[0]==="floor"){
  const floorId=parts[1],kind=parts[2]==="wall"?"element":parts[2];
  if(kind==="element"||kind==="region")found=trace.find(t=>t.kind===kind&&t.floorId===floorId&&t.id===parts[3]);
  else if((kind==="elements"||kind==="regions")&&parts.length>=4){const f=expanded?.floors.find(f=>f.id===floorId),record=indexAt(f?.[kind],parts[3]);if(record)found=byId(kind==="elements"?"element":"region",record.id,floorId);}
  else found=byId("floor",floorId);
 }else if(parts[0]==="element")found=trace.find(t=>t.kind==="element"&&t.id===parts[1]);
 else if(parts[0]==="connection")found=byId("connection",parts[1]);
 else if(parts[0]==="connections"&&parts.length>=2){const c=indexAt(expanded?.connections,parts[1]);if(c)found=byId("connection",c.id);}
 else if(parts[0]==="floors"&&parts.length>=2){const f=indexAt(expanded?.floors,parts[1]);if(f)found=byId("floor",f.id);}
 return found?{...d,canonicalPath:d.path,path:found.sourcePath,entity:{kind:found.kind,id:found.id,...(found.floorId?{floorId:found.floorId}:{})}}:d;
}
const order=(a,b)=>a<b?-1:a>b?1:0;
export function constructionReport(map,trace,budget,limit){
 const byKind={};let regions=0,elements=0;
 for(const f of map.floors){regions+=f.regions.length;elements+=f.elements.length;for(const e of f.elements)byKind[e.kind]=(byKind[e.kind]??0)+1;}
 return {recipeVersion:1,outputMapSchema:map.schemaVersion,counts:{floors:map.floors.length,regions,elements,connections:map.connections.length},elementKinds:Object.fromEntries(Object.entries(byKind).sort(([a],[b])=>order(a,b))),geometryBudget:{used:Math.max(0,limit-budget.remaining),limit,scope:"authoring geometry; canonical validation has its own budget"},sourceMap:[...trace].sort((a,b)=>order(a.kind,b.kind)||order(a.floorId??"",b.floorId??"")||order(a.id,b.id))};
}
