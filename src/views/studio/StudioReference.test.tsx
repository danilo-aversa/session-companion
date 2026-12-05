import {describe,expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {originalExample} from "../../domain/studio/example";
import {makeDraft,validateDraft} from "../../domain/studio/source";
import {StudioReaderPreview,AdventureMapPreview} from "./StudioPreview";
import {StudioMapEditor} from "./StudioMapEditor";
import {StudioStructure} from "./StudioStructure";
import {StudioReview} from "./StudioReview";
const noop=()=>undefined;
const hash=(value:string)=>createHash("sha256").update(value).digest("hex");
describe("E actual Last Sluice authoring reference",()=>{
 it("renders production views of the exact validated original source",async()=>{
  const draft=await makeDraft("last-sluice",null,"r1",originalExample());
  const validation=await validateDraft(draft);
  expect(validation.ok).toBe(true);if(!validation.ok)throw Error(validation.diagnostic.message);
  const adventure=validation.package.adventure;
  expect(adventure.maps?.length).toBeGreaterThan(0);
  const views={
   "structure":<StudioStructure files={draft.files} validated={adventure} selected="chapters/session.md" onSelect={noop} stage={noop} disabled={false}/>,
   "map-editor":<StudioMapEditor files={draft.files} validated={adventure} stage={noop} onSelect={noop} disabled={false}/>,
   "reader":<StudioReaderPreview adventure={adventure} files={draft.files}/>,
   "map":<AdventureMapPreview adventure={adventure}/>,
   "review":<StudioReview draft={draft} validation={validation} review={null} disabled={false} dirty={false} onValidate={noop} onPatch={noop} onApply={noop} onDismiss={noop} onApprove={noop} onOpen={noop}/>
  };
  const rendered=Object.fromEntries(Object.entries(views).map(([name,node])=>[name,renderToStaticMarkup(node,{identifierPrefix:"studio-"+name+"-"})]));
  expect(rendered["structure"]).toContain("Chapters");expect(rendered["reader"]).toContain("The Last Sluice");
  expect(rendered["map"]).toContain('aria-label="Map plan"');expect(rendered["map-editor"]).toContain('aria-label="Map plan"');
  expect(rendered["review"]).toContain("Exact saved snapshot validated");
  if(process.env.QA_CANDIDATE_SHA||process.env.SC_STUDIO_PREVIEW==="1"){
   const css=(await Promise.all(["src/ui/styles.css","src/ui/reader.css","src/ui/map/map.css","src/ui/studio/studio.css"].map(p=>readFile(p,"utf8")))).join("\n");
   const dir="qa-evidence/studio-reference";await mkdir(dir,{recursive:true});
   const files:Record<string,string>={};
   for(const [name,body] of Object.entries(rendered))for(const theme of ["light","dark"]){
    const filename=name+"-"+theme+".html";
    const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Studio reference</title><style>'+css+'</style></head><body><div class="sc-theme sc-native-workspace sc-studio-workspace" data-theme="'+theme+'"><main class="sc-main sc-a-main"><p class="sc-meta">Actual production React SSR · validated synthetic Last Sluice · static reference, not interactive browser evidence</p>'+body+'</main></div></body></html>';
    await writeFile(dir+"/"+filename,html);files[filename]=hash(html);
   }
   await writeFile(dir+"/manifest.json",JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA??"LOCAL",packageDigest:validation.package.digest,mode:"actual production React SSR, not interactive browser qualification",files},null,2));
  }
 },30000);
});
