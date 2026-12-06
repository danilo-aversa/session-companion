import {useEffect,useState} from "react";
import type {Adventure,RevisionKey} from "../../domain/adventure/contracts";
import type {ContextRef,InitiativeEntry,ToolAction,ToolConfig,ToolState,ToolSession,JournalEntry} from "../../domain/session-tools/contracts";
import {TOOL_LIMITS} from "../../domain/session-tools/contracts";
import {Button,IconButton,ChoiceField,ConfirmDialog,Status} from "../../ui";
import {SourceArea,StudioInteger,StudioText} from "../../ui/studio/StudioPrimitives";
import {navigateCharacter} from "../../app/character-router";
import type {CharacterSession} from "../../domain/character/contracts";
import {readPartyRoster} from "./party-roster";
import {useMasterRepository} from "../../app/master-storage";

export type SendToolAction=(action:ToolAction)=>Promise<boolean>;
export interface PanelProps{state:ToolSession;disabled:boolean;send:SendToolAction;remote?:boolean}
export const utilityLabels={initiative:"Initiative",clock:"Clock / counter",timer:"Timer",journal:"Journal",handout:"Handouts",party:"Party overview"} as const;
export type PartyMember={key?:RevisionKey;id:string;name:string;sessionId:string;hp:CharacterSession["hp"];resources:readonly {name:string;current:number;max:number}[];conditions:readonly string[];open:()=>void};
export function PartyOverview({members,loading,error,onRefresh}:{members:readonly PartyMember[];loading:boolean;error:string|null;onRefresh:()=>void}){
 return <section className="sc-f-stack" aria-label="Party overview"><div className="sc-f-row"><IconButton label="Refresh party" icon="reset" disabled={loading} onClick={onRefresh}/></div>
 {error&&<Status tone="error">{error}</Status>}{loading?<Status>Reading existing character sessions…</Status>:members.length===0?<p className="sc-meta">No character session copies in this scope. Open a character sheet for this session first.</p>:members.map(m=><div className="sc-f-party-row" key={m.id}><div><strong>{m.name}</strong></div><div><strong>{m.hp.current??"—"} / {m.hp.max??"—"}</strong><p className="sc-meta">HP · {m.hp.temp} temporary</p></div><div>{m.conditions.join(", ")||"No conditions"}<p className="sc-meta">{m.resources.map(x=>x.name+" "+x.current+"/"+x.max).join(" · ")||"No tracked resources"}</p></div><Button onClick={m.open}>Open sheet</Button></div>)}
 </section>;
}
export function useLocalParty(sessionId:string,enabled=true){
 const repository=useMasterRepository();
 const [members,setMembers]=useState<PartyMember[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState<string|null>(null),[refresh,setRefresh]=useState(0);
 useEffect(()=>{let alive=true;if(!enabled){setMembers([]);setError(null);setLoading(false);return;}setLoading(true);setError(null);setMembers([]);
  void (async()=>{const {openCharacterStore}=await import("../../data/character-store");const store=await openCharacterStore(repository);try{
   const list=await readPartyRoster(store,sessionId);
   if(alive)setMembers(list.map(({key,name,state})=>({id:JSON.stringify([key.id,key.revision]),key,name,sessionId,hp:state.hp,resources:state.resources,conditions:state.conditions.map(c=>c.name),open:()=>navigateCharacter({page:"character-sheet",...state.scope})})));
  }finally{store.close();}})().catch(()=>{if(alive)setError("Character session data could not be loaded.");}).finally(()=>{if(alive)setLoading(false);});
  return()=>{alive=false;};
 },[sessionId,refresh,enabled,repository]);
 useEffect(()=>{if(!enabled)return;const reload=()=>{if(document.visibilityState!=="hidden")setRefresh(n=>n+1);};window.addEventListener("focus",reload);document.addEventListener("visibilitychange",reload);return()=>{window.removeEventListener("focus",reload);document.removeEventListener("visibilitychange",reload);};},[enabled]);
 return {members,loading,error,onRefresh:()=>setRefresh(n=>n+1)};
}
export function InitiativePanel({tool,state,disabled,send,adventure,characters,remote=false}:{tool:Extract<ToolState,{kind:"initiative"}>;adventure:Adventure;characters:readonly PartyMember[]}&PanelProps){
 const [edit,setEdit]=useState<{entry:InitiativeEntry;version:number}|null>(null),[remove,setRemove]=useState<{entry:InitiativeEntry;version:number}|null>(null);
 const pending=edit?.entry;
 const stale=!!edit&&edit.version!==state.version;
 const update=(patch:Partial<InitiativeEntry>)=>setEdit(old=>old?{...old,entry:{...old.entry,...patch}}:null);
 const step=(index:number,direction:1|-1)=>{const entries=[...tool.entries],next=index+direction;if(next<0||next>=entries.length)return;[entries[index],entries[next]]=[entries[next]!,entries[index]!];void send({kind:"initiative-set",id:tool.id,entries});};
 async function save(){
  if(!edit||stale||!edit.entry.label.trim())return;
  const entry={...edit.entry,label:edit.entry.label.trim()},exists=tool.entries.some(e=>e.id===entry.id);
  if(await send({kind:"initiative-set",id:tool.id,entries:exists?tool.entries.map(e=>e.id===entry.id?entry:e):[...tool.entries,entry]}))setEdit(null);
 }
 return <div className="sc-f-stack"><div className="sc-f-row"><div><strong className="sc-f-metric">Round {tool.round}</strong><p className="sc-meta">{tool.entries[tool.turn]?.label??"No active turn"}</p></div><div className="sc-f-actions"><Button disabled={disabled||!tool.entries.length} onClick={()=>void send({kind:"initiative-step",id:tool.id,direction:-1})}>Previous turn</Button><Button variant="primary" disabled={disabled||!tool.entries.length} onClick={()=>void send({kind:"initiative-step",id:tool.id,direction:1})}>Next turn</Button></div></div>
 <ol className="sc-f-initiative">{tool.entries.map((entry,index)=><li className="sc-f-row" key={entry.id} data-current={tool.turn===index} aria-current={tool.turn===index?"step":undefined}><div><strong>{entry.label}</strong><p className="sc-meta">{entry.initiative}{entry.notes?" · "+entry.notes:""}</p>{entry.character&&(!remote?<Button disabled={disabled} onClick={()=>navigateCharacter({page:"character-sheet",...entry.character!,sessionId:state.scope.sessionId})}>Open linked sheet</Button>:<span className="sc-meta">Use the shared party overview to open the authorized sheet.</span>)}</div><div className="sc-f-actions"><Button disabled={disabled||index===0||!!edit} aria-label={"Move "+entry.label+" up"} onClick={()=>step(index,-1)}>Up</Button><Button disabled={disabled||index===tool.entries.length-1||!!edit} aria-label={"Move "+entry.label+" down"} onClick={()=>step(index,1)}>Down</Button><Button disabled={disabled} onClick={()=>setEdit({entry:{...entry},version:state.version})}>Edit</Button><Button disabled={disabled||!!edit} onClick={()=>setRemove({entry,version:state.version})}>Remove</Button></div></li>)}</ol>
 <Button disabled={disabled||!!edit||tool.entries.length>=TOOL_LIMITS.entries} onClick={()=>setEdit({version:state.version,entry:{id:crypto.randomUUID(),label:"",initiative:0,notes:""}})}>Add initiative entry</Button>
 {pending&&<div className="sc-f-form"><StudioText label="Combatant name" value={pending.label} disabled={disabled||stale} onChange={label=>update({label})}/><StudioInteger label="Manual initiative" value={pending.initiative} disabled={disabled||stale} onChange={initiative=>update({initiative})}/><SourceArea label="Combatant notes" rows={3} maxLength={2048} value={pending.notes} disabled={disabled||stale} onChange={e=>update({notes:e.currentTarget.value})}/>
 <ChoiceField label="Linked character" value={pending.character?JSON.stringify([pending.character.id,pending.character.revision]):""} options={[{value:"",label:"No character"},...characters.flatMap(c=>c.key?[{value:JSON.stringify([c.key.id,c.key.revision]),label:c.name}]:[])]} disabled={disabled||stale} onChange={v=>setEdit(old=>{if(!old)return null;const entry={...old.entry};delete entry.character;const row=characters.find(c=>c.key&&JSON.stringify([c.key.id,c.key.revision])===v);if(row?.key){entry.character=row.key;delete entry.entity;}return {...old,entry};})}/>
 <ChoiceField label="Linked entity" value={pending.entity?JSON.stringify([pending.entity.type,pending.entity.id]):""} options={[{value:"",label:"No entity"},...adventure.entities.filter(e=>e.type==="npc"||e.type==="encounter").map(e=>({value:JSON.stringify([e.type,e.id]),label:e.title}))]} disabled={disabled||stale} onChange={v=>setEdit(old=>{if(!old)return null;const entry={...old.entry};delete entry.entity;const entity=adventure.entities.find(e=>JSON.stringify([e.type,e.id])===v);if(entity){entry.entity={type:entity.type,id:entity.id};delete entry.character;}return {...old,entry};})}/>
 {stale&&<Status tone="error">Session changed while editing. Cancel and reopen the entry to avoid overwriting newer state.</Status>}<div className="sc-f-actions"><Button variant="primary" disabled={disabled||stale||!pending.label.trim()} onClick={()=>void save()}>Save initiative entry</Button><Button disabled={disabled} onClick={()=>setEdit(null)}>Cancel edit</Button></div></div>}
 {remove&&<ConfirmDialog title="Remove combatant?" confirmLabel="Remove combatant" confirmDisabled={disabled||remove.version!==state.version} onCancel={()=>setRemove(null)} onConfirm={()=>{if(disabled||remove.version!==state.version)return;const entries=tool.entries.filter(e=>e.id!==remove.entry.id);setRemove(null);void send({kind:"initiative-set",id:tool.id,entries});}}><p>{remove.entry.label}. Manual order is preserved for remaining entries.</p>{remove.version!==state.version&&<Status tone="error">Session changed. Cancel and review the combatant again.</Status>}</ConfirmDialog>}
 <p className="sc-meta">Physical dice and manual tie order. No attacks, damage or duplicate HP state.</p></div>;
}
export function ClockPanel({tool,config,state,disabled,send,remote=false}:{tool:Extract<ToolState,{kind:"clock"}>;config:Extract<ToolConfig,{kind:"clock"}>}&PanelProps){
 const [confirm,setConfirm]=useState<{kind:"reset"|"publish";version:number}|null>(null);
 const published=state.publishedClocks.includes(tool.id);
 return <div className="sc-f-stack"><div className="sc-f-row"><strong className="sc-f-metric">{tool.value} / {config.segments}</strong><span className="sc-meta">{published?(remote?"Published to approved devices":"Published in local disclosure"):"Private"}</span></div>
 <div className="sc-f-clock" role="img" aria-label={tool.value+" of "+config.segments+" segments filled"}>{Array.from({length:config.segments},(_,i)=><span key={i} data-filled={i<tool.value}/>)}</div>
 <div className="sc-f-actions"><Button disabled={disabled||tool.value<=0} onClick={()=>void send({kind:"clock-step",id:tool.id,delta:-1})}>Reduce clock</Button><Button variant="primary" disabled={disabled||tool.value>=config.segments} onClick={()=>void send({kind:"clock-step",id:tool.id,delta:1})}>Advance clock</Button><Button disabled={disabled||tool.value===0} onClick={()=>setConfirm({kind:"reset",version:state.version})}>Reset clock</Button><Button disabled={disabled} onClick={()=>published?void send({kind:"clock-revoke",id:tool.id}):setConfirm({kind:"publish",version:state.version})}>{published?"Revoke clock":"Publish clock"}</Button></div>
 {confirm&&<ConfirmDialog title={confirm.kind==="reset"?"Reset clock?":"Publish clock?"} confirmLabel={confirm.kind==="reset"?"Reset clock":"Publish clock"} confirmDisabled={disabled||confirm.version!==state.version} onCancel={()=>setConfirm(null)} onConfirm={()=>{if(disabled||confirm.version!==state.version)return;const action:ToolAction=confirm.kind==="reset"?{kind:"clock-reset",id:tool.id}:{kind:"clock-publish",id:tool.id};setConfirm(null);void send(action);}}><p>{confirm.kind==="reset"?"Reset the count to its initial value.":remote?"Publish the label and current count to approved devices.":"Make the label and current count eligible for the local disclosure view. No remote transmission is implied."}</p>{confirm.version!==state.version&&<Status tone="error">Session changed. Cancel and review the clock again.</Status>}</ConfirmDialog>}
 </div>;
}
export function TimerPanel({tool,config,state,disabled,send,remaining}:{tool:Extract<ToolState,{kind:"timer"}>;config:Extract<ToolConfig,{kind:"timer"}>;remaining:(tool:Extract<ToolState,{kind:"timer"}>,now:number)=>number}&PanelProps){
 const [now,setNow]=useState(()=>Date.now()),[reset,setReset]=useState<number|null>(null);
 useEffect(()=>{setNow(Date.now());if(tool.deadline===null)return;const tick=window.setInterval(()=>setNow(Date.now()),250);return()=>window.clearInterval(tick);},[tool.deadline]);
 const seconds=Math.max(0,Math.ceil(remaining(tool,now)/1000));
 const display=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,"0")).join(":");
 const running=tool.deadline!==null&&seconds>0;
 return <div className="sc-f-stack"><div className="sc-f-row"><output className="sc-f-timer" aria-label="Remaining time">{display}</output><span className="sc-meta">{seconds===0?"Expired":running?"Running":tool.remainingMs===config.durationMs?"Ready":"Paused"}</span></div>
 <div className="sc-f-actions"><Button variant="primary" disabled={disabled||running||seconds===0} onClick={()=>void send({kind:"timer-start",id:tool.id})}>{tool.remainingMs===config.durationMs?"Start timer":"Resume timer"}</Button><Button disabled={disabled||!running} onClick={()=>void send({kind:"timer-pause",id:tool.id})}>Pause timer</Button><Button disabled={disabled} onClick={()=>setReset(state.version)}>Reset timer</Button></div>
 <p className="sc-meta">Expiry is informational. No automatic consequence; elapsed time uses the persisted deadline and device clock.</p>
 {reset!==null&&<ConfirmDialog title="Reset timer?" confirmLabel="Reset timer" confirmDisabled={disabled||reset!==state.version} onCancel={()=>setReset(null)} onConfirm={()=>{if(disabled||reset!==state.version)return;setReset(null);void send({kind:"timer-reset",id:tool.id});}}><p>Restore the configured duration and stop the timer.</p>{reset!==state.version&&<Status tone="error">Session changed. Cancel and review the timer again.</Status>}</ConfirmDialog>}</div>;
}
export function JournalPanel({tool,state,disabled,send,context}:{tool:Extract<ToolState,{kind:"journal"}>;context?:ContextRef|undefined}&PanelProps){
 const [text,setText]=useState(""),[edit,setEdit]=useState<JournalEntry|null>(null),[version,setVersion]=useState(state.version),[linked,setLinked]=useState(false),[remove,setRemove]=useState<{entry:JournalEntry;version:number}|null>(null);
 const stale=!!edit&&version!==state.version;
 async function save(){const content=text.trim();if(!content||stale)return;
  const ctx=edit?.context??(linked?context:undefined);
  if(await send({kind:edit?"journal-edit":"journal-add",id:tool.id,entryId:edit?.id??crypto.randomUUID(),text:content,...(ctx?{context:ctx}:{})})){setText("");setEdit(null);}
 }
 return <div className="sc-f-stack"><p className="sc-meta">DM-only journal · never published by these controls.</p>
 {tool.entries.map(entry=><article key={entry.id} className="sc-f-entry"><p className="sc-meta">{new Date(entry.updatedAt).toLocaleString()}{entry.context?" · Linked "+entry.context.kind:""}</p><p className="sc-f-note">{entry.text}</p><div className="sc-f-actions"><Button disabled={disabled||!!edit} onClick={()=>{setEdit(entry);setText(entry.text);setVersion(state.version);}}>Edit note</Button><Button disabled={disabled||!!edit} onClick={()=>setRemove({entry,version:state.version})}>Delete note</Button></div></article>)}
 <SourceArea label={edit?"Edit journal entry":"New journal entry"} rows={5} value={text} disabled={disabled||stale} maxLength={4096} onChange={e=>setText(e.currentTarget.value)}/>
 {context&&!edit&&<Button aria-pressed={linked} disabled={disabled} onClick={()=>setLinked(v=>!v)}>{linked?"Context linked":"Link current context"}</Button>}
 {stale&&<Status tone="error">Journal changed while editing. Copy your text, cancel and reopen the note.</Status>}
 <div className="sc-f-actions"><Button variant="primary" disabled={disabled||stale||!text.trim()||(!edit&&tool.entries.length>=TOOL_LIMITS.journal)} onClick={()=>void save()}>{edit?"Save note":"Add journal entry"}</Button>{edit&&<Button disabled={disabled} onClick={()=>{setEdit(null);setText("");}}>Cancel edit</Button>}</div>
 {remove&&<ConfirmDialog title="Delete private journal entry?" confirmLabel="Delete note" confirmDisabled={disabled||remove.version!==state.version} onCancel={()=>setRemove(null)} onConfirm={()=>{if(disabled||remove.version!==state.version)return;const entryId=remove.entry.id;setRemove(null);void send({kind:"journal-remove",id:tool.id,entryId});}}><p>This removes the entry from this session journal.</p>{remove.version!==state.version&&<Status tone="error">Journal changed. Cancel and review the note again.</Status>}</ConfirmDialog>}</div>;
}
export function HandoutPanel({adventure,state,disabled,send,renderDisclosure,remote=false,allowRemoteAssets=false}:{adventure:Adventure;renderDisclosure:()=>React.ReactNode;allowRemoteAssets?:boolean}&PanelProps){
 const eligible=adventure.entities.filter(e=>e.type==="handout"&&e.visibility==="public"),assets=remote&&!allowRemoteAssets?[]:adventure.assets.filter(a=>a.visibility==="public");
 const [selected,setSelected]=useState(""),[assetIds,setAssetIds]=useState<string[]>([]),[confirm,setConfirm]=useState<{kind:"publish"|"revoke";version:number;id:string;assets:string[]}|null>(null);
 const target=eligible.find(e=>e.id===selected),published=state.publishedHandouts.some(x=>x.id===selected);
 return <div className="sc-f-stack"><ChoiceField label="Public handout" value={selected} options={[{value:"",label:"Select public handout"},...eligible.map(e=>({value:e.id,label:e.title}))]} disabled={disabled} onChange={id=>{setSelected(id);setAssetIds([]);}}/>
 {!eligible.length&&<p className="sc-meta">No eligible public handout entities. Private source remains private.</p>}
 {target&&<><h3>{target.title}</h3><p className="sc-f-note">{target.description}</p>{remote&&!allowRemoteAssets?<p className="sc-meta">This hosted diagnostic transport supports text only.</p>:<h3>Explicit public assets</h3>}{assets.map(asset=><Button key={asset.id} aria-pressed={assetIds.includes(asset.id)} disabled={disabled||published||(!assetIds.includes(asset.id)&&assetIds.length>=8)} onClick={()=>setAssetIds(old=>old.includes(asset.id)?old.filter(id=>id!==asset.id):[...old,asset.id])}>{asset.id} · {assetIds.includes(asset.id)?"Selected":"Not selected"}</Button>)}<Button variant="primary" disabled={disabled} onClick={()=>setConfirm({kind:published?"revoke":"publish",version:state.version,id:target.id,assets:remote&&!allowRemoteAssets?[]:[...assetIds]})}>{published?"Revoke handout":"Publish handout"}</Button></>}
 <div className="sc-f-entry"><h3>Published disclosure · {remote?"shared preview":"local preview"}</h3>{renderDisclosure()}</div>
 <p className="sc-meta">Revocation stops later authorized access; content already seen cannot be recalled. {remote?allowRemoteAssets?"Only explicitly published text and selected public images are sent.":"Only explicitly published text is sent.":"Remote handout transport is not used in this local session."}</p>
 {confirm&&target&&<ConfirmDialog title={confirm.kind==="publish"?"Publish this handout?":"Revoke this handout?"} confirmLabel={confirm.kind==="publish"?"Publish handout":"Revoke handout"} confirmDisabled={disabled||confirm.version!==state.version||target.id!==confirm.id} onCancel={()=>setConfirm(null)} onConfirm={()=>{if(disabled||confirm.version!==state.version||target.id!==confirm.id)return;const action:ToolAction=confirm.kind==="publish"?{kind:"handout-publish",handoutId:confirm.id,assetIds:confirm.assets}:{kind:"handout-revoke",handoutId:confirm.id};setConfirm(null);void send(action);}}><p>{target.title}{confirm.kind==="publish"?" · "+confirm.assets.length+" selected public assets.":" · subsequent disclosure will stop."}</p>{(confirm.version!==state.version||target.id!==confirm.id)&&<Status tone="error">Session changed. Cancel and review the handout again.</Status>}</ConfirmDialog>}</div>;
}
