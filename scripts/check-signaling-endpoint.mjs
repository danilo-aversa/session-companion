// Manual endpoint preflight only. No account, room, game state, secrets or deployment.
// node scripts/check-signaling-endpoint.mjs <approved-service-origin> <approved-pages-origin>
// SC_SIGNAL_LOCAL_DIAGNOSTIC=1 permits loopback HTTP for explicit local verification.
const [raw,app]=process.argv.slice(2);
const allowLocal=process.env.SC_SIGNAL_LOCAL_DIAGNOSTIC==="1";
function strictOrigin(value){const u=new URL(value);if(u.origin!==value||u.username||u.password||!(u.protocol==="https:"||allowLocal&&u.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(u.hostname)))throw Error("Supply an exact HTTPS origin without path or trailing slash");return u.origin}
const endpoint=strictOrigin(raw),origin=strictOrigin(app);
const health=endpoint+"/health/table-v1";
async function request(path,method,headers={}){
 const response=await fetch(endpoint+path,{method,headers,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
 return response;
}
const expect=(condition,message)=>{if(!condition)throw Error(message)};
const deadline=Date.now()+85000;
let ready;
for(;;){try{const response=await request("/health/table-v1","GET",{Origin:origin});expect(response.status===200,"Health status");expect(response.headers.get("access-control-allow-origin")===origin,"Wrong CORS origin");expect(response.headers.get("cache-control")?.includes("no-store"),"Cache protection missing");const body=await response.json();expect(body?.ok===true&&body?.protocol==="sc-table-v1","Wrong protocol");ready=true;break}catch(e){if(Date.now()>=deadline)throw e;await new Promise(r=>setTimeout(r,1500))}}
expect(ready,"No readiness");
const noOrigin=await request("/health/table-v1","GET");expect(noOrigin.status===200&&(await noOrigin.json()).protocol==="sc-table-v1","Provider health failed");
const bad=await request("/health/table-v1","GET",{Origin:"https://sc-invalid-origin.example"});expect(bad.status===403&&!bad.headers.has("access-control-allow-origin"),"Unexpected foreign origin allowed");
const pre=await request("/tables","OPTIONS",{Origin:origin,"Access-Control-Request-Method":"POST","Access-Control-Request-Headers":"authorization,content-type"});expect(pre.status===204&&pre.headers.get("access-control-allow-origin")===origin,"Preflight failed");expect((pre.headers.get("access-control-allow-headers")??"").toLowerCase().includes("authorization"),"Authorization header not allowed");expect((pre.headers.get("access-control-allow-methods")??"").includes("POST"),"POST not allowed");
console.log(JSON.stringify({endpoint,origin,protocol:"sc-table-v1",health:"confirmed",cors:"confirmed",preflight:"confirmed",scope:"read-only endpoint preflight; not WebRTC acceptance"}));
