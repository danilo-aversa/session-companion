import { useState } from "react";
import { KIT_VERSION } from "../../domain/studio/contracts";
import { Button,ChoiceField,Status,requestDownload } from "../../ui";
import { StudioPanel } from "../../ui/studio/StudioPrimitives";
import workflow from "../../../docs/authoring/ai-workflow.md?raw";
import narrative from "../../../docs/authoring/narrative-standard.md?raw";
import spatial from "../../../docs/authoring/spatial-standard.md?raw";
import native from "../../../docs/authoring/iteration-a-contract.md?raw";
import maps from "../../../docs/authoring/iteration-b-contract.md?raw";
import interactions from "../../../docs/authoring/iteration-f-contract.md?raw";
const guides=[{id:"workflow",label:"AI authoring workflow",text:workflow},{id:"narrative",label:"Narrative standard",text:narrative},{id:"spatial",label:"Spatial standard",text:spatial},{id:"native",label:"Native package contract",text:native},{id:"maps",label:"Map engine contract",text:maps},{id:"interactions",label:"Interactions and utilities contract",text:interactions}];
export function AuthoringKit(){
 const [guide,setGuide]=useState("workflow"),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const selected=guides.find(g=>g.id===guide)??guides[0]!;
 async function download(){
  if(busy)return;setBusy(true);setError(false);
  try{const response=await fetch(import.meta.env.BASE_URL+"authoring-kit.zip",{credentials:"same-origin"});if(!response.ok)throw Error("Kit missing");const blob=await response.blob();const magic=new Uint8Array(await blob.slice(0,4).arrayBuffer());if(blob.size<22||magic[0]!==80||magic[1]!==75||magic[2]!==3||magic[3]!==4)throw Error("Not ZIP");requestDownload(blob,"session-companion-authoring-kit-"+KIT_VERSION+".zip");}catch{setError(true);}finally{setBusy(false);}
 }
 return <div className="sc-e-stack">
  <StudioPanel title={"AI authoring kit · "+KIT_VERSION} action={<Button variant="primary" icon="download" disabled={busy} onClick={()=>void download()}>{busy?"Opening kit…":"Download authoring kit"}</Button>}>
   <p>Versioned schemas, canonical registry, source examples, revision protocol, validation instructions and editorial standards. Use the actual kit matching this build.</p><p className="sc-meta">No account, private draft data, AI key or hosted AI service. External AI tool execution is not assumed.</p>{error&&<Status tone="error">The generated kit is unavailable in this build or offline cache. No substitute archive was produced.</Status>}
  </StudioPanel>
  <StudioPanel title="Authoring reference"><ChoiceField label="Reference guide" value={guide} options={guides.map(g=>({value:g.id,label:g.label}))} onChange={setGuide}/><pre className="sc-e-guide">{selected.text}</pre></StudioPanel>
 </div>;
}
