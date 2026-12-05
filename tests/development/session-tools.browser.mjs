import {test,expect} from "@playwright/test";
test("F actual IndexedDB concurrency, restart, backup and 50 manual commands",async({page},info)=>{
 await page.goto("./");const result=await page.evaluate(async()=>{
 const load=p=>import(new URL(p,document.baseURI).href);const {interactionExample}=await load("src/domain/session-tools/example.ts"),{validatePackageArchive}=await load("src/domain/adventure/package.ts"),{writeZip}=await load("src/domain/adventure/zip.ts"),{openSessionTools}=await load("src/data/session-tools.ts");
 const p=await validatePackageArchive(writeZip(interactionExample())),c={adventure:p.adventure,sourceDigest:p.digest,sessionId:"local"},timings=[],a=await openSessionTools(c,t=>timings.push(t)),b=await openSessionTools(c),other=await openSessionTools({...c,sessionId:"other"}),out={};
 try{const cmd={schemaVersion:1,requestId:"race",expectedVersion:0,action:{kind:"trigger",actionId:"prime",override:false}},race=await Promise.all([a.apply(cmd),b.apply({...cmd,requestId:"race2"})]);out.cas=race.some(x=>x.kind==="applied")&&race.some(x=>x.kind==="conflict");const winner=race[0].kind==="applied"?cmd:{...cmd,requestId:"race2"};out.duplicate=(await b.apply(winner)).kind==="duplicate";out.isolated=(await other.get()).version===0;
 let state=await a.get();timings.length=0;const samples=[];for(let i=0;i<50;i++){const start=performance.now();const r=await a.apply({schemaVersion:1,requestId:"clock-"+i,expectedVersion:state.version,action:{kind:"clock-step",id:"rising-water",delta:i%2?-1:1}});if(r.kind!=="applied")throw Error("Clock update failed");state=r.state;samples.push(performance.now()-start);}
 out.p95=samples.sort((a,b)=>a-b)[47];const phases=Object.fromEntries(Object.keys(timings[0]).map(k=>[k,timings.map(t=>t[k]).sort((a,b)=>a-b)[47]]));const backup=await a.exportBackup();a.close();const re=await openSessionTools(c);try{out.reopen=(await re.get()).version===state.version;const restored=await re.restoreBackup(new File([backup],"session.json"),state.version);out.restore=restored.version>state.version&&restored.values.pressure===1;out.stale=(await re.apply({schemaVersion:1,requestId:"stale",expectedVersion:state.version,action:{kind:"clock-reset",id:"rising-water"}})).kind==="conflict";}finally{re.close();}
 out.phases=phases;}finally{a.close();b.close();other.close();}return out;
 });const {phases,...checks}=result;console.log("DEV_F_PERF",info.project.name,result.p95,JSON.stringify(phases));expect(result.p95).toBeLessThanOrEqual(100);expect({...checks,p95:0}).toEqual({cas:true,duplicate:true,isolated:true,p95:0,reopen:true,restore:true,stale:true});
});

test("G.1 actual archive/reopen, changed state restore, exact scope and close fencing",async({page})=>{
 await page.goto("./");const result=await page.evaluate(async()=>{
 const load=p=>import(new URL(p,document.baseURI).href);const {interactionExample}=await load("src/domain/session-tools/example.ts"),{validatePackageArchive}=await load("src/domain/adventure/package.ts"),{writeZip}=await load("src/domain/adventure/zip.ts"),{openSessionTools}=await load("src/data/session-tools.ts");
 const p=await validatePackageArchive(writeZip(interactionExample())),c={adventure:p.adventure,sourceDigest:p.digest,sessionId:"lifecycle"},a=await openSessionTools(c),b=await openSessionTools(c),other=await openSessionTools({...c,sessionId:"other"}),wrong=await openSessionTools({...c,sourceDigest:"a".repeat(64),sessionId:"lifecycle"});const reject=async f=>{try{await f();return false;}catch{return true;}};
 try{let s=await a.get(),n=0;const apply=async action=>{const receipt=await a.apply({schemaVersion:1,requestId:"life-"+(++n),expectedVersion:s.version,action});if(receipt.kind!=="applied")throw Error("Expected apply");s=receipt.state;};
 await apply({kind:"clock-step",id:"rising-water",delta:2});await apply({kind:"journal-add",id:"journal",entryId:"note",text:"Synthetic private"});await apply({kind:"timer-start",id:"repair-timer"});await apply({kind:"handout-publish",handoutId:"bypass-card"});
 const original=s,bytes=await a.exportBackup(),file=()=>new File([bytes],"tools.json"),archived=await a.archive(s.version);
 const staleReopen=await reject(()=>b.reopen(original.version)),archivedReject=await reject(()=>b.apply({schemaVersion:1,requestId:"archived",expectedVersion:archived.version,action:{kind:"clock-reset",id:"rising-water"}}));
 const reopen=await b.reopen(archived.version);s=reopen;await apply({kind:"clock-reset",id:"rising-water"});await apply({kind:"journal-remove",id:"journal",entryId:"note"});
 const stale=await reject(()=>b.restoreBackup(file(),reopen.version)),foreign=await reject(()=>other.restoreBackup(file(),0)),digest=await reject(()=>wrong.restoreBackup(file(),s.version));
 const restored=await a.restoreBackup(file(),s.version),expected={...original,version:restored.version};const after=await b.get();
 const preserved=JSON.stringify(restored)===JSON.stringify(expected)&&JSON.stringify(after)===JSON.stringify(restored)&&restored.version>s.version;
 const oldVersion=await reject(()=>b.archive(s.version));const late=a.apply({schemaVersion:1,requestId:"closing",expectedVersion:restored.version,action:{kind:"clock-reset",id:"rising-water"}});a.close();const closed=await reject(()=>late);
 const fresh=await openSessionTools(c);try{return {staleReopen,archivedReject,stale,foreign,digest,preserved,oldVersion,closed,reloaded:JSON.stringify(await fresh.get())===JSON.stringify(restored),isolated:(await other.get()).version===0};}finally{fresh.close();}
 }finally{a.close();b.close();other.close();wrong.close();}
 });expect(result).toEqual({staleReopen:true,archivedReject:true,stale:true,foreign:true,digest:true,preserved:true,oldVersion:true,closed:true,reloaded:true,isolated:true});
});
