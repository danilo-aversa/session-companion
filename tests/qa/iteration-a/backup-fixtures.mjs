import {createHash} from "node:crypto";
import {zip} from "./zip-fixtures.mjs";
import {key,start,next,packageBytes,packageCases} from "./adventure-fixtures.mjs";
export const hash=b=>createHash("sha256").update(b).digest("hex");
export const as64=b=>Buffer.from(b).toString("base64");
export function backupRecords(){
 return [{...key,bytes:packageBytes(),state:{position:next,bookmarks:[start,next]}},{...key,revision:"r2",bytes:packageBytes({revision:"r2",title:"The Clockwork Archive II"}),state:{position:start,bookmarks:[start]}}];
}
export function independentBackup(records=backupRecords(),mutate=()=>{}){
 const packages=records.map((record,i)=>({name:"packages/"+String(i).padStart(3,"0")+".scadventure",data:record.bytes}));
 const index={format:"session-companion-native-backup",schemaVersion:1,revisions:records.map((record,i)=>({id:record.id,revision:record.revision,digest:hash(record.bytes),path:packages[i].name,state:record.state}))};
 mutate(index,packages);
 return zip([...packages,{name:"backup.json",data:JSON.stringify(index)}]).bytes;
}
export function invalidBackups(){
 const records=backupRecords(),invalid=packageCases().find(x=>x.id==="bad-crc").bytes;
 const cases=[
 ["bad-index-version",(i)=>i.schemaVersion=2],
 ["bad-index-digest",(i)=>i.revisions[1].digest="0".repeat(64)],
 ["duplicate-revision",(i)=>Object.assign(i.revisions[1],key)],
 ["wrong-identity",(i)=>i.revisions[1].id="other"],
 ["missing-nested-package",(_i,p)=>p.pop()],
 ["unexpected-entry",(_i,p)=>p.push({name:"extra.txt",data:"extra"})],
 ["invalid-position",(i)=>i.revisions[1].state.position={chapterId:"vault",sectionId:"absent"}],
 ["duplicate-bookmark",(i)=>i.revisions[1].state.bookmarks=[start,start]],
 ["oversized-bookmarks",(i)=>i.revisions[1].state.bookmarks=Array.from({length:129},()=>start)],
 ["corrupt-nested-zip",(i,p)=>{p[1].data=invalid;i.revisions[1].digest=hash(invalid);}]
 ];
 return cases.map(([id,mutate])=>({id,bytes:independentBackup(records,mutate)}));
}
