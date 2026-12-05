import test from "node:test";import assert from "node:assert/strict";import {sql} from "./local-db.mjs";import {spawnSync} from "node:child_process";import {readFileSync} from "node:fs";import {resolve} from "node:path";import {config} from "./local-env.mjs";
const query=q=>JSON.parse(sql(q));
test("D real Postgres catalog: private RLS enabled, no direct API table grants",()=>{
 const rows=query("select json_agg(json_build_object('name',c.relname,'rls',c.relrowsecurity,'anon',has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE'),'authenticated',has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE')) order by c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='sc_private' and c.relkind='r';");
 assert.deepEqual(rows.map(x=>x.name),["characters","invites","members","rate","receipts","session_tools","sessions"]);for(const x of rows){assert.equal(x.rls,true,x.name);assert.equal(x.anon,false,x.name);assert.equal(x.authenticated,false,x.name);}
});
test("D real Postgres catalog: public wrappers invoker, no anonymous execute, fixed search_path",()=>{
 const rows=query("select json_agg(json_build_object('name',p.proname,'definer',p.prosecdef,'anon',has_function_privilege('anon',p.oid,'EXECUTE'),'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE'),'config',p.proconfig) order by p.proname) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'sc\\_%';");
 assert.deepEqual(rows.map(x=>x.name),["sc_command","sc_create","sc_f_backup","sc_f_command","sc_f_init","sc_f_restore","sc_f_snapshot","sc_invite","sc_list","sc_pair","sc_pairing","sc_snapshot"]);for(const x of rows){assert.equal(x.definer,false,x.name);assert.equal(x.anon,false,x.name);assert.equal(x.authenticated,true,x.name);assert.ok(x.config?.some(v=>v.startsWith("search_path=")),x.name);}
});
test("D real Postgres catalog: elevated functions pinned path and no anon execute",()=>{
 const rows=query("select json_agg(json_build_object('name',p.proname,'anon',has_function_privilege('anon',p.oid,'EXECUTE'),'config',p.proconfig)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='sc_private' and p.prosecdef;");
 assert.ok(rows.length>=7);for(const x of rows){assert.equal(x.anon,false,x.name);assert.ok(x.config?.some(v=>v.startsWith("search_path=")),x.name);}
});
test("D real Postgres catalog: private package bucket, exact limit and storage RLS",()=>{
 const b=query("select row_to_json(b) from (select public,file_size_limit,allowed_mime_types from storage.buckets where id='sc-adventures') b;");
 assert.equal(b.public,false);assert.equal(b.file_size_limit,33554432);assert.deepEqual(b.allowed_mime_types,["application/octet-stream"]);
 const rows=query("select coalesce(json_agg(json_build_object('schema',n.nspname,'name',c.relname,'rls',c.relrowsecurity)),'[]'::json) from pg_class c join pg_namespace n on n.oid=c.relnamespace where (n.nspname,c.relname)=('storage','objects');");
 assert.deepEqual(rows,[{schema:"storage",name:"objects",rls:true}]);
});

test("D Realtime disabled by actual isolated configuration and unavailable at runtime; existing table locked if present",async(t)=>{
 const root=process.env.SC_D_LOCAL_ROOT;
 assert.ok(root&&/^sc-d-isolated\.[A-Za-z0-9]+$/.test(root.split("/").at(-1)),"Dedicated isolated stack required");
 const toml=readFileSync(resolve(root,"supabase/config.toml"),"utf8");
 const section=toml.match(/(?:^|\n)\[realtime\]\s*\n([\s\S]*?)(?=\n\[|$)/)?.[1];
 assert.ok(section&&/^enabled\s*=\s*false\s*$/m.test(section),"Realtime must be disabled in actual runtime config");
 const docker=spawnSync("docker",["ps","--format","{{.Image}} {{.Names}}"],{encoding:"utf8",timeout:10000});
 assert.equal(docker.status,0,"Actual running-container inventory required");
 assert.ok(!docker.stdout.split("\n").some(line=>/realtime/i.test(line)),"Unexpected running Realtime service");
 const rows=query("select coalesce(json_agg(json_build_object('rls',c.relrowsecurity,'anon',has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE'),'authenticated',has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE'))),'[]'::json) from pg_class c join pg_namespace n on n.oid=c.relnamespace where (n.nspname,c.relname)=('realtime','messages');");
 if(rows.length)assert.deepEqual(rows,[{rls:true,anon:false,authenticated:false}]);
 const cfg=config();
 const probe=await fetch(cfg.url+"/realtime/v1/websocket",{headers:{apikey:cfg.publishableKey},redirect:"error",signal:AbortSignal.timeout(10000)});
 await probe.body?.cancel();
 assert.ok([404,502,503].includes(probe.status),"Realtime gateway route not demonstrably unavailable: HTTP "+probe.status);
 t.diagnostic("Realtime service disabled; authorization of an enabled service NOT_RUN. Catalog table "+(rows.length?"present and locked":"absent")+". Gateway HTTP "+probe.status+".");
});
