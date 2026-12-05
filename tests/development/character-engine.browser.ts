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
