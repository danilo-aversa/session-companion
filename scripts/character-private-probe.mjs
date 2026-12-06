/** Opt-in private fixture probe. Run locally, never in CI or on a production archive.
 * node scripts/character-private-probe.mjs /absolute/path/to/actor.json
 * Real character importer/store/backup/canonical reducer; temporary filesystem
 * adapter only. Does not exercise browser directory handles, network or Host.
 */
import assert from "node:assert/strict";
import {mkdtemp,readFile,writeFile,rename,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {openDirectoryCharacterStore} from "../src/data/directory-character-store.ts";
import {parseCharacterBackup} from "../src/data/character-store.ts";
import {sameDiskPreimage} from "../src/data/directory-repository.ts";
import {sameImmutableCharacter,characterSourceDigest} from "../src/domain/character/source-identity.ts";
import {makeSessionTransfer,parseSessionTransfer} from "../src/domain/character/session-transfer.ts";
import {createCanonicalBinding,prepareCanonicalMutation,verifyCanonicalSnapshot} from "../src/domain/character/canonical-live.ts";

if(process.argv.length!==3){console.error("Usage: node scripts/character-private-probe.mjs /path/to/actor.json");process.exit(2);}
const dir=await mkdtemp(join(tmpdir(),"sc-character-probe-"));
let phase="read private input";
const empty=()=>({generation:0,token:null,bytes:null,lastSave:null,recovered:false});
function repository(){
 let closed=false;
 const active=()=>{if(closed)throw Error("Probe repository closed");};
 const read=async key=>{
  active();if(key!=="characters")throw Error("Probe namespace rejected");
  try{const row=JSON.parse(await readFile(join(dir,"characters.json"),"utf8"));return {...row,bytes:new Uint8Array(Buffer.from(row.bytes,"base64"))};}
  catch(e){if(e.code==="ENOENT")return empty();throw e;}
 };
 return {name:"Private temporary fixture",read,async commit(key,expected,bytes){
  const before=await read(key);assert(sameDiskPreimage(before,expected),"Probe preimage conflict");
  const row={generation:before.generation+1,token:randomUUID(),lastSave:new Date().toISOString(),recovered:false,bytes:Buffer.from(bytes).toString("base64")};
  await writeFile(join(dir,"pending.json"),JSON.stringify(row),{mode:0o600});await rename(join(dir,"pending.json"),join(dir,"characters.json"));return read(key);
 },async recover(){throw Error("Probe has no recovery adapter");},close(){closed=true;}};
}
try{
 const original=await readFile(process.argv[2]),key={id:"private-probe",revision:"r1"},scope={...key,sessionId:"play"};
 let repo=repository(),store=await openDirectoryCharacterStore(repo);
 phase="production importer and archive write";
 const imported=await store.importCharacter(new Blob([original]),{...key,rules:"2024"});
 assert.equal(imported.status,"imported");
 assert.deepEqual(Buffer.from(await store.exportOriginal(key)),original);
 const record=imported.record;
 phase="production session mutations and stale CAS";
 let state=await store.openSession(scope);
 const stale=state.version;
 if(state.hp.max!==null&&state.hp.current!==null){state=await store.apply(scope,state.version,{kind:"hp",max:state.hp.max,current:Math.max(0,state.hp.current-1),temp:state.hp.temp});}
 else{state=await store.apply(scope,state.version,{kind:"notes",text:"Private probe"});}
 await assert.rejects(store.apply(scope,stale,{kind:"notes",text:"Stale probe"}));
 const pool=state.resources.find(r=>r.max>0);
 if(pool)state=await store.apply(scope,state.version,{kind:"resource",id:pool.id,current:pool.current===0?1:pool.current-1});
 phase="close and reopen from disk";
 store.close();repo.close();repo=repository();store=await openDirectoryCharacterStore(repo);
 const reopened=await store.get(key);assert(reopened&&sameImmutableCharacter(record,reopened));
 assert.deepEqual(await store.getSession(scope),state);
 phase="backup serialization and independent reimport";
 const backup=await parseCharacterBackup(await store.exportBackup());
 assert.equal(backup.records.length,1);assert(sameImmutableCharacter(backup.records[0],record));assert.deepEqual(backup.sessions,[state]);
 phase="canonical projection and state copy";
 const slot=randomUUID(),seed=createCanonicalBinding(reopened,state,slot);
 verifyCanonicalSnapshot(reopened,seed.binding,slot,seed.sheet);
 const visible=seed.sheet.resources.find(r=>r.max>0);
 let next=seed;
 if(visible)next=prepareCanonicalMutation(reopened,seed.binding,seed.sheet,{kind:"resource",characterId:slot,resourceId:visible.id,current:visible.current===0?1:visible.current-1},randomUUID());
 verifyCanonicalSnapshot(reopened,next.binding,slot,next.sheet);
 const transfer=await parseSessionTransfer(reopened,await makeSessionTransfer(reopened,next.binding.state));
 assert.equal(transfer.sourceDigest,await characterSourceDigest(reopened));
 const target={...key,sessionId:"restored"};
 const copied=await store.saveSessionCopy({target,expectedVersion:null,state:transfer.state,sourceDigest:transfer.sourceDigest});
 assert.deepEqual(copied.resources,transfer.state.resources);assert.deepEqual(copied.hp,transfer.state.hp);
 await assert.rejects(store.saveSessionCopy({target,expectedVersion:copied.version,state:transfer.state,sourceDigest:"0".repeat(64)}));
 phase="final disk reopen";
 store.close();repo.close();repo=repository();store=await openDirectoryCharacterStore(repo);
 assert.deepEqual(await store.getSession(target),copied);
 assert.deepEqual(await store.getSession(scope),state);
 store.close();repo.close();
 console.log("PASS: private actor import, original bytes, session CAS, disk reopen, backup reimport, canonical projection and explicit state copy (temporary adapter; no browser/Host claim).");
}catch{
 // Do not leak original actor data, diagnostic contents, local path or notes.
 console.error("FAIL: "+phase+"; inspect locally with the private fixture.");
 process.exitCode=1;
}finally{await rm(dir,{recursive:true,force:true});}
