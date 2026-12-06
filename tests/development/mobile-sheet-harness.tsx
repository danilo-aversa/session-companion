import {createRoot} from "react-dom/client";
import {useState,useRef} from "react";
import {SharedCharacterSheet} from "../../src/views/live/SharedCharacterSheet";
import {importCharacterBytes} from "../../src/domain/character/importer";
import {initialCharacterSession} from "../../src/domain/character/session";
import {createCanonicalBinding} from "../../src/domain/character/canonical-live";
import {readAssignedDetailPage,type DetailRequest} from "../../src/domain/character/detail-read";
import type {LiveAction,PlayerSnapshot} from "../../src/domain/live/contracts";
import {planVitalEdit,optimisticVitals} from "../../src/views/live/optimistic-vitals";
import "../../src/ui/styles.css";
import "../../src/ui/reader.css";
import "../../src/ui/character/character.css";
import "../../src/ui/live/live.css";
export async function mountMobileSheet(raw:unknown,failSections=0,sectionDelay=15){
 const record=await importCharacterBytes(new TextEncoder().encode(JSON.stringify(raw)),{id:"synthetic-mobile",revision:"r1",rules:"2024"});
 const state=initialCharacterSession(record,{id:record.source.id,revision:record.source.revision,sessionId:"qa"});
 const slotId=crypto.randomUUID(),sessionId=crypto.randomUUID(),{sheet}=createCanonicalBinding(record,state,slotId);
 const initial:PlayerSnapshot={id:sessionId,version:0,status:"active",capability:"player",character:{id:slotId,canonical:true,sheet}};
 const counts:Record<string,number>={};const w=window as unknown as {qaReads:Record<string,number>;qaFailSections:number;qaFailFields:number;qaContinuationDelay:number;qaApplyDelay:number;qaCommands:number;qaSetDisabled?:(value:boolean)=>void;qaStatChange?:()=>void};w.qaReads=counts;w.qaFailSections=failSections;w.qaFailFields=0;w.qaContinuationDelay=0;w.qaApplyDelay=0;w.qaCommands=0;
 function Harness(){
  const [snapshot,setSnapshot]=useState(initial),[pending,setPending]=useState(0),[disabled,setDisabled]=useState(false),latest=useRef(initial);
  w.qaSetDisabled=setDisabled;
  const load=async(request:DetailRequest)=>{const key=JSON.stringify(request);counts[key]=(counts[key]??0)+1;await new Promise(r=>setTimeout(r,request.target==="section"&&request.id==="biography"&&request.part==="description"&&request.offset>0?w.qaContinuationDelay||15:request.target==="catalog"&&request.part==="sections"?sectionDelay:15));if(request.target==="catalog"&&request.part==="sections"&&w.qaFailSections>0){w.qaFailSections--;throw Error("Injected catalogue outage");}if(request.target==="entry"&&request.id==="SpellItem01"&&request.part==="fields"&&w.qaFailFields>0){w.qaFailFields--;throw Error("Injected reference outage");}return readAssignedDetailPage(record,request,state);};
  w.qaStatChange=()=>{const current=latest.current,next={...current,character:{...current.character!,sheet:{...current.character!.sheet,ac:(current.character!.sheet.ac??10)+1}}};latest.current=next;setSnapshot(next);};
  async function send(action:LiveAction){w.qaCommands++;const edit=planVitalEdit(latest.current,action);if(!edit)return false;const next=optimisticVitals(latest.current,[edit]) as PlayerSnapshot;latest.current=next;setSnapshot(next);setPending(n=>n+1);setTimeout(()=>setPending(n=>Math.max(0,n-1)),300);if(w.qaApplyDelay)await new Promise(r=>setTimeout(r,w.qaApplyDelay));return true;}
  return <div className="sc-theme sc-live-workspace" data-theme="dark" style={{height:"100vh",display:"flex",flexDirection:"column",overflow:"hidden"}}><main className="sc-main" style={{flex:1,minHeight:0,display:"flex",flexDirection:"column",padding:0,maxWidth:"none",width:"100%"}}><div className="sc-d-shell" style={{flex:1,minHeight:0,display:"flex",flexDirection:"column"}}><SharedCharacterSheet characterId={slotId} sheet={snapshot.character!.sheet} disabled={disabled} pendingVitals={pending} send={send} sendVitals={send} loadDetail={load} sendSheetAction={send}/></div></main></div>;
 }
 const root=document.createElement("div");root.id="mobile-qa";document.body.replaceChildren(root);document.body.style.margin="0";createRoot(root).render(<Harness/>);
}
