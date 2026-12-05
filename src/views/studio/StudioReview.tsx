import { useState } from "react";
import type { Adventure,Diagnostic } from "../../domain/adventure/contracts";
import type { DraftSource,DraftValidation,PatchReview } from "../../domain/studio/contracts";
import { Button,ChoiceField,FileInput,Status } from "../../ui";
import { StudioPanel } from "../../ui/studio/StudioPrimitives";
import { AdventureMapPreview,StudioReaderPreview } from "./StudioPreview";
import { isTextPath,readText } from "./source-tools";

export function StudioDiagnostic({diagnostic,onOpen}:{diagnostic:Diagnostic;onOpen:(path:string,line?:number)=>void}){
 return <Status tone="error"><strong>{diagnostic.code}</strong><p>{diagnostic.path}{diagnostic.line===undefined?"":":"+diagnostic.line}</p><p>{diagnostic.message}</p><Button onClick={()=>onOpen(diagnostic.path,diagnostic.line)}>Open diagnostic source</Button></Status>;
}
const cap=20000;
function excerpt(text:string|null){return text===null?"Unavailable":text.length>cap?text.slice(0,cap)+"\n… [excerpt limited to 20,000 characters]":text;}
export type ReviewedPatch={file:File;review:PatchReview};
export function StudioReview({draft,validation,review,disabled,dirty,onValidate,onPatch,onApply,onDismiss,onApprove,onOpen}:{draft:DraftSource;validation:DraftValidation|null;review:ReviewedPatch|null;disabled:boolean;dirty:boolean;onValidate:()=>void;onPatch:(file:File)=>void;onApply:()=>void;onDismiss:()=>void;onApprove:()=>void;onOpen:(path:string,line?:number)=>void}){
 const [preview,setPreview]=useState<"reader"|"map">("reader");
 const [filePath,setFilePath]=useState("");
 const [patchPreview,setPatchPreview]=useState<"reader"|"map"|null>(null);
 const impact=review?.review.files.find(f=>f.path===filePath)??review?.review.files[0];
 const oldText=impact&&isTextPath(impact.path)?readText(draft.files.get(impact.path)):null;
 const afterText=impact&&isTextPath(impact.path)?readText(review?.review.candidateFiles.get(impact.path)):null;
 const valid=validation?.ok?validation:null;
 const prior:Adventure|null=review?.review.priorAdventure??valid?.package.adventure??null;
 return <div className="sc-e-stack">
  <StudioPanel title="Validation" action={<Button variant="primary" icon="check" disabled={disabled||dirty} onClick={onValidate}>Validate draft</Button>}>
   {dirty?<Status>Unsaved edits. Save changes before validating.</Status>:!validation?<Status>Current saved snapshot not validated. No current preview or approval.</Status>:validation.ok?<Status tone="success"><p>Exact saved snapshot validated.</p><p className="sc-e-digest">{validation.digest}</p><p className="sc-meta">Package digest {validation.package.digest}</p></Status>:<StudioDiagnostic diagnostic={validation.diagnostic} onOpen={onOpen}/>}
   {valid?.advisories.map((d,i)=><div className="sc-e-row" key={i}><p>{d.code} · {d.path}{d.line===undefined?"":":"+d.line} — {d.message}</p><Button onClick={()=>onOpen(d.path,d.line)}>Inspect advisory</Button></div>)}
  </StudioPanel>
  {valid&&<StudioPanel title="Current validated preview" action={<div className="sc-e-inline"><Button aria-pressed={preview==="reader"} onClick={()=>setPreview("reader")}>Reader preview</Button><Button aria-pressed={preview==="map"} onClick={()=>setPreview("map")}>Map preview</Button></div>}>
   <p className="sc-meta">Private local preview · {draft.targetRevision} · version {draft.version}. No session state or projection is changed.</p>
   {preview==="reader"?<StudioReaderPreview key={valid.digest} adventure={valid.package.adventure} files={draft.files}/>:<AdventureMapPreview key={valid.digest} adventure={valid.package.adventure}/>}
  </StudioPanel>}
  <StudioPanel title="External revision patch">
   <p className="sc-meta">A dry run checks immutable base, current source digest and complete candidate. Applying is separate from approval.</p>
   <FileInput label="Review revision patch JSON" accept=".json,application/json" disabled={disabled||dirty||!draft.base} onFile={onPatch}/>
   {!draft.base&&<p className="sc-meta">Fork an approved native package to review an external revision against its immutable base.</p>}
   {review&&<div className="sc-e-stack">
    <Status tone="success">Dry run validated · target {review.review.targetRevision}</Status>
    <p className="sc-e-digest">Candidate {review.review.candidateDigest}</p>
    <div className="sc-e-impact"><span>{review.review.files.length} changed files</span><span>{review.review.ids.length} ID impacts</span><span>References {review.review.referencesChanged?"changed":"unchanged"}</span><span>Visibility {review.review.visibilityChanged?"changed":"unchanged"}</span><span>Geometry {review.review.geometryChanged?"changed":"unchanged"}</span></div>
    {review.review.visibilityChanged&&<Status tone="error">Visibility changed. Inspect public content and references before applying.</Status>}
    {review.review.files.map(f=><div key={f.path} className="sc-e-diff-row"><strong>{f.kind} · {f.path}</strong><p className="sc-meta">{f.beforeBytes} → {f.afterBytes} bytes</p><p className="sc-e-digest">Before: {f.before??"Absent"}</p><p className="sc-e-digest">After: {f.after??"Absent"}</p></div>)}
    {review.review.ids.length>0&&<div><h3>Stable ID impacts</h3>{review.review.ids.map((id,i)=><p key={i}>{id.kind} · {id.scope} / {id.id}</p>)}</div>}
    {impact&&<><ChoiceField label="Inspect changed file" value={impact.path} options={review.review.files.map(f=>({value:f.path,label:f.path}))} onChange={setFilePath}/>
     {isTextPath(impact.path)?<div className="sc-e-diff"><section><h3>Before</h3><pre>{impact.before===null?"File absent":excerpt(oldText)}</pre></section><section><h3>After</h3><pre>{impact.after===null?"File removed":excerpt(afterText)}</pre></section></div>:<p className="sc-meta">Binary file: compare verified size and SHA-256 above.</p>}</>}
    <div className="sc-e-inline"><Button aria-pressed={patchPreview==="reader"} onClick={()=>setPatchPreview(old=>old==="reader"?null:"reader")}>Compare Reader preview</Button><Button aria-pressed={patchPreview==="map"} onClick={()=>setPatchPreview(old=>old==="map"?null:"map")}>Compare map preview</Button></div>
    {patchPreview==="reader"&&<div className="sc-e-stack"><h3>Saved base Reader</h3>{prior?<StudioReaderPreview key={"before-"+draft.digest} adventure={prior} files={draft.files}/>:<Status>Saved source does not currently validate; no base Reader preview.</Status>}<h3>Staged candidate Reader</h3><StudioReaderPreview key={"after-"+review.review.candidateDigest} adventure={review.review.adventure} files={review.review.candidateFiles}/></div>}
    {(patchPreview==="map"||review.review.geometryChanged&&patchPreview===null)&&<div className="sc-e-stack"><h3>Saved base map</h3>{prior?<AdventureMapPreview adventure={prior}/>:<Status>Saved source does not currently validate; no base map preview.</Status>}<h3>Staged candidate map</h3><AdventureMapPreview key={review.review.candidateDigest} adventure={review.review.adventure}/></div>}
    <div className="sc-e-inline"><Button variant="primary" disabled={disabled||dirty} onClick={onApply}>Apply reviewed patch</Button><Button disabled={disabled} onClick={onDismiss}>Dismiss patch review</Button></div>
   </div>}
  </StudioPanel>
  <StudioPanel title="Approve new revision"><p className="sc-meta">Target: {draft.adventureId} / {draft.targetRevision}. Exports a native package only after revalidating this exact snapshot. Existing revisions and running sessions stay unchanged.</p><Button variant="primary" icon="download" disabled={disabled||dirty||!valid||!!review} onClick={onApprove}>Approve and export</Button></StudioPanel>
 </div>;
}
