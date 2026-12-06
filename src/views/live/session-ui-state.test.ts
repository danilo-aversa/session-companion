import {describe,it,expect} from "vitest";
import type {ConnectionState,LiveSnapshot,ProjectionSnapshot,PlayerSnapshot} from "../../domain/live/contracts";
import {blackoutProjection} from "../../domain/map/projection";
import {confirmedOnline,visibleSnapshot,sameRenderedSnapshot,confirmedReceipt} from "./session-ui-state";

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
