import {describe,it,expect} from "vitest";
import type {ConnectionState,LiveSnapshot,ProjectionSnapshot,PlayerSnapshot} from "../../domain/live/contracts";
import {blackoutProjection} from "../../domain/map/projection";
import {confirmedOnline,visibleSnapshot,sameRenderedSnapshot,confirmedReceipt} from "./session-ui-state";
import {planVitalEdit,matchesVitalEdit,optimisticVitals} from "./optimistic-vitals";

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
 const cid="00000000-0000-0000-0000-000000000002",rid="00000000-0000-0000-0000-000000000003";
 const base:PlayerSnapshot={...p,character:{id:cid,canonical:true,sheet:{schemaVersion:2,hp:{current:76,max:80,temp:0},resources:[{id:rid,name:"Level 1",kind:"slot",level:1,max:4,current:4}]} as NonNullable<PlayerSnapshot["character"]>["sheet"]}};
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
  const slot=planVitalEdit(base,{kind:"resource",characterId:cid,resourceId:rid,current:3})!;
  const hp=planVitalEdit(base,{kind:"hp",characterId:cid,current:73,temp:0})!;
  const local=optimisticVitals(base,[hp,slot]) as PlayerSnapshot;
  expect(local.character?.sheet.resources[0]?.current).toBe(3);
  expect(local.character?.sheet.hp.current).toBe(73);
  expect(matchesVitalEdit(local,slot,"after")).toBe(true);
  expect(matchesVitalEdit(local,slot)).toBe(false);
  expect(base.character?.sheet.resources[0]?.current).toBe(4);
  expect(optimisticVitals({...base,id:cid},[hp,slot])).toEqual({...base,id:cid});
 });
 it("rejects invalid limits, unrelated roles, and unauthorized maximum changes",()=>{
  expect(planVitalEdit(base,{kind:"hp",characterId:cid,current:81,temp:0})).toBeNull();
  expect(planVitalEdit(base,{kind:"resource",characterId:cid,resourceId:rid,current:5})).toBeNull();
  expect(planVitalEdit(q,{kind:"hp",characterId:cid,current:73,temp:0})).toBeNull();
  const legacy:PlayerSnapshot={...base,character:{id:cid,sheet:base.character!.sheet}};
  expect(planVitalEdit(legacy,{kind:"hp",characterId:cid,current:73,temp:0,max:90})).toBeNull();
 });
});
