import test from "node:test";import assert from "node:assert/strict";import {sql} from "./local-db.mjs";
const query=q=>JSON.parse(sql(q));
test("D real Postgres catalog: private RLS enabled, no direct API table grants",()=>{
 const rows=query("select json_agg(json_build_object('name',c.relname,'rls',c.relrowsecurity,'anon',has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE'),'authenticated',has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE')) order by c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='sc_private' and c.relkind='r';");
 assert.deepEqual(rows.map(x=>x.name),["characters","invites","members","rate","receipts","sessions"]);for(const x of rows){assert.equal(x.rls,true,x.name);assert.equal(x.anon,false,x.name);assert.equal(x.authenticated,false,x.name);}
});
test("D real Postgres catalog: public wrappers invoker, no anonymous execute, fixed search_path",()=>{
 const rows=query("select json_agg(json_build_object('name',p.proname,'definer',p.prosecdef,'anon',has_function_privilege('anon',p.oid,'EXECUTE'),'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE'),'config',p.proconfig) order by p.proname) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'sc\\_%';");
 assert.deepEqual(rows.map(x=>x.name),["sc_command","sc_create","sc_invite","sc_list","sc_pair","sc_pairing","sc_snapshot"]);for(const x of rows){assert.equal(x.definer,false,x.name);assert.equal(x.anon,false,x.name);assert.equal(x.authenticated,true,x.name);assert.ok(x.config?.some(v=>v.startsWith("search_path=")),x.name);}
});
test("D real Postgres catalog: elevated functions pinned path and no anon execute",()=>{
 const rows=query("select json_agg(json_build_object('name',p.proname,'anon',has_function_privilege('anon',p.oid,'EXECUTE'),'config',p.proconfig)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='sc_private' and p.prosecdef;");
 assert.ok(rows.length>=7);for(const x of rows){assert.equal(x.anon,false,x.name);assert.ok(x.config?.some(v=>v.startsWith("search_path=")),x.name);}
});
test("D real Postgres catalog: private package bucket, exact limit and storage/realtime RLS",()=>{
 const b=query("select row_to_json(b) from (select public,file_size_limit,allowed_mime_types from storage.buckets where id='sc-adventures') b;");
 assert.equal(b.public,false);assert.equal(b.file_size_limit,33554432);assert.deepEqual(b.allowed_mime_types,["application/octet-stream"]);
 const rows=query("select json_agg(json_build_object('schema',n.nspname,'name',c.relname,'rls',c.relrowsecurity)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where (n.nspname,c.relname) in (('storage','objects'),('realtime','messages'));");
 assert.equal(rows.length,2);assert.ok(rows.every(x=>x.rls));
});
