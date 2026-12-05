import {test,expect} from "@playwright/test";
import {readFileSync} from "node:fs";
const bytes=(name:string)=>Array.from(readFileSync("fixtures/iteration-c/"+name+".json"));
test("C engine real IndexedDB archive, CAS, rollback, restore and recovery",async({page})=>{
 await page.goto("./");
 const results=await page.evaluate(async({martial,foundry})=>{
  const moduleUrl=new URL("src/data/character-store.ts",location.href).href;
  const {openCharacterStore}=await import(/* @vite-ignore */ moduleUrl) as typeof import("../../src/data/character-store.ts");
  const file=(values:number[])=>new File([new Uint8Array(values)],"character.json");
  const a=await openCharacterStore(),b=await openCharacterStore();
  const scope={id:"brann",revision:"r1",sessionId:"session-a"},key={id:"brann",revision:"r1"};
  const checks:Record<string,boolean>={};
  try{
   checks.imported=(await a.importCharacter(file(martial))).status==="imported";
   checks.unchanged=(await a.importCharacter(file(martial))).status==="unchanged";
   checks.original=JSON.stringify(Array.from(await a.exportOriginal(key)))===JSON.stringify(martial);
   checks.virtual=(await a.getSession(scope)).version===0&&(await a.listSessions(key)).length===0;
   checks.partyVirtual=(await a.readParty!("session-a")).length===0;
   const s=await a.openSession(scope);
   const writes=await Promise.allSettled([a.apply(scope,s.version,{kind:"hp",max:49,current:20,temp:0}),b.apply(scope,s.version,{kind:"hp",max:49,current:21,temp:0})]);
   checks.cas=writes.filter(x=>x.status==="fulfilled").length===1&&writes.filter(x=>x.status==="rejected").length===1;
   const saved=await a.getSession(scope);const party=await a.readParty!("session-a");checks.party=party.length===1&&party[0]?.summary.id===key.id&&party[0]?.state.hp.current===saved.hp.current&&(await a.readParty!("session-b")).length===0;checks.isolated=(await a.getSession({...scope,sessionId:"session-b"})).hp.current===32&&(await a.get(key))?.source.hp.current===32;
   const put=IDBObjectStore.prototype.put;
   IDBObjectStore.prototype.put=function(...args:Parameters<typeof put>){if(this.name==="sessions")throw Error("injected write failure");return put.apply(this,args);};
   try{await a.apply(scope,saved.version,{kind:"hp",max:49,current:5,temp:0});checks.rollback=false;}catch{checks.rollback=JSON.stringify(await a.getSession(scope))===JSON.stringify(saved);}finally{IDBObjectStore.prototype.put=put;}
   checks.foundry=(await a.importCharacter(file(foundry),{id:"synthetic-foundry",revision:"r1",rules:"2024"})).record.origin==="foundry";
   const backup=await a.exportBackup();
   const add=IDBObjectStore.prototype.add;
   IDBObjectStore.prototype.add=function(...args:Parameters<typeof add>){if(this.name==="archive")throw Error("injected restore failure");return add.apply(this,args);};
   try{await a.restoreBackup(file(Array.from(backup)));checks.restoreRollback=false;}catch{checks.restoreRollback=(await a.list()).length===2&&JSON.stringify(await a.getSession(scope))===JSON.stringify(saved);}finally{IDBObjectStore.prototype.add=add;}
   await a.restoreBackup(file(Array.from(backup)));const restored=await b.getSession(scope);
   checks.restored=restored.hp.current===saved.hp.current&&restored.version>saved.version;
   try{await b.apply(scope,saved.version,{kind:"notes",text:"stale"});checks.staleRestore=false;}catch{checks.staleRestore=true;}
   a.close();b.close();const c=await openCharacterStore();try{checks.reopen=JSON.stringify(await c.getSession(scope))===JSON.stringify(restored);const r=await c.get(key);if(!r)throw Error("missing archive");await c.remove(key,r.digest);checks.delete=(await c.get(key))===undefined&&(await c.listSessions(key)).length===0;}finally{c.close();}
  }finally{a.close();b.close();}
  return checks;
 },{martial:bytes("martial"),foundry:bytes("foundry-14.371-dnd5e-6.1.2.synthetic")});
 expect(results).toEqual({imported:true,unchanged:true,original:true,virtual:true,partyVirtual:true,party:true,cas:true,isolated:true,rollback:true,foundry:true,restoreRollback:true,restored:true,staleRestore:true,reopen:true,delete:true});
});

test("G.1 actual reviewed Foundry revision persists independently and restores native/manual resources",async({page})=>{
 await page.goto("./");const checks=await page.evaluate(async raw=>{
 const load=(path:string)=>import(new URL(path,location.href).href);
 const {openCharacterStore}=await load("src/data/character-store.ts") as typeof import("../../src/data/character-store.ts");
 const {nativeBytes,resourceReviewDiagnostics}=await load("src/domain/character/importer.ts") as typeof import("../../src/domain/character/importer.ts");
 const {playerSheet}=await load("src/domain/character/player.ts") as typeof import("../../src/domain/character/player.ts");
 const {validatePlayerSheet}=await load("src/domain/live/validate.ts") as typeof import("../../src/domain/live/validate.ts");
 const actor=JSON.parse(new TextDecoder().decode(Uint8Array.from(raw)));actor.system.attributes.hp={max:null,value:23,temp:0};actor.system.attributes.movement={speeds:[],units:"ft"};actor.items.push({_id:"g1formula",name:"Synthetic feature",type:"feat",system:{uses:{max:"@prof",spent:1}}});
 const original=new TextEncoder().encode(JSON.stringify(actor)),file=(bytes:Uint8Array)=>new File([Uint8Array.from(bytes)],"character.json");
 const originalKey={id:"review-foundry",revision:"r1"},reviewedKey={...originalKey,revision:"r2"},scope={...reviewedKey,sessionId:"reviewed-session"};const a=await openCharacterStore();
 try{
 const record=(await a.importCharacter(file(original),{...originalKey,rules:"2024"})).record;
 if(!resourceReviewDiagnostics(record).some(d=>d.path.endsWith("/uses/max")))throw Error("Missing review diagnostic");
 const native=nativeBytes({...record.source,revision:"r2",overrides:{...record.source.overrides,hpMax:{value:40,reason:"Reviewed"},ac:{value:20,reason:"Reviewed"},initiative:{value:2,reason:"Reviewed"},speed:{value:30,reason:"Reviewed"}},resources:[...record.source.resources,{id:"reviewed-pool",name:"Private reviewed pool",max:4,current:3,kind:"custom",reset:"long",visibility:"private"}]});
 const fixed=(await a.importCharacter(file(native))).record,s=await a.openSession(scope),changed=await a.apply(scope,s.version,{kind:"hp",max:40,current:22,temp:0});
 const dto=validatePlayerSheet(playerSheet(fixed,changed)),backup=await a.exportBackup();await a.restoreBackup(file(backup));a.close();
 const b=await openCharacterStore();try{const saved=await b.getSession(scope),old=await b.get(originalKey);return {hp:saved.hp.current===22&&saved.hp.max===40&&saved.version>changed.version,original:JSON.stringify(Array.from(await b.exportOriginal(originalKey)))===JSON.stringify(Array.from(original))&&old?.source.hp.max===null,exported:JSON.stringify(Array.from(await b.exportCharacter(reviewedKey)))===JSON.stringify(Array.from(native)),pool:saved.resources.some(r=>r.id==="reviewed-pool"&&r.current===3&&r.max===4),public:dto.hp.current===22&&dto.ac===20&&!JSON.stringify(dto).includes("Private reviewed pool")};}finally{b.close();}
 }finally{a.close();}
 },bytes("foundry-14.371-dnd5e-6.1.2.synthetic"));expect(checks).toEqual({hp:true,original:true,exported:true,pool:true,public:true});
});

test("G.1 real persisted Character Engine 50 resource changes, unchanged source and exact CAS",async({page},info)=>{
 await page.goto("./");const result=await page.evaluate(async raw=>{
 const {openCharacterStore}=await import(new URL("src/data/character-store.ts",location.href).href) as typeof import("../../src/data/character-store.ts");
 const a=await openCharacterStore();const src=Uint8Array.from(raw),key={id:"brann",revision:"r1"},scope={...key,sessionId:"perf"},samples:number[]=[];
 try{const r=(await a.importCharacter(new File([src],"character.json"))).record;let state=await a.openSession(scope);const pool=state.resources.find(x=>x.max>0);if(!pool)throw Error("Missing test pool");for(let i=0;i<50;i++){const t=performance.now();state=await a.apply(scope,state.version,{kind:"resource",id:pool.id,current:i%2});samples.push(performance.now()-t);}
 return {p95:samples.sort((a,b)=>a-b)[47]!,persisted:JSON.stringify(await a.getSession(scope))===JSON.stringify(state),immutable:JSON.stringify((await a.get(key))?.source)===JSON.stringify(r.source)};
 }finally{a.close();}
 },bytes("martial"));console.log("DEV_C_STORE_PERF",info.project.name,JSON.stringify(result));expect(result.p95).toBeLessThanOrEqual(100);expect(result.persisted).toBe(true);expect(result.immutable).toBe(true);
});
