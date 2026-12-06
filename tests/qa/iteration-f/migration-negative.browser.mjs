// Targeted regression, real browser IndexedDB and OPFS destination. This
// isolates validation of a synthetic externally edited legacy row; it does not
// qualify the native OS folder picker or physical disk.
import {test,expect} from "@playwright/test";
import {towerBytes} from "./multifloor-fixture.mjs";
test("G1 aggregate migration rejects mismatched legacy map key without publishing default state",async({page})=>{
 await page.goto("./?storage=browser-diagnostic#/adventures");
 const result=await page.evaluate(async raw=>{
  const load=x=>import(new URL(x,document.baseURI).href);
  const {validatePackageArchive}=await load("src/domain/adventure/package.ts");
  const {openNativeLibrary}=await load("src/data/native-library.ts");
  const {openMapStateStore}=await load("src/data/map-state.ts");
  const {scopeKey}=await load("src/domain/map/contracts.ts");
  const {migrateLegacyBrowserDataToFolder}=await load("src/data/directory-migration.ts");
  const pkg=await validatePackageArchive(new Uint8Array(raw)),a=pkg.adventure,map=a.maps[0];
  const scope={id:a.manifest.id,revision:a.manifest.revision,mapId:map.id,sessionId:"qa-external-edit"};
  const library=await openNativeLibrary();
  try{await library.importPackage(new File([pkg.bytes],"synthetic-legacy.scadventure"));}finally{library.close();}
  const maps=await openMapStateStore();
  try{const before=await maps.get(scope,map);const after=await maps.apply(scope,map,before.version,{kind:"reveal",floorId:"loft",regionId:"signal-room"});if(after.revealed.length!==1)throw Error("Fixture reveal not persisted");}finally{maps.close();}
  const db=await new Promise((resolve,reject)=>{const req=indexedDB.open("session-companion-map-state",1);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  const readRows=()=>new Promise((resolve,reject)=>{const tx=db.transaction("sessions","readonly"),req=tx.objectStore("sessions").getAll();tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error);});
  try{
   const [original]=await readRows();if(!original||original.key!==scopeKey(scope)||original.state.revealed.length!==1)throw Error("Unexpected legacy fixture");
   const wrongKey=scopeKey({...scope,sessionId:"qa-different-key"});
   await new Promise((resolve,reject)=>{const tx=db.transaction("sessions","readwrite"),store=tx.objectStore("sessions");store.delete(original.key);store.put({...original,key:wrongKey});tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
   const before=JSON.stringify(await readRows()),root=await navigator.storage.getDirectory(),destination=await root.getDirectoryHandle("qa-migration-mismatched-key",{create:true});
   let rejected=false;try{await migrateLegacyBrowserDataToFolder(destination);}catch{rejected=true;}
   let published=false;
   try{const app=await destination.getDirectoryHandle("SessionCompanion-v1");await app.getFileHandle("repository.json");published=true;}catch(e){if(e.name!=="NotFoundError")throw e;}
   return {rejected,published,legacyUnchanged:before===JSON.stringify(await readRows())};
  }finally{db.close();}
 },Array.from(towerBytes()));
 expect(result).toEqual({rejected:true,published:false,legacyUnchanged:true});
});
