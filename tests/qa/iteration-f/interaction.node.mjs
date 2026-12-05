import test from "node:test";
import assert from "node:assert/strict";
import {validatePackageArchive} from "../../../src/domain/adventure/package.ts";
import {publicContent} from "../../../src/domain/adventure/reader.ts";
import {initialMapState,reduceMapState} from "../../../src/domain/map/state.ts";
import {projectMap} from "../../../src/domain/map/projection.ts";
import {validateInteractionDocument} from "../../../src/domain/session-tools/validate.ts";
import {normalizedContext,initialToolSession,evaluateInteraction,validateCommand,transition,validateState,timerRemaining,disclosureView} from "../../../src/domain/session-tools/engine.ts";
import {TOOL_LIMITS} from "../../../src/domain/session-tools/contracts.ts";
import {sourceEntries as oldSource} from "../iteration-e/original-adventure.mjs";
import {packageBytes as legacy} from "../iteration-a/adventure-fixtures.mjs";
import {source,archive,hash,hashes,packageBytes,interactionDocument,key,secret,hiddenHandout,publicHandout,location,brief,forbidden,tool,command} from "./playable-fixture.mjs";
const error=e=>e?.name==="PackageError"&&typeof e.diagnostic?.code==="string"&&typeof e.diagnostic?.path==="string";
const ctx=async()=>{const p=await validatePackageArchive(packageBytes());return normalizedContext({adventure:p.adventure,sourceDigest:p.digest,sessionId:"qa-f-play"});};
const trigger=(actionId,override=false)=>({kind:"trigger",actionId,override});
const noLeak=v=>{const s=JSON.stringify(v);for(const x of forbidden)assert.ok(!s.includes(x),"Unauthorized private marker");};
const runner=(c,start=initialToolSession(c))=>{let state=start,undo=null;return {
 get state(){return state;},get undo(){return undo;},run(action,now=1700000000000){const cmd=validateCommand(command(state,action),c.adventure),r=transition(c,state,cmd,undo,now);if(r.kind==="applied"){state=r.state;undo=r.undo;}return r;},bad(action){const old=structuredClone(state);assert.throws(()=>this.run(action),error);assert.deepEqual(state,old);}
};};
test("F actual v3 package, native Reader/Map and v1/v2 exact compatibility",async()=>{
 const entries=source(),raw=archive(entries),p=await validatePackageArchive(raw);assert.equal(p.adventure.manifest.schemaVersion,3);assert.equal(p.digest,hash(raw));assert.deepEqual(hashes(p.files),hashes(entries));assert.deepEqual(p.adventure.interactions,interactionDocument());
 assert.equal(brief.scenes.reduce((n,[,x])=>n+x,0),75);
 const publicDto=publicContent(p.adventure);assert.ok(!Object.hasOwn(publicDto,"interactions"));noLeak(publicDto);
 for(const [bytes,version] of [[legacy(),1],[archive(oldSource()),2]]){const old=await validatePackageArchive(bytes);assert.equal(old.adventure.manifest.schemaVersion,version);assert.ok(!Object.hasOwn(old.adventure,"interactions"));assert.deepEqual(Buffer.from(old.bytes),Buffer.from(bytes));}
});
test("F playable beginning to end: gate conditions, ordered consequences, manual tools, explicit separate map/handout disclosure",async()=>{
 const c=await ctx(),r=runner(c),a=c.adventure,m=a.maps[0],mapScope={...key,mapId:m.id,sessionId:c.sessionId};
 const initial=initialMapState(mapScope,m),original=structuredClone(initial),base=structuredClone(r.state);
 assert.deepEqual(r.state.values,{"gate-open":false,pressure:0,flow:"blocked"});assert.deepEqual(disclosureView(a,r.state),{handouts:[],clocks:[]});
 const denied=r.run(trigger("unlock"));assert.equal(denied.kind,"condition-failed");assert.ok(denied.reasons.length);assert.deepEqual(r.state,base);
 r.bad(trigger("atomic-overflow"));r.bad(trigger("atomic-overflow",true));assert.deepEqual(r.state,base);
 assert.equal(evaluateInteraction(a.interactions.actions.find(x=>x.id==="unlock"),r.state.values).allowed,false);
 assert.equal(r.run(trigger("prime")).kind,"applied");assert.equal(r.state.values.pressure,1);r.run(trigger("prime"));assert.equal(r.state.values.pressure,2);
 r.run(trigger("unlock"));assert.equal(r.state.values["gate-open"],true);assert.deepEqual(initial,original);assert.equal(projectMap(m,initial).blackout,true);
 let map=reduceMapState(initial,m,{kind:"reveal",floorId:"ground",regionId:"pump"});map=reduceMapState(map,m,{kind:"blackout",value:false});map=reduceMapState(map,m,{kind:"send",floorId:"ground",camera:null});
 assert.ok(!projectMap(m,map).shapes.some(x=>x.kind==="door"));map=reduceMapState(map,m,{kind:"reveal",floorId:"ground",regionId:"filter"});assert.ok(projectMap(m,map).shapes.some(x=>x.kind==="door"));noLeak(projectMap(m,map));
 r.run({kind:"initiative-set",id:"rescue",entries:[{id:"b",label:"Player B",initiative:12,notes:"Tied first by manual choice"},{id:"a",label:"Player A",initiative:12,notes:""},{id:"c",label:"Player C",initiative:7,notes:"",entity:{type:"encounter",id:"rescue"}}]});
 assert.deepEqual(tool(r.state,"rescue").entries.map(x=>x.id),["b","a","c"]);for(let i=0;i<3;i++)r.run({kind:"initiative-step",id:"rescue",direction:1});assert.equal(tool(r.state,"rescue").round,2);assert.equal(tool(r.state,"rescue").turn,0);
 r.run({kind:"initiative-step",id:"rescue",direction:-1});assert.equal(tool(r.state,"rescue").round,1);assert.equal(tool(r.state,"rescue").turn,2);
 r.run({kind:"clock-step",id:"tide",delta:2});assert.equal(tool(r.state,"tide").value,2);assert.deepEqual(disclosureView(a,r.state).clocks,[]);
 r.run({kind:"timer-start",id:"breath"},1700000000000);assert.equal(timerRemaining(tool(r.state,"breath"),1700000020000),40000);r.run({kind:"timer-pause",id:"breath"},1700000020000);assert.equal(timerRemaining(tool(r.state,"breath"),1700000100000),40000);
 r.run({kind:"timer-start",id:"breath"},1700000100000);assert.equal(timerRemaining(tool(r.state,"breath"),1700000145000),0);assert.equal(r.state.values.flow,"blocked");assert.equal(r.state.values["gate-open"],true);
 r.run({kind:"journal-add",id:"log",entryId:"first",text:secret,context:{kind:"section",position:location}});r.run({kind:"journal-edit",id:"log",entryId:"first",text:secret+" updated"});
 r.run(trigger("bypass"));r.run(trigger("restore"));assert.equal(r.state.values.flow,"restored");assert.deepEqual(r.state.history.at(-1).requests,["evacuation"]);assert.deepEqual(disclosureView(a,r.state).handouts,[]);
 r.bad({kind:"undo"});r.bad({kind:"handout-publish",handoutId:"private-orders"});r.bad({kind:"handout-publish",handoutId:"evacuation",assetIds:["gauge"]});
 r.run({kind:"handout-publish",handoutId:"evacuation",assetIds:["notice-image"]});r.run({kind:"clock-publish",id:"tide"});
 const dto=disclosureView(a,r.state);assert.deepEqual(dto,{handouts:[{id:"evacuation",title:"Avviso del pontile",text:publicHandout,assetIds:["notice-image"]}],clocks:[{id:"tide",label:"Rising tide",value:2,segments:6}]});noLeak(dto);
 r.run({kind:"clock-step",id:"tide",delta:1});assert.equal(disclosureView(a,r.state).clocks[0].value,3);
 r.run({kind:"handout-revoke",handoutId:"evacuation"});r.run({kind:"clock-revoke",id:"tide"});assert.deepEqual(disclosureView(a,r.state),{handouts:[],clocks:[]});
 r.run({kind:"timer-reset",id:"breath"});assert.equal(timerRemaining(tool(r.state,"breath"),1700000300000),60000);
 assert.deepEqual(validateState(r.state,c),r.state);assert.equal(r.state.values.flow,"restored");assert.equal(r.state.history.filter(h=>h.kind==="trigger").length,5);
 assert.equal(hash(packageBytes()),c.sourceDigest);
});
test("F override bypasses predicate only, undo latest private trigger, stale transition never mutates",async()=>{
 const c=await ctx(),r=runner(c);r.run(trigger("unlock",true));assert.equal(r.state.values["gate-open"],true);assert.equal(r.state.history.at(-1).override,true);r.run({kind:"undo"});assert.equal(r.state.values["gate-open"],false);r.bad({kind:"undo"});r.bad(trigger("atomic-overflow",true));
 const before=structuredClone(r.state);assert.throws(()=>transition(c,r.state,{...command(r.state,trigger("prime")),expectedVersion:0},r.undo),error);assert.deepEqual(r.state,before);
 r.run(trigger("prime"));r.run({kind:"clock-step",id:"tide",delta:1});r.bad({kind:"undo"});
 r.run({kind:"pin",id:"tide"});assert.ok(r.state.pinned.includes("tide"));r.run({kind:"unpin",id:"tide"});assert.ok(!r.state.pinned.includes("tide"));
});
for(const [name,mutate] of [
 ["unknown schema",d=>d.schemaVersion=9],["duplicate variable",d=>d.variables.push(d.variables[0])],["prototype key",d=>d.variables[0].id="__proto__"],["counter initial overflow",d=>d.variables[1].initial=4],["enum initial absent",d=>d.variables[2].initial="absent"],["unknown predicate",d=>d.actions[0].condition.op="eval"],["empty predicate list",d=>d.actions[0].condition={op:"all",conditions:[]}],["predicate depth",d=>{let p={op:"eq",variableId:"gate-open",value:true};for(let i=0;i<7;i++)p={op:"not",condition:p};d.actions[0].condition=p;}],["predicate node count",d=>{const p={op:"eq",variableId:"gate-open",value:true};d.actions[0].condition={op:"all",conditions:Array.from({length:16},()=>({op:"any",conditions:Array(16).fill(p)}))};}],["noninteger comparison",d=>d.actions[0].condition={op:"gte",variableId:"gate-open",value:1}],["unknown variable",d=>d.actions[0].effects[0].variableId="absent"],["wrong effect type",d=>d.actions[0].effects=[{op:"set",variableId:"gate-open",value:1}]],["script effect",d=>d.actions[0].effects=[{op:"script",source:"void 0"}]],["recursive trigger",d=>d.actions[0].effects=[{op:"trigger",actionId:"prime"}]],["private handout request",d=>d.actions[0].effects=[{op:"request-disclosure",handoutId:"private-orders"}]],["missing element",d=>d.actions[1].context.elementId="absent"],["missing section",d=>d.actions[0].context.position.sectionId="absent"],["missing region",d=>d.actions[2].context.ref.regionId="absent"],["missing entity",d=>d.actions[5].context.ref.id="absent"],["extra fields",d=>d.actions[0].effect="bad"],["too many effects",d=>d.actions[0].effects=Array(17).fill(d.actions[0].effects[0])],["timer overflow",d=>d.utilities.find(t=>t.kind==="timer").durationMs=86400001],["clock zero",d=>d.utilities.find(t=>t.kind==="clock").segments=0],["duplicate utility",d=>d.utilities.push(d.utilities[0])],["utility count",d=>d.utilities=Array.from({length:33},(_,i)=>({kind:"journal",id:"j"+i,label:"Journal"}))]
])test("F package rejects "+name,async()=>{const files=source(),d=interactionDocument();mutate(d);files.set("interactions/session.json",Buffer.from(JSON.stringify(d)));await assert.rejects(validatePackageArchive(archive(files)),error);});
test("F command/state strictness and limits; no active utility scripts or arbitrary state",async()=>{
 const c=await ctx(),r=runner(c),a=c.adventure;
 for(const action of [{kind:"trigger",actionId:"prime",override:false,extra:"x"},{kind:"trigger",actionId:"absent",override:true},{kind:"clock-step",id:"tide",delta:7},{kind:"clock-step",id:"tide",delta:-1},{kind:"initiative-step",id:"rescue",direction:0},{kind:"initiative-step",id:"rescue",direction:1},{kind:"journal-edit",id:"log",entryId:"missing",text:"x"},{kind:"journal-add",id:"log",entryId:"x",text:"x".repeat(4097)},{kind:"timer-start",id:"tide"},{kind:"add-tool",config:{kind:"script",id:"x",label:"x"}},{kind:"add-tool",config:{kind:"journal",id:"log",label:"duplicate"}}])r.bad(action);
 for(let i=0;i<50;i++){r.run({kind:"clock-step",id:"tide",delta:i%2?-1:1});}
 assert.equal(r.state.values.pressure,0);assert.equal(tool(r.state,"tide").value,0);
 for(let i=0;i<TOOL_LIMITS.history+4;i++)r.run({kind:"clock-reset",id:"tide"});
 assert.equal(r.state.history.length,TOOL_LIMITS.history);assert.equal(r.state.history.at(-1).version,r.state.version);
 for(const bad of [{...r.state,sourceDigest:"0".repeat(64)},{...r.state,values:{...r.state.values,pressure:999}},{...r.state,publishedHandouts:[{id:"private-orders",assetIds:[]}]},{...r.state,publishedHandouts:[{id:"evacuation",assetIds:["gauge"]}]},{...r.state,tools:r.state.tools.slice(1)},{...r.state,scope:{...r.state.scope,sessionId:"foreign"}}])assert.throws(()=>validateState(bad,c),error);
 assert.throws(()=>validateInteractionDocument({...interactionDocument(),variables:[]},a),error);
});
