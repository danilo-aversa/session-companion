import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import {spawnSync} from "node:child_process";
import {resolve} from "node:path";
import assert from "node:assert/strict";
const work=process.env.SC_D_LOCAL_ROOT;
assert.ok(work&&/^sc-d-isolated\.[A-Za-z0-9]+$/.test(work.split("/").at(-1)),"Dedicated isolated stack required");
const status=Object.fromEntries(readFileSync(resolve(work,"status.env"),"utf8").split(/\r?\n/).flatMap(line=>{const m=/^([A-Z_]+)=(?:"([^"]*)"|([^\r\n]*))$/.exec(line);return m?[[m[1],m[2]??m[3]]]:[];}));
const url=new URL(status.API_URL??status.SUPABASE_URL??"http://127.0.0.1:54321");
assert.equal(url.protocol,"http:");assert.ok(["localhost","127.0.0.1","[::1]"].includes(url.hostname));assert.ok(!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname==="/");
const key=status.PUBLISHABLE_KEY??status.ANON_KEY,admin=status.SERVICE_ROLE_KEY;
assert.ok(key&&admin&&status.DB_URL,"Actual CLI status must provide local public/admin/DB config");
const db=new URL(status.DB_URL);assert.ok(["localhost","127.0.0.1","[::1]"].includes(db.hostname)&&db.pathname==="/postgres");
const settingsResponse=await fetch(url.origin+"/auth/v1/settings",{headers:{apikey:key},redirect:"error",signal:AbortSignal.timeout(15000)});
assert.ok(settingsResponse.ok,"Local Auth settings HTTP "+settingsResponse.status);
const settings=await settingsResponse.json();
console.log("Local Auth provider flags: email="+(settings.external?.email===true)+", anonymous="+(settings.external?.anonymous_users===true)+", signupDisabled="+(settings.disable_signup===true));
const email="sc-d-"+randomBytes(8).toString("hex")+"@example.invalid",password=randomBytes(24).toString("base64url")+"A1!";
const created=await fetch(url.origin+"/auth/v1/admin/users",{method:"POST",headers:{apikey:admin,authorization:"Bearer "+admin,"content-type":"application/json"},body:JSON.stringify({email,password,email_confirm:true,app_metadata:{session_companion_owner:true}}),redirect:"error",signal:AbortSignal.timeout(15000)});
assert.ok(created.ok,"Disposable durable owner provisioning failed, HTTP "+created.status);await created.body?.cancel();
// Provision a separate durable but unauthorized identity only for the actual D authority probe.
let nonOwnerEmail="",nonOwnerPassword="";
if(process.argv.includes("tests/development/live-local.node.mjs")){
 nonOwnerEmail="sc-unapproved-"+randomBytes(8).toString("hex")+"@example.invalid";nonOwnerPassword=randomBytes(24).toString("base64url")+"A1!";
 const unapproved=await fetch(url.origin+"/auth/v1/admin/users",{method:"POST",headers:{apikey:admin,authorization:"Bearer "+admin,"content-type":"application/json"},body:JSON.stringify({email:nonOwnerEmail,password:nonOwnerPassword,email_confirm:true,user_metadata:{session_companion_owner:true}}),redirect:"error",signal:AbortSignal.timeout(15000)});assert.ok(unapproved.ok,"Disposable non-owner creation failed, HTTP "+unapproved.status);await unapproved.body?.cancel();
}
const args=process.argv.slice(2);assert.ok(args.length>0);
const runEnv={...process.env,QA_D_SUPABASE_URL:url.origin,QA_D_PUBLIC_KEY:key,QA_D_OWNER_EMAIL:email,QA_D_OWNER_PASSWORD:password,QA_D_DB_URL:status.DB_URL,QA_D_NONOWNER_EMAIL:nonOwnerEmail,QA_D_NONOWNER_PASSWORD:nonOwnerPassword};
for(const name of ["SUPABASE_ACCESS_TOKEN","SERVICE_ROLE_KEY","SUPABASE_SERVICE_ROLE_KEY","SUPABASE_SECRET_KEY","JWT_SECRET","SUPABASE_DB_PASSWORD"])delete runEnv[name];
const result=spawnSync(args[0],args.slice(1),{env:runEnv,encoding:"utf8",stdio:["ignore","pipe","pipe"],maxBuffer:32*1024*1024,timeout:25*60*1000});
let out=(result.stdout??"")+(result.stderr??"");for(const value of [password,email,key,admin,status.DB_URL,nonOwnerEmail,nonOwnerPassword].filter(Boolean))out=out.replaceAll(value,"[LOCAL CREDENTIAL REDACTED]");
out=out.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,"[JWT REDACTED]").replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/g,"[KEY REDACTED]").replace(/#\/live\/join\/(?:reader|projection|player)\/[a-f0-9]{64}/g,"[INVITATION REDACTED]").replace(/("(?:nonce|code|access_token|refresh_token)"\s*:\s*)"[^"]+"/g,"$1\"[REDACTED]\"");
// Do not persist raw test stdout/stderr or traces containing authorization material.
console.log(out.slice(-250000));if(result.error)console.error("Local test process failed or timed out");process.exitCode=result.status??1;
