import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {interactionExample} from "../../domain/session-tools/example";
import {makeDraft,validateDraft} from "../../domain/studio/source";
import {initialToolSession,transition,validateCommand,disclosureView,timerRemaining} from "../../domain/session-tools/engine";
import type {ToolAction,ToolContext,ToolState} from "../../domain/session-tools/contracts";
import {InteractionPanel,ToolsContent,DisclosurePreview,contextualActions} from "./SessionTools";
import {InitiativePanel,ClockPanel,TimerPanel,JournalPanel,HandoutPanel,PartyOverview} from "./ToolPanels";
import {StudioInteractions} from "../studio/StudioInteractions";
const send=async()=>false,noop=()=>undefined;
describe("F actual interaction and utility reference",()=>{
 it("renders real validated source and authoritative transitions without fake persisted state",async()=>{
  const draft=await makeDraft("sluice-switch",null,"r1",interactionExample());
  const validation=await validateDraft(draft);expect(validation.ok).toBe(true);if(!validation.ok)throw Error(validation.diagnostic.message);
  const adventure=validation.package.adventure;
  const context:ToolContext={adventure,sourceDigest:validation.package.digest,sessionId:"reference"};
  let state=initialToolSession(context),sequence=0;
  const apply=(action:ToolAction)=>{const cmd=validateCommand({schemaVersion:1,requestId:"reference-"+(++sequence),expectedVersion:state.version,action},adventure);const result=transition(context,state,cmd,null,1000+sequence);expect(result.kind).toBe("applied");if(result.kind==="applied")state=result.state;};
  const intake={kind:"section" as const,position:{chapterId:"session",sectionId:"intake"}};
  const gate={kind:"element" as const,mapId:"sluice",floorId:"ground",elementId:"service-door"};
  expect(contextualActions(adventure,intake).map(a=>a.id)).toEqual(["prime"]);
  expect(contextualActions(adventure,gate).map(a=>a.id)).toEqual(["unlock"]);
  const before=renderToStaticMarkup(<InteractionPanel adventure={adventure} state={state} context={gate} disabled={false} send={send}/>);
  expect(before).toContain("Condition not satisfied");
  apply({kind:"trigger",actionId:"prime",override:false});apply({kind:"trigger",actionId:"prime",override:false});apply({kind:"trigger",actionId:"unlock",override:false});
  apply({kind:"initiative-set",id:"encounter",entries:[{id:"keeper",label:"Keeper",initiative:12,notes:"Manual adjudication"}]});
  apply({kind:"clock-step",id:"rising-water",delta:1});
  apply({kind:"timer-start",id:"repair-timer"});apply({kind:"journal-add",id:"journal",entryId:"private-note",text:"PRIVATE JOURNAL REFERENCE"});
  apply({kind:"trigger",actionId:"bypass",override:false});
  expect(disclosureView(adventure,state).handouts).toHaveLength(0);
  apply({kind:"handout-publish",handoutId:"bypass-card",assetIds:[]});
  const party={members:[],loading:false,error:null,onRefresh:noop};
  const props={state,disabled:false,send};
  const initiative=state.tools.find(t=>t.kind==="initiative") as Extract<ToolState,{kind:"initiative"}>;
  const clock=state.tools.find(t=>t.kind==="clock") as Extract<ToolState,{kind:"clock"}>;
  const timer=state.tools.find(t=>t.kind==="timer") as Extract<ToolState,{kind:"timer"}>;
  const journal=state.tools.find(t=>t.kind==="journal") as Extract<ToolState,{kind:"journal"}>;
  const clockConfig=state.configs.find(c=>c.kind==="clock"),timerConfig=state.configs.find(c=>c.kind==="timer");
  if(clockConfig?.kind!=="clock"||timerConfig?.kind!=="timer")throw Error("Fixture missing configs");
  const views={
   tools:<ToolsContent adventure={adventure} context={intake} {...props} party={party}/>,
   gate:<InteractionPanel adventure={adventure} state={state} context={gate} disabled={false} send={send}/>,
   initiative:<InitiativePanel tool={initiative} adventure={adventure} characters={[]} {...props}/>,
   clock:<ClockPanel tool={clock} config={clockConfig} {...props}/>,
   timer:<TimerPanel tool={timer} config={timerConfig} remaining={(t)=>timerRemaining(t,1008)} {...props}/>,
   journal:<JournalPanel tool={journal} {...props} context={intake}/>,
   handout:<HandoutPanel adventure={adventure} {...props} renderDisclosure={()=><DisclosurePreview data={disclosureView(adventure,state)}/>}/>,
   party:<PartyOverview {...party}/>,
   studio:<StudioInteractions files={draft.files} validated={adventure} digest={validation.package.digest} stage={noop} onOpen={noop} disabled={false}/>
  };
  const rendered=Object.fromEntries(Object.entries(views).map(([name,node])=>[name,renderToStaticMarkup(node,{identifierPrefix:"f-"+name+"-"})]));
  expect(rendered.gate).toContain("Condition satisfied");expect(rendered.initiative).toContain("Keeper");expect(rendered.clock).toContain("1 / 4");expect(rendered.journal).toContain("PRIVATE JOURNAL REFERENCE");expect(rendered.handout).toContain("Bypass instructions");expect(rendered.handout).not.toContain("PRIVATE JOURNAL REFERENCE");expect(rendered.studio).toContain("Validated interaction preview");
  if(process.env.QA_CANDIDATE_SHA||process.env.SC_TOOLS_PREVIEW==="1"){
   const css=(await Promise.all(["src/ui/styles.css","src/ui/reader.css","src/ui/studio/studio.css","src/ui/session-tools/session-tools.css"].map(p=>readFile(p,"utf8")))).join("\n");
   const dir="qa-evidence/session-tools-reference";await mkdir(dir,{recursive:true});
   const files:Record<string,string>={};
   for(const [name,body] of Object.entries(rendered))for(const theme of ["light","dark"]){
    const filename=name+"-"+theme+".html";
    const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Session tools reference</title><style>'+css+'</style></head><body><div class="sc-theme sc-native-workspace" data-theme="'+theme+'"><main class="sc-main sc-a-main"><p class="sc-meta">Actual production React SSR · validated synthetic Sluice Switch · static reference, not interactive browser evidence</p>'+body+'</main></div></body></html>';
    await writeFile(dir+"/"+filename,html);files[filename]=createHash("sha256").update(html).digest("hex");
   }
   await writeFile(dir+"/manifest.json",JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA??"LOCAL",packageDigest:validation.package.digest,mode:"actual production React SSR, not interactive browser qualification",files},null,2));
  }
 },30000);
});
