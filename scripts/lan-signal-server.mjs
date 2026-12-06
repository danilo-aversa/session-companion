// Ephemeral rendezvous only: encrypted offer/answer, no database or game payload endpoints.
// Loopback by default. Hosted binding is explicit; public HTTPS terminates at the approved edge.
import {createServer} from "node:http";
import {createHash,timingSafeEqual} from "node:crypto";
const allowed=process.env.SC_SIGNAL_ALLOWED_ORIGIN??"http://127.0.0.1:4183";
const bind=process.env.SC_SIGNAL_BIND??"127.0.0.1";
const port=Number(process.env.SC_SIGNAL_PORT??process.env.PORT??4184);
const origin=new URL(allowed);
if(origin.origin!==allowed||origin.username||origin.password||!(origin.protocol==="https:"||origin.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(origin.hostname)))throw Error("Invalid SC_SIGNAL_ALLOWED_ORIGIN");
if(!["127.0.0.1","0.0.0.0"].includes(bind)||bind==="0.0.0.0"&&origin.protocol!=="https:"||!Number.isInteger(port)||port<1||port>65535)throw Error("Invalid hosted signaling configuration");
const rooms=new Map(),tables=new Map(),rates=new Map(),MAX=128*1024;
const pub=v=>typeof v==="string"&&/^04[0-9a-f]{128}$/.test(v);
const hash=value=>createHash("sha256").update(value).digest("hex");
const same=(a,b)=>typeof a==="string"&&typeof b==="string"&&a.length===64&&b.length===64&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const id=v=>typeof v==="string"&&/^[a-f0-9]{32}$/.test(v);
const digest=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const encrypted=v=>typeof v==="string"&&v.length>=32&&v.length<=120000&&/^[A-Za-z0-9_-]+$/.test(v);
function sweep(){const now=Date.now();for(const [k,v] of rooms)if(v.expires<=now)rooms.delete(k);for(const [k,v] of tables){if(v.expires<=now){tables.delete(k);continue}for(const [cid,c] of v.claims)if(c.expires<=now)v.claims.delete(cid)}for(const [k,v] of rates)if(v.until<=now)rates.delete(k)}
function limited(key,cap){const now=Date.now();let row=rates.get(key);if(!row||row.until<=now){if(rates.size>=2048)return true;row={until:now+60000,count:0};rates.set(key,row)}return ++row.count>cap}
async function body(req){if(req.headers["content-type"]?.split(";")[0]!=="application/json")throw Error("JSON required");const n=req.headers["content-length"];if(n!==undefined&&(!/^\d+$/.test(n)||Number(n)>MAX))throw Error("body limit");const chunks=[];let total=0;for await(const chunk of req){total+=chunk.length;if(total>MAX)throw Error("body limit");chunks.push(chunk)}return JSON.parse(Buffer.concat(chunks).toString("utf8"))}
function fields(value,names){return value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===names.length&&names.every(k=>Object.hasOwn(value,k))}
const server=createServer({requestTimeout:10000,headersTimeout:5000,connectionsCheckingInterval:1000,keepAliveTimeout:5000},async(req,res)=>{
 res.setHeader("Cache-Control","no-store");res.setHeader("Content-Type","application/json");res.setHeader("X-Content-Type-Options","nosniff");
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))};
 const match=/^\/rooms\/([a-f0-9]{32})(?:\/(offer|answer))?$/.exec(req.url??"");
 const tableMatch=/^\/tables\/([a-f0-9]{32})(?:\/claims(?:\/([a-f0-9]{32})(?:\/(offer|answer))?)?)?$/.exec(req.url??"");
 const health=req.url==="/health"||req.url==="/health/table-v1";
 const readiness=()=>req.url==="/health/table-v1"?{ok:true,protocol:"sc-table-v1"}:{ok:true};
 const known=health||req.url==="/rooms"||!!match||req.url==="/tables"||!!tableMatch;
 if(!known)return send(404,{ok:false});
 if(health&&req.method==="GET"&&!req.headers.origin)return send(200,readiness());
 if(req.headers.origin!==allowed)return send(403,{ok:false});
 res.setHeader("Access-Control-Allow-Origin",allowed);res.setHeader("Vary","Origin");res.setHeader("Access-Control-Allow-Methods","GET,POST,PUT,DELETE,OPTIONS");res.setHeader("Access-Control-Allow-Headers","Authorization,Content-Type");
 if(req.method==="OPTIONS"){res.statusCode=204;return res.end()}
 if(health&&req.method==="GET")return send(200,readiness());
 // Never trust client-supplied forwarding headers. Behind an edge, quotas may
 // aggregate clients into one bucket; this deliberately fails closed.
 sweep();const addr=req.socket.remoteAddress??"unknown";if(limited(addr+":request",1500))return send(429,{ok:false});
 const auth=typeof req.headers.authorization==="string"&&/^Bearer [a-f0-9]{64}$/.test(req.headers.authorization)?req.headers.authorization.slice(7):null;if(!auth)return send(403,{ok:false});const fingerprint=hash(auth);
 try{
 if(req.url==="/tables"&&req.method==="POST"){
  if(limited(addr+":create",12)||tables.size>=16)return send(429,{ok:false});const x=await body(req);sweep();
  if(tables.size>=16)return send(429,{ok:false});
  if(!fields(x,["table","guestHash","publicKey","tag"])||!id(x.table)||!digest(x.guestHash)||!pub(x.publicKey)||!digest(x.tag)||tables.has(x.table))return send(400,{ok:false});
  tables.set(x.table,{hostHash:fingerprint,guestHash:x.guestHash,publicKey:x.publicKey,tag:x.tag,expires:Date.now()+600000,claims:new Map()});return send(201,{ok:true});
 }
 if(tableMatch){
  const [,tid,cid,part]=tableMatch,table=tables.get(tid);if(!table)return send(404,{ok:false});
  const owner=same(fingerprint,table.hostHash),holder=same(fingerprint,table.guestHash),base="/tables/"+tid,collection=base+"/claims";
  if(req.url===base){
   if(req.method==="GET"&&holder)return send(200,{publicKey:table.publicKey,tag:table.tag,expires:table.expires});
   if(req.method==="PUT"&&owner){table.expires=Date.now()+600000;return send(200,{expires:table.expires})}
   if(req.method==="DELETE"&&owner){tables.delete(tid);return send(200,{ok:true})}
   return send(403,{ok:false});
  }
  if(req.url===collection){
   if(req.method==="GET"&&owner)return send(200,{claims:[...table.claims].map(([id,c])=>({id,publicKey:c.publicKey,request:c.request,phase:c.answer?"answered":c.offer?"offered":"requested"}))});
   if(req.method==="POST"&&holder){
    if(limited(addr+":claim",24)||table.claims.size>=12)return send(429,{ok:false});const x=await body(req);
    if(tables.get(tid)!==table||table.expires<=Date.now())return send(404,{ok:false});
    if(table.claims.size>=12)return send(429,{ok:false});
    if(!fields(x,["claim","guestHash","publicKey","request"])||!id(x.claim)||!digest(x.guestHash)||!pub(x.publicKey)||!encrypted(x.request)||x.request.length>4096||table.claims.has(x.claim))return send(400,{ok:false});
    table.claims.set(x.claim,{guestHash:x.guestHash,publicKey:x.publicKey,request:x.request,offer:null,answer:null,expires:Math.min(table.expires,Date.now()+120000)});return send(201,{ok:true});
   }
   return send(403,{ok:false});
  }
  const claim=table.claims.get(cid);if(!claim)return send(404,{ok:false});
  const guest=same(fingerprint,claim.guestHash);
  if(!part&&req.method==="DELETE"&&(owner||guest)){table.claims.delete(cid);return send(200,{ok:true})}
  if(part==="offer"&&req.method==="GET"&&guest)return send(200,{value:claim.offer});
  if(part==="answer"&&req.method==="GET"&&owner)return send(200,{value:claim.answer});
  if(req.method==="PUT"&&(part==="offer"&&owner||part==="answer"&&guest)){
   const x=await body(req);if(tables.get(tid)!==table||table.claims.get(cid)!==claim||claim.expires<=Date.now())return send(404,{ok:false});
   if(!fields(x,["value"])||!encrypted(x.value)||part==="answer"&&!claim.offer||claim[part]!==null&&claim[part]!==x.value)return send(409,{ok:false});
   claim[part]=x.value;return send(200,{ok:true});
  }
  return send(403,{ok:false});
 }
 if(req.url==="/rooms"&&req.method==="POST"){if(limited(addr+":create",12)||rooms.size>=64)return send(429,{ok:false});const x=await body(req);
 // Recheck after asynchronous body read. Concurrent POSTs cannot exceed capacity.
 sweep();if(rooms.size>=64)return send(429,{ok:false});
 if(!fields(x,["room","guestHash","offer","expires"])||!id(x.room)||!digest(x.guestHash)||!encrypted(x.offer)||typeof x.expires!=="number"||!Number.isSafeInteger(x.expires)||x.expires<=Date.now()||x.expires>Date.now()+600000||rooms.has(x.room))return send(400,{ok:false});rooms.set(x.room,{hostHash:fingerprint,guestHash:x.guestHash,offer:x.offer,answer:null,expires:x.expires});return send(201,{ok:true})}
 if(!match)return send(404,{ok:false});
 const room=rooms.get(match[1]);if(!room)return send(404,{ok:false});
 if(req.method==="GET"&&match[2]==="offer"&&same(fingerprint,room.guestHash))return send(200,{value:room.offer});
 if(req.method==="GET"&&match[2]==="answer"&&same(fingerprint,room.hostHash))return send(200,{value:room.answer});
 if(req.method==="PUT"&&match[2]==="answer"&&same(fingerprint,room.guestHash)){const x=await body(req);
 if(rooms.get(match[1])!==room||room.expires<=Date.now())return send(404,{ok:false});
 if(!fields(x,["answer"])||!encrypted(x.answer)||room.answer!==null&&room.answer!==x.answer)return send(409,{ok:false});room.answer=x.answer;return send(200,{ok:true})}
 if(req.method==="DELETE"&&!match[2]&&same(fingerprint,room.hostHash)){rooms.delete(match[1]);return send(200,{ok:true})}
 return send(403,{ok:false})
 }catch{return send(400,{ok:false})}
});
server.maxHeadersCount=32;server.maxConnections=128;server.listen(port,bind);
const timer=setInterval(sweep,30000);timer.unref();
