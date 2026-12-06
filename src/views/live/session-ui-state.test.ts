import {describe,it,expect,beforeAll} from "vitest";
import {readFileSync} from "node:fs";
import {importCharacterBytes} from "../../domain/character/importer";
import {initialCharacterSession} from "../../domain/character/session";
import {createCanonicalBinding} from "../../domain/character/canonical-live";
import {validateSharedSheet} from "../../domain/live/validate";
import type {ConnectionState,LiveSnapshot,ProjectionSnapshot,PlayerSnapshot} from "../../domain/live/contracts";
import {blackoutProjection} from "../../domain/map/projection";
import {confirmedOnline,visibleSnapshot,sameRenderedSnapshot,confirmedReceipt} from "./session-ui-state";
import {planVitalEdit,matchesVitalEdit,optimisticVitals,replayVitalEdits} from "./optimistic-vitals";

const id="00000000-0000-0000-0000-000000000001";
const p:PlayerSnapshot={id,version:3,status:"active",capability:"player",character:null};
const q:ProjectionSnapshot={id,version:3,status:"active",capability:"projection",projection:blackoutProjection()};
const state=(snapshot:LiveSnapshot|null,status:ConnectionState["status"]="confirmed"):ConnectionState=>({status,snapshot,pending:null});
describe("Live UI presentation gates",()=>{
 it("requires confirmed snapshot and fresh network",()=>{expect(confirmedOnline(state(p),true,true)).toBe(true);expect(confirmedOnline(state(p),false,true)).toBe(false);expect(confirmedOnline(state(p),true,false)).toBe(false);expect(confirmedOnline(state(null),true,true)).toBe(false);expect(confirmedOnline(state(p,"stale"),true,true)).toBe(false);});
 it("never retains denied or connecting data, or stale projection",()=>{expect(visibleSnapshot(state(p,"denied"))).toBeNull();expect(visibleSnapshot(state(p,"connecting"))).toBeNull();expect(visibleSnapshot(state(q,"stale"))).toBeNull();expect(visibleSnapshot(state(p,"stale"))).toBe(p);});
 it("rejects older rendered version or different role/session",()=>{expect(sameRenderedSnapshot(p,state(p))).toBe(true);expect(sameRenderedSnapshot(p,state({...p,version:4}))).toBe(false);expect(sameRenderedSnapshot(p,state(q))).toBe(false);expect(sameRenderedSnapshot(p,state({...p,id:"00000000-0000-0000-0000-000000000002"}))).toBe(false);expect(sameRenderedSnapshot(p,state(p,"stale"))).toBe(false);});
 it("requires receipt version and current authorized scope before reporting success",()=>{expect(confirmedReceipt({kind:"applied",version:3},state(p),id)).toBe(true);expect(confirmedReceipt({kind:"duplicate",version:2},state(p),id)).toBe(true);expect(confirmedReceipt({kind:"applied",version:4},state(p),id)).toBe(false);expect(confirmedReceipt({kind:"conflict",version:3},state(p),id)).toBe(false);expect(confirmedReceipt({kind:"applied",version:3},state(p,"stale"),id)).toBe(false);expect(confirmedReceipt({kind:"applied",version:3},state(p),"other")).toBe(false);});
});

describe("Player optimistic HP and spell slots",()=>{
 const cid="00000000-0000-0000-0000-000000000002";let rid:string,base:PlayerSnapshot;
 beforeAll(async()=>{
  const raw=JSON.parse(readFileSync("fixtures/iteration-c/foundry-14.371-dnd5e-6.1.2.synthetic.json","utf8"));
  raw.system.attributes.hp={...raw.system.attributes.hp,max:80,value:76,temp:0};raw.system.spells.spell1={value:4,override:4};
  const record=await importCharacterBytes(new TextEncoder().encode(JSON.stringify(raw)),{id:"ui-state",revision:"r1",rules:"2024"});
  const state=initialCharacterSession(record,{id:record.source.id,revision:record.source.revision,sessionId:"qa"}),{sheet}=createCanonicalBinding(record,state,cid);
  const slot=sheet.resources.find(r=>r.kind==="slot"&&r.level===1);
  expect(slot).toMatchObject({max:4,current:4});rid=slot!.id;
  base={...p,character:{id:cid,canonical:true,sheet:validateSharedSheet(sheet)}};
 });
 it("shows a series of HP edits immediately without modifying the confirmed version or snapshot",()=>{
  const first=planVitalEdit(base,{kind:"hp",characterId:cid,current:73,temp:0})!;
  expect(matchesVitalEdit(base,first)).toBe(true);
  const local=optimisticVitals(base,[first]) as PlayerSnapshot;
  expect(local.character?.sheet.hp.current).toBe(73);
  const second=planVitalEdit(local,{kind:"hp",characterId:cid,current:70,temp:0})!;
  expect(matchesVitalEdit(base,second)).toBe(false);
  expect(matchesVitalEdit(local,second)).toBe(true);
  expect(matchesVitalEdit(local,first,"after")).toBe(true);
  const queued=optimisticVitals(base,[first,second]) as PlayerSnapshot;
  expect(queued.character?.sheet.hp.current).toBe(70);
  expect(queued.version).toBe(base.version);
  expect(base.character?.sheet.hp.current).toBe(76);
  expect(optimisticVitals(base,[])).toBe(base);
 });
 it("keeps slot and HP projections independent and stops at mismatched confirmed preimages",()=>{
  const hp=planVitalEdit(base,{kind:"hp",characterId:cid,current:73,temp:0})!;
  const afterHp=optimisticVitals(base,[hp]);
  const slot=planVitalEdit(afterHp,{kind:"resource",characterId:cid,resourceId:rid,current:3})!;
  const independentlyPlanned=planVitalEdit(base,{kind:"resource",characterId:cid,resourceId:rid,current:3})!;
  expect(replayVitalEdits(base,[hp,independentlyPlanned])).toEqual({snapshot:afterHp,complete:false});
  expect(replayVitalEdits(afterHp,[hp,slot]).complete).toBe(true);
  const local=optimisticVitals(base,[hp,slot]) as PlayerSnapshot;
  expect(local.character?.sheet.resources.find(r=>r.id===rid)?.current).toBe(3);
  expect(local.character?.sheet.hp.current).toBe(73);
  expect(matchesVitalEdit(local,slot,"after")).toBe(true);
  expect(matchesVitalEdit(local,slot)).toBe(false);
  expect(base.character?.sheet.resources.find(r=>r.id===rid)?.current).toBe(4);
  expect(optimisticVitals({...base,id:cid},[hp,slot])).toEqual({...base,id:cid});
 });
 it("rejects invalid limits, unrelated roles, and unauthorized maximum changes",()=>{
  expect(planVitalEdit(base,{kind:"hp",characterId:cid,current:81,temp:0})).toBeNull();
  expect(planVitalEdit(base,{kind:"resource",characterId:cid,resourceId:rid,current:5})).toBeNull();
  const hp=planVitalEdit(base,{kind:"hp",characterId:cid,current:73,temp:0})!;
  const conflict:PlayerSnapshot={...base,character:{...base.character!,sheet:{...base.character!.sheet,hp:{...base.character!.sheet.hp,current:75}}}};
  expect(replayVitalEdits(conflict,[hp])).toEqual({snapshot:conflict,complete:false});
  expect(planVitalEdit(q,{kind:"hp",characterId:cid,current:73,temp:0})).toBeNull();
  const legacy:PlayerSnapshot={...base,character:{id:cid,sheet:base.character!.sheet}};
  expect(planVitalEdit(legacy,{kind:"hp",characterId:cid,current:73,temp:0,max:90})).toBeNull();
 });
});
