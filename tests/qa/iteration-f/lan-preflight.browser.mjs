// Transport capability preflight ONLY: real browser peer connections and actual
// offer/answer exchange. No application authority, UI join, auth or physical LAN claim.
import {test,expect} from "@playwright/test";
import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
const labels=["host","reader","projection","player-a","player-b","player-c"];
const dims=[[1440,900],[820,1180],[1280,720],[390,844],[390,844],[390,844]];
const p95=a=>[...a].sort((a,b)=>a-b)[Math.ceil(a.length*.95)-1];
async function install(page){
 await page.evaluate(()=>{
  const peers=new Map();
  const waitIce=pc=>new Promise((resolve,reject)=>{
   const done=()=>{clearTimeout(timer);pc.removeEventListener("icegatheringstatechange",check);resolve();};
   const check=()=>{if(pc.iceGatheringState==="complete")done();};
   const timer=setTimeout(()=>{pc.removeEventListener("icegatheringstatechange",check);reject(Error("ICE gathering incomplete"));},15000);
   pc.addEventListener("icegatheringstatechange",check);check();
  });
  const bind=(row,channel)=>{
   row.channel=channel;channel.binaryType="arraybuffer";
   channel.addEventListener("message",event=>{
    if(typeof event.data!=="string"){row.invalid++;return;}
    let payload;try{payload=JSON.parse(event.data);}catch{row.invalid++;return;}
    if(payload.peer!==row.peer||!Number.isSafeInteger(payload.seq)||payload.seq<0){row.invalid++;return;}
    row.received.push(payload.seq);
    if(row.role==="guest"){if(payload.kind!=="ping"){row.invalid++;return;}channel.send(JSON.stringify({kind:"pong",peer:row.peer,seq:payload.seq}));}
    else if(payload.kind==="pong"&&row.sent.has(payload.seq)){row.roundTrips.push(performance.now()-row.sent.get(payload.seq));row.sent.delete(payload.seq);}
    else row.invalid++;
   });
   channel.addEventListener("close",()=>{row.closed=true;});
   channel.addEventListener("error",()=>{row.errors++;});
  };
  const make=(peer,role)=>{
   if(peers.has(peer))throw Error("Duplicate preflight peer");
   const pc=new RTCPeerConnection({iceServers:[],iceTransportPolicy:"all",bundlePolicy:"max-bundle"});
   const row={peer,role,pc,channel:null,received:[],sent:new Map(),roundTrips:[],closed:false,invalid:0,errors:0};peers.set(peer,row);
   if(role==="host")bind(row,pc.createDataChannel("qa-direct",{ordered:true}));
   else pc.addEventListener("datachannel",event=>bind(row,event.channel));
   return row;
  };
  window.__qaLan={
   async offer(peer){const {pc}=make(peer,"host");await pc.setLocalDescription(await pc.createOffer());await waitIce(pc);return pc.localDescription.toJSON();},
   async answer(peer,offer){const {pc}=make(peer,"guest");await pc.setRemoteDescription(offer);await pc.setLocalDescription(await pc.createAnswer());await waitIce(pc);return pc.localDescription.toJSON();},
   async accept(peer,answer){await peers.get(peer).pc.setRemoteDescription(answer);},
   state(peer){const row=peers.get(peer);return {connection:row.pc.connectionState,ice:row.pc.iceConnectionState,gathering:row.pc.iceGatheringState,channel:row.channel?.readyState??null,closed:row.closed,invalid:row.invalid,errors:row.errors,received:[...row.received],pending:row.sent.size,roundTrips:[...row.roundTrips]};},
   async path(peer){const row=peers.get(peer),stats=await row.pc.getStats();let pair;
    for(const s of stats.values())if(s.type==="transport"&&s.selectedCandidatePairId)pair=stats.get(s.selectedCandidatePairId);
    if(!pair)for(const s of stats.values())if(s.type==="candidate-pair"&&s.nominated&&s.state==="succeeded"){pair=s;break;}
    if(!pair)return null;const local=stats.get(pair.localCandidateId),remote=stats.get(pair.remoteCandidateId);
    // Never return candidate addresses, SDP, ufrags, fingerprints or credentials.
    return {selected:true,state:pair.state,localType:local?.candidateType??null,remoteType:remote?.candidateType??null,protocol:local?.protocol??null,bytesSent:pair.bytesSent??null,bytesReceived:pair.bytesReceived??null,configuredServers:row.pc.getConfiguration().iceServers.length};
   },
   send(peer,seq){const row=peers.get(peer);if(row.channel?.readyState!=="open")throw Error("Direct channel not open");if(row.channel.bufferedAmount>65536)throw Error("Preflight channel backpressure");row.sent.set(seq,performance.now());row.channel.send(JSON.stringify({kind:"ping",peer,seq}));},
   close(peer){const row=peers.get(peer);row.channel?.close();row.pc.close();},
   closeAll(){for(const row of peers.values()){row.channel?.close();row.pc.close();}}
  };
 });
}
test("LAN preflight real browser-native direct star transport, six contexts and fresh re-pair",async({browser},info)=>{
 test.setTimeout(180000);const devices=[],paths=[],measurements=[],external=[],checks=[];
 const base=info.project.use.baseURL,origin=new URL(base).origin;
 try{
  for(let i=0;i<labels.length;i++){
   const context=await browser.newContext({viewport:{width:dims[i][0],height:dims[i][1]}}),page=await context.newPage();devices.push({page,context});
   context.on("request",r=>{const url=new URL(r.url());if(/^https?:$/.test(url.protocol)&&url.origin!==origin)external.push(labels[i]);});
   await page.goto(base);await expect(page.locator("main")).toBeAttached({timeout:30000});
   assert.ok(await page.evaluate(()=>isSecureContext&&typeof RTCPeerConnection==="function"),"Secure origin and real WebRTC required");
   await install(page);
  }
  const [host,...guests]=devices.map(x=>x.page);
  async function connect(guest,peer){
   // SDP/ICE is passed through test runner memory only. This is a signaling
   // capability probe, not the product's invitation/approval mechanism.
   try{const offer=await host.evaluate(peer=>window.__qaLan.offer(peer),peer);const answer=await guest.evaluate(({peer,offer})=>window.__qaLan.answer(peer,offer),{peer,offer});await host.evaluate(({peer,answer})=>window.__qaLan.accept(peer,answer),{peer,answer});}
   catch{assert.fail("Actual offer/answer or ICE gathering failed for "+peer);}
   await expect.poll(()=>host.evaluate(peer=>window.__qaLan.state(peer).channel,peer),{timeout:20000}).toBe("open");
   await expect.poll(()=>guest.evaluate(peer=>window.__qaLan.state(peer).channel,peer),{timeout:20000}).toBe("open");
   for(const [role,p] of [["host",host],["guest",guest]]){
    // WebKit can open SCTP before its selected ICE stats report succeeded. Require actual stable stats, not an instantaneous transitional read.
    let path;await expect.poll(async()=>{path=await p.evaluate(peer=>window.__qaLan.path(peer),peer);return Boolean(path?.selected&&path.state==="succeeded"&&path.localType&&path.remoteType);},{timeout:20000}).toBe(true);paths.push({peer,role,path});assert.ok(path?.selected,"Selected ICE path must be observed, not inferred");
    assert.equal(path.configuredServers,0);assert.equal(path.state,"succeeded");assert.ok(["host","prflx"].includes(path.localType)&&["host","prflx"].includes(path.remoteType),"No relay, external reflexive address or missing candidate evidence");
   }
  }
  await Promise.all(guests.map((guest,i)=>connect(guest,labels[i+1])));
  checks.push("five real direct peer connections with selected candidate pairs, zero configured ICE servers");
  for(let seq=0;seq<50;seq++){
   await host.evaluate(({peers,seq})=>{for(const peer of peers)window.__qaLan.send(peer,seq);},{peers:labels.slice(1),seq});
   await expect.poll(()=>host.evaluate(peers=>peers.map(p=>window.__qaLan.state(p).received.length),labels.slice(1)),{timeout:10000}).toEqual(Array(5).fill(seq+1));
  }
  const expected=Array.from({length:50},(_,i)=>i);
  for(let i=0;i<guests.length;i++){
   const peer=labels[i+1],received=await guests[i].evaluate(peer=>window.__qaLan.state(peer),peer),sent=await host.evaluate(peer=>window.__qaLan.state(peer),peer);
   assert.deepEqual(received.received,expected);assert.deepEqual(sent.received,expected);assert.equal(sent.pending,0);assert.equal(sent.invalid+sent.errors+received.invalid+received.errors,0);assert.equal(sent.roundTrips.length,50);
   measurements.push({peer,roundTripP95Ms:p95(sent.roundTrips),samples:50});
  }
  checks.push("250 actual round trips, unique per-channel synthetic sequence and no cross-peer message; transport-only timing");
  await host.evaluate(()=>window.__qaLan.close("projection"));
  await expect.poll(()=>guests[1].evaluate(()=>window.__qaLan.state("projection").channel),{timeout:20000}).toBe("closed");
  await host.evaluate(()=>window.__qaLan.send("reader",50));await expect.poll(()=>host.evaluate(()=>window.__qaLan.state("reader").received.length)).toBe(51);
  await connect(guests[1],"projection-repaired");await host.evaluate(()=>window.__qaLan.send("projection-repaired",0));
  await expect.poll(()=>host.evaluate(()=>window.__qaLan.state("projection-repaired").received)).toEqual([0]);assert.deepEqual(await guests[1].evaluate(()=>window.__qaLan.state("projection-repaired").received),[0]);
  // Native WebKit close notification is asynchronous. Fence the old PC immediately,
  // require its send path to reject, then wait for the real channel closed state.
  assert.equal(await host.evaluate(()=>window.__qaLan.state("projection").connection),"closed");
  assert.equal(await host.evaluate(()=>{try{window.__qaLan.send("projection",999);return "accepted";}catch{return "rejected";}}),"rejected");
  await expect.poll(()=>host.evaluate(()=>window.__qaLan.state("projection").channel),{timeout:20000}).toBe("closed");checks.push("actual channel close leaves other peer active; fresh ICE pairing new channel, old closed");
  assert.deepEqual(external,[],"Unexpected third-party HTTP(S) request during transport probe");
 }finally{
  const dir=join("test-results","qa-lan-preflight",info.project.name);await mkdir(dir,{recursive:true});
  await writeFile(join(dir,"safe-transport.json"),JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA??"UNDECLARED",browser:info.project.name,browserVersion:browser.version(),checks,paths,measurements,external,scope:"Actual direct WebRTC transport in six contexts on one runner, test-only in-memory signaling; app authorization/authority, physical LAN, Wi-Fi isolation and offline first-use NOT_RUN."},null,2));
  await Promise.allSettled(devices.map(async d=>{await d.page.evaluate(()=>window.__qaLan?.closeAll());await d.context.close();}));
 }
});
