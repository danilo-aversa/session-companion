import {test,expect} from "@playwright/test";
import {scope,fullMap} from "./map-fixtures.mjs";
const url=(base,p)=>new URL(p,base).href;
test("B real IndexedDB CAS, failure rollback, immutable map fingerprint and session/revision scope",async({page,baseURL},info)=>{
 await page.goto(baseURL);
 const result=await page.evaluate(async({moduleUrl,source,scope})=>{
  const {openMapStateStore}=await import(moduleUrl);
  const a=await openMapStateStore(),b=await openMapStateStore();
  const eq=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
  const check=(v,m)=>{if(!v)throw Error(m);};
  const rejects=async(fn,code)=>{try{await fn();}catch(e){if(code)check(e.diagnostic?.code===code,"Wrong code "+e);return;}throw Error("Expected rejection "+code);};
  try{
   const initial=await a.get(scope,source);check(initial.blackout&&initial.revealed.length===0&&initial.version===0,"initial state");
   const race=await Promise.allSettled([a.apply(scope,source,0,{kind:"reveal",floorId:"lower",regionId:"hall"}),b.apply(scope,source,0,{kind:"select-floor",floorId:"upper"})]);
   check(race.filter(x=>x.status==="fulfilled").length===1,"CAS race winners");check(race.filter(x=>x.status==="rejected").length===1,"CAS race losers");
   check(race.find(x=>x.status==="rejected").reason.diagnostic?.code==="MAP_CONFLICT","CAS conflict diagnostic");
   let s=await a.get(scope,source);check(s.version===1&&eq(s,await b.get(scope,source)),"CAS shared state");
   s=await a.apply(scope,source,s.version,{kind:"reveal",floorId:"lower",regionId:"hall"});
   const old=s;
   const put=IDBObjectStore.prototype.put;let reached=false;
   IDBObjectStore.prototype.put=function(...args){if(this.name==="sessions"){reached=true;throw new DOMException("QA fault","QuotaExceededError");}return put.apply(this,args);};
   try{await rejects(()=>a.apply(scope,source,s.version,{kind:"reset"}));}finally{IDBObjectStore.prototype.put=put;}
   check(reached&&eq(await a.get(scope,source),old),"Failed transaction mutated state");
   const changed=structuredClone(source);changed.title="Different immutable source";
   await rejects(()=>a.get(scope,changed),"MAP_CONFLICT");
   for(const different of [{...scope,revision:"r2"},{...scope,sessionId:"qa-session-b"}]){
    const empty=await b.get(different,source);check(empty.version===0&&empty.revealed.length===0&&empty.blackout,"Scope leaked");
   }
   s=await a.apply(scope,source,s.version,{kind:"blackout",value:false});
   s=await a.apply(scope,source,s.version,{kind:"send",floorId:"lower",camera:null});
   return s;
  }finally{a.close();b.close();}
 },{moduleUrl:url(baseURL,"src/data/map-state.ts"),source:fullMap(),scope});
 await page.reload();
 const durable=await page.evaluate(async({moduleUrl,source,scope})=>{
  const {openMapStateStore}=await import(moduleUrl),s=await openMapStateStore();try{return await s.get(scope,source);}finally{s.close();}
 },{moduleUrl:url(baseURL,"src/data/map-state.ts"),source:fullMap(),scope});
 expect(durable).toEqual(result);expect(durable.revealed).toContain(JSON.stringify(["lower","hall"]));
 await info.attach("b-state-persistence.json",{body:JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,state:durable}),contentType:"application/json"});
});
