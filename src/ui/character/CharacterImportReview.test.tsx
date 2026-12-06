import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {readFile} from "node:fs/promises";
import {importCharacterBytes,nativeBytes,originalBytes,resourceReviewDiagnostics} from "../../domain/character/importer";
import {deriveCharacter} from "../../domain/character/rules";
import {initialCharacterSession,reduceCharacterSession} from "../../domain/character/session";
import {CharacterImportReview,formulaDiagnostics,reviewedSource} from "./CharacterImportReview";
describe("explicit character import review",()=>{
 async function partial(){
  const raw=JSON.parse(await readFile("fixtures/iteration-c/foundry-14.371-dnd5e-6.1.2.synthetic.json","utf8"));
  raw.system.attributes.hp.max=null;raw.system.attributes.ac.override=null;raw.system.attributes.movement={units:"ft"};raw.items[2].system.uses.max="@classes.wizard.levels";
  const bytes=new TextEncoder().encode(JSON.stringify(raw));
  return {bytes,record:await importCharacterBytes(bytes,{id:"review-synthetic",revision:"r1",rules:"2024"})};
 }
 it("shows critical availability, never evaluates formulas, and retains exact original",async()=>{
  const {record,bytes}=await partial();
  const formulas=formulaDiagnostics(record);expect(formulas).toHaveLength(1);
  const html=renderToStaticMarkup(<CharacterImportReview record={record} disabled={false} onSave={()=>{}}/>);
  expect(html).toContain("Maximum HP");expect(html).toContain("Unavailable");expect(html).toContain("Unresolved resource formulas (1)");expect(html).not.toContain("PRIVATE SOURCE ONLY");
  const source=reviewedSource(record,"r2",{hpMax:"27",ac:"15",initiative:"2",speed:"30"},"Synthetic manually verified",{[formulas[0]!.path]:{name:"Wand charges",max:"5",current:"2",reset:"none",visibility:"private"}});
  const corrected=await importCharacterBytes(nativeBytes(source)),derived=deriveCharacter(corrected.source);
  expect([derived.hpMax.value,derived.ac.value,derived.initiative.value,derived.speed.value]).toEqual([27,15,2,30]);
  expect(record.source.hp.max).toBeNull();expect(record.source.hp.current).toBe(18);expect(originalBytes(record)).toEqual(bytes);
  const scope={id:source.id,revision:"r2",sessionId:"local"},initial=initialCharacterSession(corrected,scope);
  expect(initial.hp).toEqual({max:27,current:18,temp:2});expect(initial.resources.find(x=>x.name==="Wand charges")).toMatchObject({max:5,current:2,reset:"none",visibility:"private"});
  expect(reduceCharacterSession(corrected,initial,{kind:"hp",max:27,current:17,temp:2}).hp.current).toBe(17);
 });
 it("supports omitted actor and item pools without inventing their numerical values",async()=>{
  const raw=JSON.parse(await readFile("fixtures/iteration-c/foundry-14.371-dnd5e-6.1.2.synthetic.json","utf8"));
  raw.system.resources={primary:{label:"Synthetic pool",max:"@level",value:1}};
  raw.items[2].system.uses.max="@classes.wizard.levels";
  const record=await importCharacterBytes(new TextEncoder().encode(JSON.stringify(raw)),{id:"review-pools",revision:"r1",rules:"2024"});
  const candidates=resourceReviewDiagnostics(record);
  const pool=candidates.find(d=>d.path.startsWith("foundry/resources/primary/"));
  expect(pool).toBeDefined();
  const html=renderToStaticMarkup(<CharacterImportReview record={record} disabled={false} onSave={()=>{}}/>);
  expect(html).toContain("Unresolved resource pools");
  const source=reviewedSource(record,"r2",{},"Verified manually",{[pool!.path]:{name:"Synthetic pool",max:"4",current:"1",reset:"short",visibility:"player"}});
  expect(source.resources.find(r=>r.name==="Synthetic pool")).toMatchObject({max:4,current:1,reset:"short",visibility:"player"});
 });
 it("rejects overwrite, inconsistent HP, formulas and unrecognized resource corrections",async()=>{
  const {record}=await partial();
  expect(()=>reviewedSource(record,"r1",{hpMax:"27"},"review",{})).toThrow();
  expect(()=>reviewedSource(record,"r2",{hpMax:"10"},"review",{})).toThrow();
  expect(()=>reviewedSource(record,"r2",{hpMax:"@level"},"review",{})).toThrow();
  expect(()=>reviewedSource(record,"r2",{},"review",{"not-a-diagnostic":{name:"Unknown",max:"3",current:"1",reset:"none",visibility:"private"}})).toThrow();
 });
});
