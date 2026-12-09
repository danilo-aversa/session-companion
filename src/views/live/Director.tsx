import { useContext,useEffect,useRef,useState,useSyncExternalStore,type ReactNode } from "react";
import {ChromeDrawer,ChromeDrawerGroup,clampDrawer} from "../../ui/ChromeDrawer";
import {useDMNavigationLock,useDMReaderAction} from "../../app/dm-navigation";
import {supportsPublishedImages} from "../session-tools/published-assets";
import { RemoteOwnerTools } from "../session-tools/RemoteTools";
import { type PartyMember } from "../session-tools/ToolPanels";
import type { Adventure,RevisionSummary } from "../../domain/adventure/contracts";
import {openNativeLibrary} from "../../data/native-library";
import {validatePackageBytes} from "../../domain/adventure/package";
import {LIVE_LIMITS,type GuestCapability,type Invite,type LiveAction,type LiveService,type Member,type OwnerSnapshot,type AdventureIdentity,type LiveRevisionReview} from "../../domain/live/contracts";
import { Button,IconButton,ChoiceField,ConfirmDialog,Status,Glyph,requestDownload } from "../../ui";
import { InviteSecret,LivePanel } from "../../ui/live/LivePrimitives";
import { exactLocalPackage,exactSessionPackage } from "./SessionSetup";
import {hostDirectory,type LanHostService} from "../../data/lan-service";
import {configuredSignaling} from "../../data/lan-signaling";
import {currentPlayMap,currentPlayTools,subscribePlayMap,PlayWorkspaceVisibility} from "../../app/play-navigation";
import {TableAdmissionPanel} from "./TableAdmissionPanel";
import type {ProjectionHandout} from "../../app/projection-channel";
import type {MarkPublication} from "../../ui/map/annotations";
import { DirectorProjection } from "./DirectorProjection";
import {navigateNative} from "../../app/native-router";
import type {ContextRef,ToolSession} from "../../domain/session-tools/contracts";
import type {PlayToolsIntent} from "../../app/play-navigation";
import type {DetailRequest,DetailPage} from "../../domain/character/detail-read";
import { SharedCharacterSheet,type SendAction } from "./SharedCharacterSheet";

const roles:readonly {value:GuestCapability;label:string}[]=[{value:"reader",label:"Reader · trusted DM device"},{value:"projection",label:"Projection"},{value:"player",label:"Player"}];
const roleLabel=(role:GuestCapability)=>roles.find(r=>r.value===role)?.label??role;
type Confirmation={title:string;description:string;label:string;action:LiveAction};
function MemberRow({member,snapshot,disabled,send,confirm,images,legacy}:{member:Member;legacy:boolean;snapshot:OwnerSnapshot;disabled:boolean;images:boolean;send:SendAction;confirm:(value:Confirmation)=>void}){
 const assigned=snapshot.characters.find(c=>c.assignedMemberId===member.id);
 const [selection,setSelection]=useState(assigned?.id??"");
 useEffect(()=>setSelection(assigned?.id??""),[assigned?.id]);
 return <li className="sc-d-member">
  <div className="sc-d-member-top"><Glyph name={member.capability==="reader"?"book":member.capability==="projection"?"screen":"users"}/><div className="sc-d-member-copy"><strong>{member.name}</strong><span className="sc-meta">{roleLabel(member.capability)}{assigned?" · "+assigned.sheet.name:""}{member.status!=="approved"?" · "+member.status:""}</span></div>
  {member.status==="pending"&&legacy?<div className="sc-actions"><Button icon="check" variant="primary" disabled={disabled} onClick={()=>confirm({title:"Approve "+member.name+"?",description:member.capability==="reader"?"This trusted device will receive the entire selected adventure, including private DM content.":member.capability==="projection"?"This device can receive explicitly published maps, clocks and "+(images?"text and image handouts.":"text handouts."):"This device can receive its assigned character and explicitly published clocks and "+(images?"text and image handouts.":"text handouts."),label:"Approve device",action:{kind:"approve",memberId:member.id}})}>Approve</Button><Button disabled={disabled} onClick={()=>confirm({title:"Deny pairing?",description:member.name+" will not receive session content.",label:"Deny request",action:{kind:"deny",memberId:member.id}})}>Deny</Button></div>
   :member.status==="approved"?<IconButton label={"Disconnect "+member.name} icon="close" variant="danger" disabled={disabled} onClick={()=>confirm({title:"Disconnect "+member.name+"?",description:"Previously viewed content cannot be recalled.",label:"Disconnect",action:{kind:"revoke",memberId:member.id}})}/>:null}</div>
  {legacy&&member.status==="approved"&&member.capability==="player"&&<div className="sc-d-inline-actions">
   <ChoiceField label={"Character for "+member.name} value={selection} disabled={disabled} options={[{value:"",label:"Unassigned"},...snapshot.characters.filter(c=>!c.assignedMemberId||c.assignedMemberId===member.id).map(c=>({value:c.id,label:c.sheet.name}))]} onChange={setSelection}/>
   <IconButton label="Apply assignment" icon="check" variant="primary" disabled={disabled||selection===(assigned?.id??"")} onClick={()=>void send({kind:"assign",memberId:member.id,characterId:selection||null})}/>
  </div>}
 </li>;
}
export function Director({service,snapshot,disabled,send,inviteLink,qrMatrix,refresh,loadCharacterDetail,onToolsOperationState,internetAvailable=true,sessionAlerts,onProjectionTarget,qrProjection=false,onQrProjection,onPublicMarks,onProjectHandout}:{onProjectHandout?:((handout:ProjectionHandout|null)=>void)|undefined;onPublicMarks?:((value:MarkPublication|null)=>void)|undefined;qrProjection?:boolean;onQrProjection?:((value:boolean)=>void)|undefined;service:LiveService;internetAvailable?:boolean;sessionAlerts?:ReactNode;onProjectionTarget?:((node:HTMLDivElement|null)=>void)|undefined;snapshot:OwnerSnapshot;disabled:boolean;send:SendAction;inviteLink:(invite:Invite)=>string;qrMatrix?:(link:string)=>Promise<readonly (readonly boolean[])[]>;refresh:()=>Promise<void>;loadCharacterDetail?:(slotId:string,request:DetailRequest)=>Promise<DetailPage>;onToolsOperationState?:(status:"idle"|"busy"|"unknown")=>void}){
 const [role,setRole]=useState<GuestCapability>("player"),[invite,setInvite]=useState<Invite|null>(null),[matrix,setMatrix]=useState<readonly (readonly boolean[])[]|undefined>();
 const [busy,setBusy]=useState(false),[confirming,setConfirming]=useState(false),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[confirmation,setConfirmation]=useState<(Confirmation&{version:number})|null>(null);
 const [adventure,setAdventure]=useState<Adventure|null>(null),[selected,setSelected]=useState("");
 const [removal,setRemoval]=useState<{slotId:string;name:string;version:number;identity:AdventureIdentity}|null>(null);
 const stateIdentity=snapshot.stateAdventure??snapshot.adventure;
 const [revisions,setRevisions]=useState<RevisionSummary[]>([]),[revisionChoice,setRevisionChoice]=useState(""),[revisionPlan,setRevisionPlan]=useState<LiveRevisionReview|null>(null);
 const revisionKey=(v:AdventureIdentity)=>JSON.stringify([v.id,v.revision,v.digest]);
 const chosenRevision=revisions.find(r=>revisionKey(r)===revisionChoice);
 const [initiativeTarget,setInitiativeTarget]=useState<HTMLDivElement|null>(null);
 const [view,setView]=useState<"participants"|"map"|"tools">("map");
 const [drawerWidth,setDrawerWidth]=useState(()=>{try{const n=Number(localStorage.getItem("sc-live-table-width"));return n>0&&Number.isFinite(n)?clampDrawer(n):350}catch{return 350}});
 useEffect(()=>{try{localStorage.setItem("sc-live-table-width",String(drawerWidth))}catch{/* display-only preference */}},[drawerWidth]);
 const [localMissing,setLocalMissing]=useState(false),[toolsStatus,setToolsStatus]=useState<"idle"|"busy"|"unknown">("idle");
 const [confirmedTools,setConfirmedTools]=useState<ToolSession|null>(null);
 const active=useRef(false),life=useRef(0),inviteGeneration=useRef(0);
 const legacy=service.transport!=="lan";
 const requestedMap=useSyncExternalStore(subscribePlayMap,currentPlayMap,()=>null);
 const requestedTools=useSyncExternalStore(subscribePlayMap,currentPlayTools,()=>null);
 const [mapToolsIntent,setMapToolsIntent]=useState<PlayToolsIntent|null>(null),toolTicket=useRef(0);
 const externalToolsIntent=requestedTools?.sessionId===snapshot.id?requestedTools:null;
 const toolsIntent=mapToolsIntent??externalToolsIntent;
 const visible=useContext(PlayWorkspaceVisibility);
 const mapIntent=requestedMap?.sessionId===snapshot.id?requestedMap:null;
 useEffect(()=>{if(mapIntent)setView("map")},[mapIntent]);
 useEffect(()=>{if(externalToolsIntent){setMapToolsIntent(null);setView("tools")}},[externalToolsIntent]);
 function openMapTools(context:ContextRef|undefined){setMapToolsIntent({sessionId:snapshot.id,context,ticket:++toolTicket.current});setView("tools");}
 function openReader(){const route=location.hash,identity=snapshot.adventure,token=life.current;void perform(async()=>{await exactLocalPackage(identity,hostDirectory(service));if(life.current===token&&location.hash===route)navigateNative({page:"reader",id:identity.id,revision:identity.revision});});}
 useDMReaderAction(visible&&service.localAuthority===true&&adventure&&!disabled?openReader:null);
 const pairingConfigured=service.transport!=="lan"||(()=>{try{return !!configuredSignaling()}catch{return false}})();
 const pairingAvailable=pairingConfigured&&internetAvailable&&!disabled&&snapshot.status==="active";
 const pairingCurrent=useRef(pairingAvailable);pairingCurrent.current=pairingAvailable;
 useDMNavigationLock(busy||confirming||!!confirmation||!!revisionPlan||!!removal||toolsStatus!=="idle");
 useEffect(()=>onToolsOperationState?.(toolsStatus),[onToolsOperationState,toolsStatus]);
 async function loadStateAdventure(){
  if(service.localAuthority===true&&snapshot.stateAdventure){
   const bytes=await (service as LanHostService).downloadStatePackage(snapshot.id,stateIdentity),pkg=await validatePackageBytes(bytes);
   if(pkg.digest!==stateIdentity.digest||pkg.bytes.length!==stateIdentity.bytes||pkg.adventure.manifest.id!==stateIdentity.id||pkg.adventure.manifest.revision!==stateIdentity.revision)throw Error("Original live state package differs");
   return pkg.adventure;
  }
  return (await exactSessionPackage(service,snapshot)).adventure;
 }
 // A checked narrative update deliberately keeps the same mounted map/tools
 // and their validated source. No reset of active floor, camera or annotations.
 useEffect(()=>{
  let alive=true;setAdventure(null);setLocalMissing(false);
  void loadStateAdventure().then(result=>{if(alive)setAdventure(result);}).catch(()=>{if(alive)setLocalMissing(true);});
  return()=>{alive=false;};
 },[service,snapshot.id,stateIdentity.digest,snapshot.packageReady]);
 useEffect(()=>{
  if(!visible||view!=="participants"||service.localAuthority!==true)return;
  let alive=true;setRevisions([]);setRevisionChoice("");
  void (async()=>{const store=await openNativeLibrary(hostDirectory(service));try{
   const rows=(await store.list()).filter(r=>r.id===snapshot.adventure.id&&r.revision!==snapshot.adventure.revision);
   // The Library normally retains the original; if it was explicitly removed,
   // its immutable live package still supports recovery/rollback.
   if(snapshot.stateAdventure&&stateIdentity.revision!==snapshot.adventure.revision&&!rows.some(r=>revisionKey(r)===revisionKey(stateIdentity)))rows.push({...stateIdentity,title:"Original live revision",summary:""});
   if(alive)setRevisions(rows);
  }finally{store.close()}})().catch(()=>{if(alive)setError("Revision history unavailable; reopen Library and retry.");});
  return()=>{alive=false};
 },[service,visible,view,snapshot.id,snapshot.adventure.digest]);
 async function revisionBytes(identity:AdventureIdentity){
  if(snapshot.stateAdventure&&revisionKey(identity)===revisionKey(stateIdentity))return (service as LanHostService).downloadStatePackage(snapshot.id,stateIdentity);
  return (await exactLocalPackage(identity,hostDirectory(service))).bytes;
 }
 function reviewAdventure(){
  if(!chosenRevision||locked)return;
  const target:AdventureIdentity={id:chosenRevision.id,revision:chosenRevision.revision,digest:chosenRevision.digest,bytes:chosenRevision.bytes};
  void perform(async()=>{try{const bytes=await revisionBytes(target);const plan=await (service as LanHostService).reviewRevision(snapshot.id,snapshot.version,snapshot.adventure,target,bytes);setRevisionPlan(plan);}catch(e){setError(e instanceof Error?e.message:"Revision review failed.");}});
 }
 function applyAdventure(){
  const plan=revisionPlan;if(!plan||disabled||toolsStatus!=="idle"||plan.expectedVersion!==snapshot.version)return;
  void perform(async()=>{try{
   const bytes=await revisionBytes(plan.target);
   await (service as LanHostService).migrateRevision(plan,bytes);
   setRevisionPlan(null);setRevisionChoice("");setNotice("Adventure revision updated. Live game state preserved.");await refresh();
  }catch(e){setRevisionPlan(null);setError(e instanceof Error?e.message:"Update not confirmed. Refresh before retrying.");await refresh();}});
 }
 useEffect(()=>{const token=++life.current;return()=>{if(life.current===token)life.current++;};},[snapshot.id]);
 useEffect(()=>{if(!invite)return;const remaining=Date.parse(invite.expiresAt)-Date.now();const timer=window.setTimeout(()=>{setInvite(null);setMatrix(undefined);},Math.max(0,remaining));return()=>window.clearTimeout(timer);},[invite]);
 useEffect(()=>{if(!pairingAvailable){inviteGeneration.current++;setInvite(null);setMatrix(undefined);}},[pairingAvailable]);
 async function perform(task:()=>Promise<void>){
  if(active.current||disabled||confirming)return;active.current=true;const token=life.current;setBusy(true);setError(null);setNotice(null);
  try{await task();}catch{if(life.current===token)setError("Operation could not be confirmed. Refresh the session before retrying.");}
  finally{active.current=false;if(life.current===token)setBusy(false);}
 }
 function generate(){if(!legacy||!pairingAvailable)return;void perform(async()=>{
  const epoch=++inviteGeneration.current,token=life.current;setInvite(null);setMatrix(undefined);
  const result=await service.invite(snapshot.id,role);
  const current=()=>epoch===inviteGeneration.current&&token===life.current&&pairingCurrent.current;
  if(!current())return;
  if(!Number.isFinite(Date.parse(result.expiresAt))||Date.parse(result.expiresAt)<=Date.now())throw Error("Expired invitation");
  const link=inviteLink(result);setInvite(result);
  if(qrMatrix){try{const next=await qrMatrix(link);if(current())setMatrix(next);}catch{if(current())setMatrix(undefined);}}
  if(current())await refresh();
 });}
 function addSavedParty(){void perform(async()=>{try{const {addBrowserSavedParty}=await import("../../data/browser-host");const result=await addBrowserSavedParty(service as LanHostService,snapshot);setNotice(result.added?`${result.added} saved characters added.`:"Saved characters are already in the live party.");await refresh();}catch(e){setError(e instanceof Error?e.message:"Party addition could not be confirmed.");await refresh();}});}
 function upload(){void perform(async()=>{const {bytes,adventure:local}=await exactLocalPackage(snapshot.adventure,hostDirectory(service));await service.uploadPackage(snapshot.id,bytes);setAdventure(local);setLocalMissing(false);await refresh();});}
 function exportSnapshot(){void perform(async()=>{const bytes=await service.exportBackup(snapshot.id);requestDownload(new Blob([Uint8Array.from(bytes).buffer],{type:"application/json"}),"session-companion-live-backup.json");setNotice("Download requested. Keep the exact adventure package separately.");});}
 function applyRemoval(){const reviewed=removal;if(!reviewed||active.current||disabled||toolsStatus!=="idle")return;
  if(reviewed.version!==snapshot.version){setRemoval(null);setError("Shared session changed. Review the party before removing the character.");return;}
  void perform(async()=>{try{await (service as LanHostService).removeCanonicalMember(snapshot.id,reviewed.version,reviewed.identity,reviewed.slotId);setSelected("");setNotice("Character removed from this live party. Current character state saved to the archive.");await refresh();}catch(e){setError(e instanceof Error?e.message:"Character removal could not be confirmed.");await refresh();}finally{setRemoval(null);}});
 }
 const toolsLocked=disabled||busy||confirming||!!revisionPlan||!!removal||snapshot.status!=="active";
 const locked=toolsLocked||toolsStatus!=="idle";
 const party:PartyMember[]=snapshot.characters.map(c=>({id:c.id,...(c.canonical===true&&service.transport==="lan"?{liveSlotId:c.id,liveVersion:snapshot.version,initiativeModifier:c.sheet.initiative}:{}),name:c.sheet.name,sessionId:snapshot.id,hp:c.sheet.hp,resources:c.sheet.resources,conditions:c.sheet.conditions,open:()=>{setSelected(c.id);setView("participants");}}));
 const partyProps={members:party,loading:busy,error:null,onRefresh:()=>void refresh()};
 function stageConfirmation(target:Confirmation){setConfirmation({...target,version:snapshot.version});}
 function confirmAction(){
  const target=confirmation;if(!target||confirming||disabled)return;
  if(target.version!==snapshot.version){setConfirmation(null);setError("Shared session changed. Review the current state before confirming again.");return;}
  setConfirming(true);
  void (async()=>{try{const ok=await send(target.action);if(ok&&["rotate-invites","end","approve","deny"].includes(target.action.kind)){setInvite(null);setMatrix(undefined);if(target.action.kind==="end"&&!legacy)location.hash="#/adventures";}}finally{setConfirming(false);setConfirmation(null);}})();
 }
 const leftActive=view==="map"?null:view==="tools"?"tools":"table";
 const drawerLocked=busy||confirming||!!confirmation||!!revisionPlan||!!removal||toolsStatus==="busy";
 return <ChromeDrawerGroup><div className="sc-d-shell sc-meridian-director">
  <DirectorProjection {...(service.transport==="lan"&&service.localAuthority===true&&(service as LanHostService).repository?{repository:(service as LanHostService).repository!}:{})} key={snapshot.id+":"+stateIdentity.digest} active={visible} intent={mapIntent} adventure={adventure} confirmedTools={confirmedTools} snapshot={snapshot} disabled={locked} send={send} onBack={()=>setView("participants")} backDisabled={drawerLocked} onProjectionTarget={onProjectionTarget} onPublicMarks={onPublicMarks} {...(service.localAuthority===true&&adventure?{onReader:openReader}:{})} onTools={openMapTools}/>
  <div className="sc-meridian-director-layer"><div className="sc-live-initiative-target" ref={setInitiativeTarget}/>
  <div className="sc-meridian-session-alerts">{sessionAlerts}
  {error&&<Status tone="error">{error}</Status>}{notice&&<span className="sc-visually-hidden" role="status">{notice}</span>}

  {snapshot.packageReady&&localMissing&&<Status tone="error">Could not open the approved adventure.<IconButton label="Retry adventure" icon="reset" disabled={locked} onClick={()=>void perform(async()=>{const result=await loadStateAdventure();setAdventure(result);setLocalMissing(false)})}/></Status>}
  {!snapshot.packageReady&&<Status><p>Adventure package not yet published.</p><Button icon="upload" disabled={locked||localMissing} onClick={upload}>{service.transport==="lan"?"Save exact adventure locally":"Upload exact adventure"}</Button>{localMissing&&<p>Import the matching revision into local Adventures first.</p>}</Status>}
  {toolsStatus==="unknown"&&view!=="tools"&&<Status tone="error"><p>An unresolved shared tools request is retained. Resolve it before issuing more changes.</p><IconButton label="Resolve session tools request" icon="reference" onClick={()=>setView("tools")}/></Status>}
  </div>
  <ChromeDrawer side="left" active={leftActive} tabs={[{id:"table",label:"Table",icon:"users",disabled:drawerLocked},{id:"tools",label:"Session tools",icon:"list",disabled:drawerLocked}]} onSelect={id=>setView(id==="tools"?"tools":"participants")} onClose={()=>setView("map")} closeDisabled={drawerLocked} title={snapshot.title} width={drawerWidth} onWidth={setDrawerWidth}
   actions={<>{service.localAuthority===true&&adventure&&<IconButton label="Open adventure Reader" icon="book" disabled={locked} onClick={openReader}/>} {legacy&&<IconButton label="Export session" icon="download" disabled={locked} onClick={exportSnapshot}/>}</>}>
  {leftActive==="table"&&<div className="sc-v18-table">
   {service.localAuthority===true&&snapshot.packageReady&&<section className="sc-d-stack"><div className="sc-v18-section-title"><h3>Adventure revision</h3><span className="sc-meta">{snapshot.adventure.revision}</span></div>
    {revisions.length>0?<><ChoiceField label="Saved revision" value={revisionChoice} disabled={locked||!!confirmation} options={[{value:"",label:"Select a revision"},...revisions.map(r=>({value:revisionKey(r),label:r.title==="Original live revision"?r.revision+" (saved live package)":r.revision}))]} onChange={setRevisionChoice}/><Button icon="reset" disabled={locked||!!confirmation||!chosenRevision} onClick={reviewAdventure}>Review revision change</Button></>:<p className="sc-meta">Import another revision in Library to update this session.</p>}
   </section>}
   <div className="sc-v18-section-title"><h3>Party</h3><span className="sc-meta">{snapshot.characters.length} characters</span>{service.localAuthority===true&&<IconButton label="Add saved campaign party to this session" icon="plus" disabled={locked||!snapshot.packageReady||snapshot.characters.length>=LIVE_LIMITS.characters} onClick={addSavedParty}/>}</div>
   {!snapshot.characters.length&&<p className="sc-meta">No shared characters.{service.localAuthority===true?" Save a party in Library, then use Add saved campaign party.":""}</p>}
   {snapshot.characters.map(c=>{const hp=c.sheet.hp,expanded=selected===c.id,member=snapshot.members.find(m=>m.id===c.assignedMemberId&&m.status==="approved"),valid=hp.current!==null&&hp.max!==null&&hp.max>0,percent=valid?Math.max(0,Math.min(100,hp.current!/hp.max!*100)):0;return <section className="sc-v18-table-member" key={c.id}>
    <button className="sc-v18-member-head" type="button" aria-expanded={expanded} onClick={()=>setSelected(old=>old===c.id?"":c.id)}><span className="sc-v18-avatar">{c.sheet.name.slice(0,1).toUpperCase()}</span><span className="sc-v18-member-info"><strong>{c.sheet.name}</strong><span className="sc-meta">{c.sheet.level===null?"Level unavailable":"Level "+c.sheet.level}</span><span className="sc-v18-member-bar" aria-hidden="true"><i style={{width:percent+"%"}}/></span></span><span className="sc-v18-member-status"><span>{hp.current??"—"}/{hp.max??"—"}</span><span className="sc-meta">{member?"Assigned":"Unassigned"}</span></span><Glyph name="next"/></button>
    {expanded&&<div className="sc-v18-member-detail"><div className="sc-v18-member-quick"><span className="sc-meta">{member?member.name:"No device assigned"}</span><div className="sc-actions"><IconButton label={"Decrease "+c.sheet.name+" HP"} icon="minus" disabled={locked||!valid||hp.current!<=0} onClick={()=>void send({kind:"hp",characterId:c.id,current:Math.max(0,hp.current!-1),temp:hp.temp})}/><IconButton label={"Increase "+c.sheet.name+" HP"} icon="plus" disabled={locked||!valid||hp.current!>=hp.max!} onClick={()=>void send({kind:"hp",characterId:c.id,current:Math.min(hp.max!,hp.current!+1),temp:hp.temp})}/>{service.localAuthority===true&&c.canonical===true&&<IconButton label={"Remove "+c.sheet.name+" from live party"} icon="trash" variant="danger" disabled={locked||!!confirmation} onClick={()=>setRemoval({slotId:c.id,name:c.sheet.name,version:snapshot.version,identity:structuredClone(snapshot.adventure)})}/>}</div></div><details className="sc-meridian-full-sheet"><summary>Character sheet</summary><SharedCharacterSheet embedded key={c.id} characterId={c.id} sheet={c.sheet} disabled={locked} send={send} {...(c.canonical===true&&service.transport==="lan"?{sendSheetAction:send,...(loadCharacterDetail?{loadDetail:(request:DetailRequest)=>loadCharacterDetail(c.id,request)}:{})}:{})}/></details></div>}
   </section>})}
   <div className="sc-v18-section-title sc-v18-other-devices"><h3>Other devices</h3><IconButton label="Refresh table" icon="reset" disabled={drawerLocked} onClick={()=>void refresh()}/></div><ul className="sc-d-member-list">{snapshot.members.filter(member=>legacy||member.status==="approved").map(member=><MemberRow key={member.id} legacy={legacy} images={supportsPublishedImages(service)} member={member} snapshot={snapshot} disabled={locked} send={send} confirm={stageConfirmation}/>)}</ul>{!snapshot.members.some(m=>legacy||m.status==="approved")&&<p className="sc-meta">No devices connected</p>}
   <details className="sc-meridian-pairing"><summary>Pair a device</summary><div className="sc-d-stack">{legacy?<LivePanel title="Pair a device" action={<IconButton label="Rotate invitations" icon="reset" disabled={locked} onClick={()=>stageConfirmation({title:"Rotate invitations?",description:"Existing unused invitations will expire.",label:"Rotate invitations",action:{kind:"rotate-invites"}})}/>}>
    <ChoiceField label="Device role" value={role} disabled={locked} options={roles} onChange={value=>setRole(value as GuestCapability)}/>
    {!pairingConfigured?<Status tone="error">Pairing service unavailable</Status>:!internetAvailable?<Status>Offline · pairing unavailable</Status>:null}
    <IconButton label="Create invitation" variant="primary" icon="plus" disabled={locked||!pairingAvailable} onClick={generate}/>
    {invite&&pairingAvailable&&<InviteSecret key={invite.id} code={invite.code} link={inviteLink(invite)} expiresAt={new Date(invite.expiresAt).toLocaleTimeString()} {...(matrix?{matrix}:{})}/>}
   </LivePanel>:<TableAdmissionPanel projected={qrProjection} onProject={onQrProjection} sessionId={snapshot.id} active={snapshot.status==="active"} online={internetAvailable} disabled={locked} onRotate={()=>stageConfirmation({title:"Replace table QR?",description:"The previous QR will stop accepting devices.",label:"Replace QR",action:{kind:"rotate-invites"}})}/>}</div></details>
  </div>}
  {/* Keep pending F command receipts and utility selection across Director tabs. */}
  <div className="sc-d-stack" hidden={view!=="tools"} style={view!=="tools"?{display:"none"}:undefined}>{!snapshot.packageReady?<Status>Upload the exact adventure before opening shared tools.</Status>:adventure?<RemoteOwnerTools key={snapshot.id+":"+stateIdentity.digest} service={service} adventure={adventure} sourceDigest={stateIdentity.digest} sessionId={snapshot.id} disabled={toolsLocked||!visible} initiativeTarget={initiativeTarget} onProjectHandout={onProjectHandout} party={partyProps} intent={toolsIntent} onOperationState={setToolsStatus} onConfirmedState={(adventure.interactions?.bridgeBindings?.length||adventure.interactions?.mapBindings?.length)?setConfirmedTools:undefined}/>:<Status>Import the exact approved adventure on this Director device to use shared tools.</Status>}</div>
  {view==="tools"&&<div className="sc-meridian-end-session"><Button icon="close" variant="danger" disabled={locked} onClick={()=>stageConfirmation({title:"End session?",description:"Disconnect all devices?",label:"End session",action:{kind:"end"}})}>End session</Button></div>}
  </ChromeDrawer>
  </div>
  {revisionPlan&&<ConfirmDialog title="Change live adventure revision?" confirmLabel="Apply revision" pending={busy} confirmDisabled={disabled||toolsStatus!=="idle"||revisionPlan.expectedVersion!==snapshot.version} onCancel={()=>setRevisionPlan(null)} onConfirm={applyAdventure}>
   <p>{revisionPlan.source.revision} → {revisionPlan.target.revision}</p><p>Compatibility verified. Character values, assignments, initiative, tools, map drafts and published state remain unchanged. Trusted Reader devices reconnect to the selected revision. To roll back, review an earlier revision using the same operation.</p>
   {revisionPlan.expectedVersion!==snapshot.version&&<p>Live state changed. Cancel and review again.</p>}
  </ConfirmDialog>}
  {removal&&<ConfirmDialog title="Remove character from live party?" confirmLabel="Remove from party" pending={busy} confirmDisabled={disabled||toolsStatus!=="idle"||removal.version!==snapshot.version} onCancel={()=>setRemoval(null)} onConfirm={applyRemoval}><p>{removal.name}</p><p>The current character state is saved in Characters before removal. Other characters, devices and session progress are kept. Remove any linked initiative entry first. The saved Library party is not changed.</p>{removal.version!==snapshot.version&&<p>Shared state changed. Cancel and review again.</p>}</ConfirmDialog>}
  {confirmation&&<ConfirmDialog title={confirmation.title} confirmLabel={confirmation.label} pending={confirming} confirmDisabled={locked||confirmation.version!==snapshot.version} onCancel={()=>setConfirmation(null)} onConfirm={confirmAction}><p>{confirmation.description}</p>{!confirming&&confirmation.version!==snapshot.version&&<p>Shared state changed. Cancel and review the current state.</p>}</ConfirmDialog>}
 </div></ChromeDrawerGroup>;
}
