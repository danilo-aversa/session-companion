import {openLanAuthority,type LanAuthority} from "../../src/data/lan-authority";
import {openDirectoryRepository} from "../../src/data/directory-repository";
import {openCharacterStore} from "../../src/data/character-store";
import {interactionExample} from "../../src/domain/session-tools/example";
import {digestBytes,writeZip} from "../../src/domain/adventure/zip";
import {validatePackageArchive} from "../../src/domain/adventure/package";
import {initialCharacterSession} from "../../src/domain/character/session";
import type {CanonicalSeedMember} from "../../src/domain/character/canonical-live";
import type {GuestCapability,LiveAction,LiveCommand,OwnerSnapshot,PlayerSnapshot} from "../../src/domain/live/contracts";
import {planVitalEdit,matchesVitalEdit,optimisticVitals,replayVitalEdits,type VitalEdit} from "../../src/views/live/optimistic-vitals";
function ensure(condition:unknown,message:string):asserts condition{if(!condition)throw Error(message);}
const enc=new TextEncoder();
/** Actual durable browser authority, not a relay simulator. Transport and
 * physical device acceptance remain separate from this regression. */
export async function exerciseCanonicalTable(raw:unknown){
 const root=await navigator.storage.getDirectory();
 let repo=await openDirectoryRepository(root,true),authority:LanAuthority|undefined;
 const durations:number[]=[],markers=["ONLY_PLAYER_ALPHA","ONLY_PLAYER_BRAVO","ONLY_PLAYER_CHARLIE"];
 let changes=0,checks=0;
 try{
  const members:CanonicalSeedMember[]=[];
  const archive=await openCharacterStore(repo);
  try{
   for(let i=0;i<3;i++){
    const source=JSON.parse(JSON.stringify(raw));source.name="QA canonical player "+i;
    source.system.details={...source.system.details,biography:{value:"<p>"+markers[i]+"</p>"}};
    const {record}=await archive.importCharacter(new File([JSON.stringify(source)],"actor-"+i+".json"),{id:"qa-table-"+i,revision:"r1",rules:"2024"});
    const state=initialCharacterSession(record,{id:record.source.id,revision:record.source.revision,sessionId:"qa-table-source"});
    members.push({record,state,sourceSession:false});
   }
  }finally{archive.close();}
  const pkg=await validatePackageArchive(writeZip(interactionExample())),manifest=pkg.adventure.manifest;
  const adventure={id:manifest.id,revision:manifest.revision,digest:pkg.digest,bytes:pkg.bytes.length};
  authority=await openLanAuthority(repo);
  const started=await authority.createCanonicalWithPackage({title:"QA durable three-player table",adventure},members,pkg.bytes),sid=started.id;
  const roles:GuestCapability[]=["player","player","player","reader","projection"];
  const actors=await Promise.all(roles.map(async(role,i)=>{const id=crypto.randomUUID(),secret=crypto.randomUUID()+crypto.randomUUID();return {role,id,secret,hash:await digestBytes(enc.encode(secret)),name:"QA "+role+" "+i};}));
  const owner=()=>authority!.snapshot(authority!.uid,sid).then(result=>{ensure(result.kind==="snapshot"&&result.snapshot.capability==="owner","Owner snapshot missing");return result.snapshot as OwnerSnapshot;});
  const player=async(i:number)=>{const result=await authority!.snapshot(actors[i]!.id,sid);ensure(result.kind==="snapshot"&&result.snapshot.capability==="player"&&result.snapshot.character,"Assigned player snapshot missing");return result.snapshot as PlayerSnapshot;};
  const command=(view:PlayerSnapshot,action:LiveAction,requestId=crypto.randomUUID()):LiveCommand=>({schemaVersion:1,sessionId:sid,requestId,expectedVersion:view.version,action,writeScope:"assigned-canonical"});
  async function denied(fn:()=>Promise<unknown>){let rejected=false;try{await fn();}catch{rejected=true;}ensure(rejected,"Unauthorized reference unexpectedly returned");checks++;}
  for(const a of actors){const generation=await authority.tableGeneration(sid);const joined=await authority.admit(sid,a.id,a.name,a.role,Date.now()+60000,{newMemberId:a.id,resumeHash:a.hash,generation});ensure(joined.status==="approved","Admission failed");}
  for(let i=0;i<3;i++)await authority.claimCharacter(sid,actors[i]!.id,started.characters[i]!.id);
  for(let i=0;i<3;i++){
   const snap=await player(i),id=snap.character!.id;
   ensure(snap.character!.sheet.name==="QA canonical player "+i,"Player assignment crossed");
   for(const marker of markers)ensure(!JSON.stringify(snap).includes(marker),"Personal biography in periodic snapshot");
   const request={target:"section",id:"biography",part:"description",offset:0};
   const bio=await authority.detail(actors[i]!.id,sid,id,request);
   ensure(bio.description===markers[i],"Assigned biography did not match");
   await denied(()=>authority!.detail(actors[(i+1)%3]!.id,sid,id,request));
   await denied(()=>authority!.detail(actors[3]!.id,sid,id,request));
   await denied(()=>authority!.detail(actors[4]!.id,sid,id,request));
   checks++;
  }
  const read=await authority.snapshot(actors[3]!.id,sid),projection=await authority.snapshot(actors[4]!.id,sid);
  ensure(read.kind==="snapshot"&&read.snapshot.capability==="reader"&&!("characters" in read.snapshot),"Reader projection leaked characters");
  ensure(projection.kind==="snapshot"&&projection.snapshot.capability==="projection"&&!("characters" in projection.snapshot),"Projection leaked characters");
  ensure(await digestBytes(await authority.download(actors[3]!.id,sid,adventure))===pkg.digest,"Reader package differs");
  await denied(()=>authority!.download(actors[0]!.id,sid,adventure));await denied(()=>authority!.download(actors[4]!.id,sid,adventure));checks+=3;
  // Nine rounds, three disjoint canonical slots. Each round starts with a
  // shared live version; the real authority must preserve all three writes.
  let retained:{actor:string;envelope:LiveCommand;version:number}|undefined;
  const makeAction=(round:number,snapshot:PlayerSnapshot):LiveAction=>{
   const {id:characterId,sheet}=snapshot.character!;
   switch(round){
    case 0:return {kind:"hp",characterId,current:sheet.hp.current!-1,temp:sheet.hp.temp};
    case 1:{const slot=sheet.resources.find(r=>r.kind==="slot"&&r.current>0);ensure(slot,"No slot fixture");return {kind:"resource",characterId,resourceId:slot.id,current:slot.current-1};}
    case 2:return {kind:"condition",characterId,name:"Prone",active:true};
    case 3:return {kind:"play",characterId,action:{kind:"inspiration",value:true}};
    case 4:return {kind:"play",characterId,action:{kind:"coin",coin:"gp",value:17}};
    case 5:return {kind:"condition",characterId,name:"Prone",active:false};
    case 6:return {kind:"rest",characterId,rest:"short",confirmed:true};
    case 7:return {kind:"rest",characterId,rest:"long",confirmed:true};
    default:return {kind:"hp",characterId,current:sheet.hp.current!-2,temp:0};
   }
  };
  for(let round=0;round<9;round++){
   const before=await Promise.all([0,1,2].map(player));
   ensure(new Set(before.map(s=>s.version)).size===1,"Round did not share confirmed version");
   const attempts=before.map((s,i)=>{const action=makeAction(round,s),edit=planVitalEdit(s,action);ensure(edit,"Optimistic action invalid: "+round+"/"+i);return {actor:actors[i]!.id,edit,envelope:command(s,action)};});
   const results=await Promise.all(attempts.map(async a=>{const started=performance.now(),reply=await authority!.commandWithView(a.actor,a.envelope);durations.push(performance.now()-started);return reply;}));
   for(let i=0;i<3;i++){
    const result=results[i]!,attempt=attempts[i]!;
    ensure(result.receipt.kind==="applied","Disjoint write rejected: "+round+"/"+i+" "+result.receipt.kind);
    ensure(result.view?.kind==="snapshot"&&matchesVitalEdit(result.view.snapshot,attempt.edit,"after"),"Canonical receipt differs from preview: "+round+"/"+i);
    ensure(replayVitalEdits(result.view.snapshot,[attempt.edit]).complete,"Confirmed overlay replay failed");
    changes++;checks++;
    if(round===8&&i===0)retained={actor:attempt.actor,envelope:attempt.envelope,version:result.receipt.version};
   }
   if(round===0){
    const stale=command(before[0]!,{kind:"hp",characterId:before[0]!.character!.id,current:1,temp:0});
    ensure((await authority.command(actors[0]!.id,stale)).kind==="conflict","Same-slot stale write accepted");
    ensure((await authority.command(actors[1]!.id,stale)).kind==="denied","Cross-player write accepted");
    ensure((await authority.command(actors[3]!.id,stale)).kind==="denied","Reader write accepted");
    ensure((await authority.command(actors[4]!.id,stale)).kind==="denied","Projection write accepted");checks+=4;
   }
  }
  // Three locally queued edits, with another player's independent commit
  // interleaved before the second one drains. The authority must converge to
  // exactly the optimistic mutable preimages, not replay stale absolute values.
  const queueBase=await player(0),otherBase=await player(1),queued:VitalEdit[]=[];
  const hp=queueBase.character!.sheet.hp,slot=queueBase.character!.sheet.resources.find(r=>r.kind==="slot"&&r.current>0);ensure(slot,"Queue slot missing");
  const actions:LiveAction[]=[{kind:"hp",characterId:queueBase.character!.id,current:hp.current!-1,temp:hp.temp},{kind:"resource",characterId:queueBase.character!.id,resourceId:slot.id,current:slot.current-1},{kind:"condition",characterId:queueBase.character!.id,name:"Prone",active:true}];
  for(const action of actions){const edit=planVitalEdit(optimisticVitals(queueBase,queued),action);ensure(edit,"Queue edit invalid");queued.push(edit);}
  let observed=queueBase;
  for(let i=0;i<queued.length;i++){
   const edit=queued[i]!;ensure(matchesVitalEdit(observed,edit),"Queued preimage mismatch");
   const envelope=command(observed,edit.action),began=performance.now();
   const reply=await authority.commandWithView(actors[0]!.id,envelope);durations.push(performance.now()-began);
   ensure(reply.receipt.kind==="applied"&&reply.view?.kind==="snapshot"&&reply.view.snapshot.capability==="player","Queued write rejected");
   observed=reply.view.snapshot;ensure(matchesVitalEdit(observed,edit,"after"),"Queued receipt mismatch");
   ensure(replayVitalEdits(observed,queued.slice(i)).complete,"Queued replay did not converge");changes++;checks++;
   retained={actor:actors[0]!.id,envelope,version:reply.receipt.version};
   if(i===0){const otherAction:LiveAction={kind:"hp",characterId:otherBase.character!.id,current:otherBase.character!.sheet.hp.current!-1,temp:0};
    const independent=await authority.command(actors[1]!.id,command(otherBase,otherAction));ensure(independent.kind==="applied","Interleaved independent player blocked");changes++;checks++;
   }
  }
  const afterRounds=await owner();
  const base=await player(0),prepared=planVitalEdit(base,{kind:"hp",characterId:base.character!.id,current:3,temp:0});ensure(prepared,"Queue fixture missing");
  const ownerAction:LiveCommand={schemaVersion:1,sessionId:sid,requestId:crypto.randomUUID(),expectedVersion:afterRounds.version,action:{kind:"blackout"}};
  ensure((await authority.command(authority.uid,ownerAction)).kind==="applied","Global fence update failed");
  ensure((await authority.command(actors[0]!.id,command(base,prepared.action))).kind==="conflict","Old scoped write crossed global fence");
  const current=await owner();
  ensure(current.characters.every((slot,i)=>slot.sheet.hp.current===afterRounds.characters[i]!.sheet.hp.current),"Rejected edit changed HP");checks+=3;
  ensure(retained,"Receipt fixture missing");
  // Deliberately discard the first acknowledgement; reopen the same actual
  // browser directory and resolve only the original request identity.
  await authority.shutdown();authority=undefined;repo.close();repo=await openDirectoryRepository(root);authority=await openLanAuthority(repo);
  const resumed=await authority.resume(sid);
  ensure(JSON.stringify(resumed.characters)===JSON.stringify(current.characters),"Durable character state changed after reopening");
  for(const a of actors){ensure(await authority.checkTableResume(sid,a.id,a.role,a.secret)==="approved","Authorized device resume failed");}
  ensure(await authority.checkTableResume(sid,actors[0]!.id,"player","wrong-secret")==="denied","Wrong resume secret accepted");
  const duplicate=await authority.commandWithView(retained.actor,retained.envelope);
  ensure(duplicate.receipt.kind==="duplicate"&&duplicate.receipt.version===retained.version,"Exact durable receipt did not recover");
  ensure((await authority.command(retained.actor,{...retained.envelope,action:{kind:"hp",characterId:base.character!.id,current:1,temp:0}})).kind==="invalid","Changed replay accepted");
  ensure((await owner()).version===resumed.version,"Duplicate receipt mutated session");checks+=9;
  const revoke:LiveCommand={schemaVersion:1,sessionId:sid,requestId:crypto.randomUUID(),expectedVersion:resumed.version,action:{kind:"revoke",memberId:actors[0]!.id}};
  ensure((await authority.command(authority.uid,revoke)).kind==="applied","Revoke failed");
  ensure((await authority.snapshot(actors[0]!.id,sid)).kind==="denied","Revoked player retained snapshot access");
  await denied(()=>authority!.detail(actors[0]!.id,sid,base.character!.id,{target:"section",id:"biography",part:"description",offset:0}));
  ensure((await authority.command(actors[0]!.id,retained.envelope)).kind==="denied","Revoked player recovered a receipt");checks+=3;
  const archiveAfter=await openCharacterStore(repo);
  try{for(const m of members){const record=await archiveAfter.get({id:m.record.source.id,revision:m.record.source.revision});ensure(record?.digest===m.record.digest&&record.source.hp.current===m.record.source.hp.current,"Live mutation changed original archive");checks++;}}finally{archiveAfter.close();}
  const sorted=[...durations].sort((a,b)=>a-b);
  return {changes,checks,players:3,readers:1,projections:1,durableRestart:true,p95LocalMs:Math.round(sorted[Math.ceil(sorted.length*.95)-1]??0),maxLocalMs:Math.round(sorted.at(-1)??0)};
 }finally{await authority?.shutdown();repo.close();}
}
