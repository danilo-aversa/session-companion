// Exercise actual IndexedDB, no fake database. Test-only fault injection at the second add.
export async function storageScenario({moduleUrl, original, second}) {
  const {openLibrary} = await import(moduleUrl);
  const encode = adventures => JSON.stringify({schemaVersion:1,kind:"session-companion-backup",adventures});
  const equal = (actual,expected,label) => {if(JSON.stringify(actual)!==JSON.stringify(expected)) throw new Error(label+": unexpected state");};
  const reject = async (fn,label) => {let rejected=false;try{await fn();}catch{rejected=true;}if(!rejected)throw new Error(label+": expected rejection");};
  const passed=[];
  const mark = label => passed.push(label);
  let store=await openLibrary();
  try {
    equal(await store.list(),[],"fresh origin"); mark("fresh origin");
    await store.importManifest(JSON.stringify(original));
    equal(await store.get(original.id),original,"import/get"); mark("import/get");
    await reject(()=>store.importManifest(JSON.stringify({...original,title:"Replacement"})),"duplicate");
    equal(await store.list(),[original],"duplicate preserves original"); mark("duplicate preserves original");
    await reject(()=>store.importManifest("{"),"invalid import");
    equal(await store.list(),[original],"invalid import preserves original"); mark("invalid import preserves original");
    const saved=await store.exportBackup(); equal(JSON.parse(saved).adventures,[original],"export"); mark("export");
    store.close(); store=await openLibrary(); equal(await store.list(),[original],"reopen"); mark("reopen");
    await reject(()=>store.restoreBackup(encode([second,{...original,schemaVersion:2}])),"late invalid backup");
    equal(await store.list(),[original],"invalid restore preserves original"); mark("invalid restore preserves original");
    const add=IDBObjectStore.prototype.add; let writes=0;
    try {
      IDBObjectStore.prototype.add=function(...args){if(++writes===2)throw new DOMException("QA simulated quota failure","QuotaExceededError");return add.apply(this,args);};
      await reject(()=>store.restoreBackup(encode([second,original])),"injected quota failure");
      equal(writes,2,"injection reached second add");
    } finally {IDBObjectStore.prototype.add=add;}
    equal(await store.list(),[original],"transaction rollback after clear/first add"); mark("transaction rollback after clear/first add (injected)");
    await store.restoreBackup(encode([second])); equal(await store.list(),[second],"valid replacement"); mark("valid replacement");
    await store.remove(second.id); equal(await store.list(),[],"delete"); mark("delete");
    await store.restoreBackup(saved); equal(await store.list(),[original],"restore exported backup"); mark("restore exported backup");
    const attempts=await Promise.allSettled([store.importManifest(JSON.stringify(second)),store.importManifest(JSON.stringify(second))]);
    equal(attempts.map(x=>x.status).sort(),["fulfilled","rejected"],"concurrent duplicate"); mark("concurrent duplicate");
    return passed;
  } finally {store.close();}
}
