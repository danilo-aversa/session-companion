import {characterRevisionLabel} from "./revision-label";
import type { CharacterDiagnostic, CharacterRecord, CharacterSource, CharacterSummary, CharacterScope } from "../../domain/character/contracts";
import { Button, IconButton, EmptyState } from "../primitives";
import { SearchField } from "../reader-primitives";
import { SheetPanel } from "./SheetPrimitives";
import {CharacterImportReview} from "./CharacterImportReview";
import {groupCharacterDiagnostics} from "../../domain/character/importer";

export function CharacterDiagnostics({ diagnostics }: { diagnostics: readonly CharacterDiagnostic[] }) {
 return diagnostics.length ? <div className="sc-c-diagnostics" aria-label="Import diagnostics">
 {groupCharacterDiagnostics(diagnostics).map(group=><details key={group.id} className="sc-c-diagnostic-group" open={group.id==="vitals"||group.id==="resources"}><summary>{group.label} · {group.warnings.length}</summary><p className="sc-meta">{group.action}</p>{group.warnings.map((d,i)=><div className="sc-c-diagnostic" key={i}><strong>{d.code} · {d.severity}</strong><code>{d.path}</code><span>{d.message}</span></div>)}</details>)}
 </div> : <p className="sc-meta">No import warnings.</p>;
}
export function CharacterList({items,query,onQuery,selected,onSelect,disabled=false}:{
 items:readonly CharacterSummary[];query:string;onQuery:(q:string)=>void;selected:string|null;
 onSelect:(item:CharacterSummary)=>void;disabled?:boolean
}){
 const term=query.trim().toLocaleLowerCase();
 const results=items.filter(item=>(item.name+" "+item.id+" "+item.revision).toLocaleLowerCase().includes(term));
 return <section className="sc-c-panel sc-v18-character-collection" aria-label="Character revisions"><div className="sc-v18-section-title"><h2>Collection</h2><span className="sc-meta">{results.length} characters</span></div>
 <SearchField label="Search characters" value={query} onChange={onQuery} disabled={disabled}/>
 {!items.length?<EmptyState title="No characters imported"/>:!results.length?<EmptyState title="No matching characters"/>:
 <ul className="sc-c-library-list">{results.map(item=><li key={JSON.stringify([item.id,item.revision])}><Button disabled={disabled} aria-current={selected===JSON.stringify([item.id,item.revision])?"true":undefined} onClick={()=>onSelect(item)}>
 <span className="sc-v18-avatar" aria-hidden="true">{item.name.trim().slice(0,1).toUpperCase()||"?"}</span><span className="sc-c-row-copy"><strong>{item.name}</strong><span className="sc-meta">{characterRevisionLabel(item.revision)}{item.warnings?" · "+item.warnings+" warnings":""}</span></span><span aria-hidden="true">›</span>
 </Button></li>)}</ul>}
 </section>;
}
export function CharacterArchiveSummary({record,sessions,onOpen,onSession,onExport,onOriginal,onDelete,onCorrect,disabled=false,downloadDisabled=false}:{
 record:CharacterRecord;sessions:readonly CharacterScope[];onOpen:()=>void;onSession:(scope:CharacterScope)=>void;onExport:()=>void;onOriginal:()=>void;onDelete:()=>void;onCorrect?:(source:CharacterSource)=>void;disabled?:boolean;downloadDisabled?:boolean
}){
 const c=record.source;
 return <div className="sc-c-stack">
 <SheetPanel title={c.name} action={<IconButton label="Delete character revision" icon="trash" disabled={disabled} onClick={onDelete}/>}>
 <div className="sc-c-row-copy"><span className="sc-c-scope">{characterRevisionLabel(c.revision)}</span><span className="sc-meta">D&D 2024 · {c.classes.map(item=>item.name+" "+item.level).join(" / ")}</span></div>
 <Button variant="primary" icon="person" disabled={disabled} onClick={onOpen}>Open character</Button>
 <div className="sc-actions"><IconButton label="Export native character" icon="download" disabled={disabled||downloadDisabled} onClick={onExport}/><IconButton label="Export original character" icon="file" disabled={disabled||downloadDisabled} onClick={onOriginal}/></div>
 </SheetPanel>
 <details><summary>{record.diagnostics.length?"Review import · "+record.diagnostics.length+" warnings":"Import review"}</summary><CharacterImportReview key={c.id+":"+c.revision+":"+record.digest} record={record} disabled={disabled} onSave={onCorrect}/><CharacterDiagnostics diagnostics={record.diagnostics}/></details>
 {sessions.length>0&&<SheetPanel title="Saved play copies">
 <ul className="sc-c-row-list">{sessions.map((scope,index)=><li className="sc-c-row" key={scope.sessionId}><span>Saved character {index+1}</span><IconButton label={"Open saved character "+(index+1)} icon="play" disabled={disabled} onClick={()=>onSession(scope)}/></li>)}</ul>
 </SheetPanel>}
 </div>;
}
