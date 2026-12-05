import {describe,it,expect} from "vitest";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {renderToStaticMarkup} from "react-dom/server";
import {importCharacterBytes} from "../../domain/character/importer";
import {deriveCharacter} from "../../domain/character/rules";
import {initialCharacterSession,reduceCharacterSession,previewRest} from "../../domain/character/session";
import {CharacterSheet} from "./CharacterSheet";
import {CharacterList,CharacterArchiveSummary} from "./CharacterLibraryPrimitives";
import {Brand,DraftingField} from "..";
import type {CharacterRecord,CharacterSummary} from "../../domain/character/contracts";
import type {SheetSection} from "./SheetPrimitives";

const root="fixtures/iteration-c/";
const sha=(text:string)=>createHash("sha256").update(text).digest("hex");
const escapeText=(text:string)=>text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const files=["martial.json","caster.json","multiclass.json","foundry-14.371-dnd5e-6.1.2.synthetic.json"];
function documentHtml(title:string,css:string,body:string){
 return "<!doctype html><html lang='en'><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>"+escapeText(title)+"</title><style>body{margin:0}"+css+"\n.sc-c-reference-note{padding:10px 16px;color:var(--sc-muted);font-size:.84rem}</style>"+body+"</html>";
}
const noop=()=>{};
function reference(record:CharacterRecord,theme:"light"|"dark",section:SheetSection,session:boolean){
 const source=record.source;
 const state=session?initialCharacterSession(record,{id:source.id,revision:source.revision,sessionId:"demo-session"}):null;
 return renderToStaticMarkup(<div className="sc-theme sc-native-workspace sc-character-workspace" data-theme={theme}>
  <DraftingField/><header className="sc-header"><div className="sc-header-inner"><Brand title="Session Companion"/></div></header>
  <main className="sc-main sc-a-main"><p className="sc-c-reference-note">Actual fixture and rules renderer · static reference, not a live session.</p>
   <div className="sc-c-heading"><div className="sc-c-identity"><h1>{source.name}</h1><p className="sc-meta">{source.classes.map(c=>c.name+" "+c.level).join(" / ")} · {source.revision}</p><span className="sc-c-scope">{state?"Session · demo-session":"Archive · Read only"}</span></div></div>
   <CharacterSheet record={record} derived={deriveCharacter(source,state??undefined)} session={state} disabled={false} section={section} onSection={noop} onAction={noop} onRest={noop} onOverride={noop}/>
  </main></div>);
}
describe("Actual C character renderer references",()=>{
 it("binds martial, caster, multiclass and Foundry fixtures to real rules and produces inspectable static references",async()=>{
  const records:CharacterRecord[]=[];
  for(const name of files){
   const bytes=Uint8Array.from(await readFile(root+name));
   records.push(await importCharacterBytes(bytes,name.startsWith("foundry")?{id:"synthetic-foundry",revision:"r1",rules:"2024"}:undefined));
  }
  const [martial,caster,multi,foundry]=records;
  expect(records).toHaveLength(4);expect(martial!.source.name).toBe("Brann Vale");expect(caster!.source.name).toBe("Lyra Fen");
  expect(multi!.source.classes.length).toBeGreaterThan(1);expect(foundry!.origin).toBe("foundry");expect(foundry!.diagnostics.length).toBeGreaterThan(0);
  const scope={id:martial!.source.id,revision:martial!.source.revision,sessionId:"test-session"};
  const initial=initialCharacterSession(martial!,scope),next=reduceCharacterSession(martial!,initial,{kind:"hp",current:30,max:49,temp:3});
  expect(next.hp.current).toBe(30);expect(martial!.source.hp.current).toBe(32);
  expect(previewRest(martial!,next,"long").next.hp.current).toBe(49);
  const html=reference(martial!,"dark","overview",true);
  expect(html).toContain('aria-label="Increase HP"');expect(html).toContain('aria-label="Decrease HP"');expect(html).toContain("Brann Vale");
  const archive=reference(martial!,"light","overview",false);expect(archive).not.toContain('aria-label="Increase HP"');expect(archive).toContain("Archive · Read only");
  expect(reference(caster!,"dark","resources",true)).toContain("Spell slot 1");
  expect(reference(caster!,"dark","actions",true)).toContain("Spellcasting");
  expect(reference(foundry!,"light","overview",false)).toContain("Import diagnostics");
  if(process.env.QA_CANDIDATE_SHA||process.env.EXPECTED_SHA||process.env.SC_CHARACTER_PREVIEW==="1"){
   const css=(await Promise.all(["src/ui/styles.css","src/ui/reader.css","src/ui/character/character.css"].map(p=>readFile(p,"utf8")))).join("\n");
   const dir="qa-evidence/character-reference";await mkdir(dir,{recursive:true});
   const manifest:{candidate:string;mode:string;fixtureDigests:Record<string,string>;files:Record<string,string>}={candidate:process.env.QA_CANDIDATE_SHA??process.env.EXPECTED_SHA??"LOCAL",mode:"actual React static render using validated fixtures; not browser screenshot or interactive application",fixtureDigests:{},files:{}};
   for(const [index,record] of records.entries()){
    manifest.fixtureDigests[files[index]!]=record.digest;
    for(const theme of ["light","dark"] as const){
     for(const section of ["overview","actions","resources","inventory","notes"] as const){
      const name=record.source.id+"-"+theme+"-"+section+".html";
      const output=documentHtml(record.source.name+" · "+section,css,reference(record,theme,section,true));
      await writeFile(dir+"/"+name,output);manifest.files[name]=sha(output);
     }
    }
   }
   const rows:CharacterSummary[]=records.map(record=>({id:record.source.id,revision:record.source.revision,name:record.source.name,digest:record.digest,origin:record.origin,warnings:record.diagnostics.length}));
   for(const theme of ["light","dark"] as const){
    const name="library-"+theme+".html";
    const content=renderToStaticMarkup(<div className="sc-theme sc-native-workspace" data-theme={theme}><DraftingField/><header className="sc-header"><div className="sc-header-inner"><Brand title="Session Companion"/></div></header><main className="sc-main sc-a-main"><h1>Characters</h1><p className="sc-c-reference-note">Actual validated fixtures · static reference.</p><div className="sc-c-library-layout"><CharacterList items={rows} query="" onQuery={noop} selected={JSON.stringify([martial!.source.id,martial!.source.revision])} onSelect={noop}/><CharacterArchiveSummary record={martial!} sessions={[]} onOpen={noop} onSession={noop} onExport={noop} onOriginal={noop} onDelete={noop}/></div></main></div>);
    const output=documentHtml("Characters",css,content);await writeFile(dir+"/"+name,output);manifest.files[name]=sha(output);
   }
   const index="<!doctype html><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Character references</title><style>body{font:16px/1.6 system-ui,sans-serif;padding:24px;max-width:1000px;margin:auto;color:#dce4f7;background:#0c1020}a{color:#b4b9ff}li{padding:3px}</style><h1>Character renderer references</h1><p>Actual fixture data and rules, static HTML only. Resize the browser or open on a smartphone.</p><ul>"+Object.keys(manifest.files).map(name=>"<li><a href='"+name+"'>"+escapeText(name)+"</a></li>").join("")+"</ul>";
   await writeFile(dir+"/index.html",index);manifest.files["index.html"]=sha(index);
   await writeFile(dir+"/manifest.json",JSON.stringify(manifest,null,2));
  }
 },30000);
});
