-- D-01 isolated Supabase authority; deploy only after independent qualification.
create extension if not exists pgcrypto with schema extensions;
create schema sc_private;
revoke all on schema sc_private from public, anon, authenticated;
grant usage on schema sc_private to authenticated;

create table sc_private.sessions (
 id uuid primary key default gen_random_uuid(), owner_uid uuid not null references auth.users(id) on delete cascade,
 title text not null, adventure jsonb not null, version bigint not null default 1 check(version between 1 and 9007199254740991),
 status text not null default 'active' check(status in ('active','ended')),
 expires_at timestamptz not null default now()+interval '24 hours', package_ready boolean not null default false,
 projection jsonb not null default '{"schemaVersion":1,"version":0,"blackout":true,"bounds":null,"gridMm":1000,"shapes":[]}'::jsonb,
 created_at timestamptz not null default now()
);
create index sc_sessions_owner on sc_private.sessions(owner_uid);
create table sc_private.invites (
 id uuid primary key default gen_random_uuid(), session_id uuid not null references sc_private.sessions on delete cascade,
 capability text not null check(capability in ('reader','projection','player')),
 nonce_hash bytea unique not null, code_hash bytea unique not null, expires_at timestamptz not null,
 consumed boolean not null default false
);
create index sc_invites_session on sc_private.invites(session_id);
create table sc_private.members (
 id uuid primary key default gen_random_uuid(),session_id uuid not null references sc_private.sessions on delete cascade,
 uid uuid not null references auth.users(id) on delete cascade,invite_id uuid not null references sc_private.invites,
 name text not null, capability text not null check(capability in ('reader','projection','player')),
 status text not null check(status in ('pending','approved','denied','revoked')),
 created_at timestamptz not null default now()
);
create unique index sc_members_active_identity on sc_private.members(session_id,uid) where status in ('pending','approved');
create index sc_members_uid on sc_private.members(uid);
create index sc_members_session on sc_private.members(session_id);
create table sc_private.characters (
 id uuid primary key default gen_random_uuid(),session_id uuid not null references sc_private.sessions on delete cascade,
 sheet jsonb not null, assigned_member uuid unique references sc_private.members(id) on delete set null
);
create index sc_characters_session on sc_private.characters(session_id);
create table sc_private.receipts (
 session_id uuid not null references sc_private.sessions on delete cascade,uid uuid not null,request_id uuid not null,
 fingerprint bytea not null,version bigint not null,created_at timestamptz not null default now(),
 primary key(session_id,uid,request_id)
);
create table sc_private.rate (
 uid uuid not null,scope text not null,bucket bigint not null,count integer not null,
 primary key(uid,scope,bucket)
);
-- Defense in depth: no direct grants/policies, all access via tightly scoped authority.
alter table sc_private.sessions enable row level security;
alter table sc_private.invites enable row level security;
alter table sc_private.members enable row level security;
alter table sc_private.characters enable row level security;
alter table sc_private.receipts enable row level security;
alter table sc_private.rate enable row level security;
revoke all on all tables in schema sc_private from public,anon,authenticated;
alter default privileges in schema sc_private revoke execute on functions from public;

create function sc_private.keys(v jsonb, required text[], optional text[] default '{}') returns boolean
language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(v)='object' and v ?& required
 and not exists(select 1 from jsonb_object_keys(case when jsonb_typeof(v)='object' then v else '{}'::jsonb end) k where not(k=any(required||optional))),false)
$$;
create function sc_private.integer(v jsonb,lo numeric,hi numeric,nullable boolean default false) returns boolean
language sql immutable set search_path='' as $$
 select case when v='null'::jsonb then nullable when jsonb_typeof(v)='number' then (v#>>'{}')::numeric between lo and hi and trunc((v#>>'{}')::numeric)=(v#>>'{}')::numeric else false end
$$;
create function sc_private.label(v jsonb,n int default 256) returns boolean
language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(v)='string' and length(v#>>'{}') between 1 and n and length(btrim(v#>>'{}'))>0 and (v#>>'{}') !~ '[<>[:cntrl:]]',false)
$$;
create function sc_private.uuidtext(v jsonb) returns boolean language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(v)='string' and (v#>>'{}') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',false)
$$;
create function sc_private.uid() returns uuid language sql stable security definer set search_path='' as $$
 select u.id from auth.users u join auth.sessions a on a.user_id=u.id where u.id=auth.uid() and a.id::text=auth.jwt()->>'session_id'
$$;
create function sc_private.permanent() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select not u.is_anonymous from auth.users u where u.id=sc_private.uid()),false)
$$;
create function sc_private.active(s sc_private.sessions) returns boolean language sql stable set search_path='' as $$
 select s.status='active' and s.expires_at>now()
$$;
create function sc_private.summary(s sc_private.sessions) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',s.id,'title',s.title,'version',s.version,'status',case when sc_private.active(s) then 'active' else 'ended' end,'expiresAt',s.expires_at)
$$;
create function sc_private.limited(u uuid,scope text,cap int) returns boolean language plpgsql set search_path='' as $$
 declare n int; b bigint:=floor(extract(epoch from clock_timestamp())/60);
 begin
 insert into sc_private.rate as r(uid,scope,bucket,count) values(u,scope,b,1)
 on conflict(uid,scope,bucket) do update set count=least(r.count+1,1000000) returning count into n;
 return n>cap;
 end $$;
create function sc_private.adventure(v jsonb) returns boolean language sql immutable set search_path='' as $$
 select sc_private.keys(v,array['id','revision','digest','bytes']) and (v->>'id') ~ '^[A-Za-z0-9_-]{1,128}$'
 and (v->>'revision') ~ '^[A-Za-z0-9_-]{1,128}$' and jsonb_typeof(v->'id')='string' and jsonb_typeof(v->'revision')='string'
 and jsonb_typeof(v->'digest')='string' and (v->>'digest') ~ '^[a-f0-9]{64}$' and sc_private.integer(v->'bytes',1,33554432)
$$;
create function sc_private.sheet(v jsonb) returns boolean language plpgsql immutable set search_path='' as $$
 declare r jsonb; k text; field text; keys text[]; a jsonb; maxhp jsonb;
 begin
 if octet_length(v::text)>65536 or not sc_private.keys(v,array['schemaVersion','name','level','hp','ac','initiative','speed','abilities','saves','skills','resources','conditions','inventory','attacks','spells']) then return false; end if;
 if v->'schemaVersion'<>'1'::jsonb or not sc_private.label(v->'name') or not sc_private.integer(v->'level',1,20,true) or not sc_private.integer(v->'ac',0,1000000,true) or not sc_private.integer(v->'initiative',-100000,1000000,true) or not sc_private.integer(v->'speed',0,1000000,true) then return false; end if;
 a:=v->'hp';if not sc_private.keys(a,array['max','current','temp']) or not sc_private.integer(a->'max',0,1000000,true) or not sc_private.integer(a->'current',0,1000000,true) or not sc_private.integer(a->'temp',0,1000000) then return false;end if;
 if a->'max'<>'null'::jsonb and a->'current'<>'null'::jsonb and (a->>'current')::numeric>(a->>'max')::numeric then return false;end if;
 foreach field in array array['abilities','saves','skills'] loop
 keys:=case when field='skills' then array['acr','ani','arc','ath','dec','his','ins','itm','inv','med','nat','prc','prf','per','rel','slt','ste','sur'] else array['str','dex','con','int','wis','cha'] end;
 if not sc_private.keys(v->field,keys) then return false;end if;
 foreach k in array keys loop if not sc_private.integer(v->field->k,case when field='abilities' then 1 else -100000 end,case when field='abilities' then 30 else 1000000 end,true) then return false;end if;end loop;
 end loop;
 foreach field in array array['resources','conditions','inventory','attacks','spells'] loop
 a:=v->field;if jsonb_typeof(a)<>'array' or jsonb_array_length(a)>512 then return false;end if;
 for r in select value from jsonb_array_elements(a) loop
 if field='conditions' then if not sc_private.label(r) then return false;end if;continue;end if;
 if not sc_private.label(r->'name') then return false;end if;
 if field='resources' then
 if not sc_private.keys(r,array['name','kind','current','max'],array['level']) or r->>'kind' not in ('slot','pact','charge','custom','consumable') or jsonb_typeof(r->'kind')<>'string' or not sc_private.integer(r->'max',0,1000000) or not sc_private.integer(r->'current',0,(r->>'max')::numeric) then return false;end if;
 if r->>'kind' in ('slot','pact') then if not sc_private.integer(r->'level',1,9) then return false;end if;elsif r ? 'level' then return false;end if;
 elsif field='inventory' then if not sc_private.keys(r,array['name','quantity']) or not sc_private.integer(r->'quantity',0,1000000) then return false;end if;
 elsif field='attacks' then if not sc_private.keys(r,array['name','bonus']) or not sc_private.integer(r->'bonus',-100000,1000000,true) then return false;end if;
 elsif field='spells' then if not sc_private.keys(r,array['name','level']) or not sc_private.integer(r->'level',0,9) then return false;end if;
 end loop;
 end loop;
 return true;
 exception when others then return false;
 end $$;
create function sc_private.bounds(v jsonb) returns boolean language sql immutable set search_path='' as $$
 select sc_private.keys(v,array['x','y','width','height']) and sc_private.integer(v->'x',-1000000,1000000)
 and sc_private.integer(v->'y',-1000000,1000000) and sc_private.integer(v->'width',0,2000000) and sc_private.integer(v->'height',0,2000000)
$$;
create function sc_private.ring(v jsonb,closed boolean) returns boolean language plpgsql immutable set search_path='' as $$
 declare p jsonb; n int; a numeric:=0; x numeric;y numeric;px numeric;py numeric;fx numeric;fy numeric;
 begin
 if jsonb_typeof(v)<>'array' then return false;end if;n:=jsonb_array_length(v);if n<case when closed then 3 else 2 end or n>512 then return false;end if;
 for p in select value from jsonb_array_elements(v) loop
 if not sc_private.keys(p,array['x','y']) or not sc_private.integer(p->'x',-1000000,1000000) or not sc_private.integer(p->'y',-1000000,1000000) then return false;end if;
 x:=(p->>'x')::numeric;y:=(p->>'y')::numeric;
 if px is null then fx:=x;fy:=y;else if px=x and py=y then return false;end if;a:=a+px*y-py*x;end if;px:=x;py:=y;
 end loop;
 return not closed or (not(px=fx and py=fy) and a+px*fy-py*fx<>0);
 end $$;
create function sc_private.projection(v jsonb) returns boolean language plpgsql immutable set search_path='' as $$
 declare r jsonb;g jsonb;h jsonb;p jsonb; b jsonb; allpoints int:=0; minx numeric;miny numeric;maxx numeric;maxy numeric;gx numeric;gy numeric;gw numeric;gh numeric;
 begin
 if octet_length(v::text)>524288 or not sc_private.keys(v,array['schemaVersion','version','blackout','bounds','gridMm','shapes']) or v->'schemaVersion'<>'1'::jsonb or not sc_private.integer(v->'version',0,9007199254740991) or not sc_private.integer(v->'gridMm',1,1000000) or jsonb_typeof(v->'blackout')<>'boolean' or jsonb_typeof(v->'shapes')<>'array' then return false;end if;
 if v->'blackout'='true'::jsonb then return v->'bounds'='null'::jsonb and jsonb_array_length(v->'shapes')=0;end if;
 b:=v->'bounds';if not sc_private.bounds(b) or (b->>'width')::numeric<=0 or (b->>'height')::numeric<=0 or jsonb_array_length(v->'shapes') not between 1 and 4096 then return false;end if;
 for r in select value from jsonb_array_elements(v->'shapes') loop
 if not sc_private.keys(r,array['kind','layer','shape','material']) or r->>'material' not in ('stone','wood','metal','glass','neutral') then return false;end if;
 if r->>'layer' is distinct from (case when r->>'kind' in ('room','wall','column') then 'architecture' when r->>'kind' in ('door','window') then 'openings' when r->>'kind' in ('table','crate','bed') then 'furnishing' when r->>'kind' in ('stairs','ramp','bridge','shaft','lift','vertical-opening') then 'infrastructure' else null end) or r->>'layer' is null then return false;end if;
 g:=r->'shape';if not sc_private.keys(g,array['closed','outer','holes','bounds']) or jsonb_typeof(g->'closed')<>'boolean' or not sc_private.ring(g->'outer',(g->>'closed')::boolean) or not sc_private.bounds(g->'bounds') or jsonb_typeof(g->'holes')<>'array' or jsonb_array_length(g->'holes')>16 then return false;end if;
 gx:=(g->'bounds'->>'x')::numeric;gy:=(g->'bounds'->>'y')::numeric;gw:=(g->'bounds'->>'width')::numeric;gh:=(g->'bounds'->>'height')::numeric;
 for p in select value from jsonb_array_elements(g->'outer') loop
 if (p->>'x')::numeric not between gx and gx+gw or (p->>'y')::numeric not between gy and gy+gh then return false;end if;
 end loop;
 if (select min((value->>'x')::numeric) from jsonb_array_elements(g->'outer'))<>gx or (select max((value->>'x')::numeric) from jsonb_array_elements(g->'outer'))<>gx+gw or (select min((value->>'y')::numeric) from jsonb_array_elements(g->'outer'))<>gy or (select max((value->>'y')::numeric) from jsonb_array_elements(g->'outer'))<>gy+gh then return false;end if;
 allpoints:=allpoints+jsonb_array_length(g->'outer');
 for h in select value from jsonb_array_elements(g->'holes') loop
 if g->'closed'='false'::jsonb or not sc_private.ring(h,true) then return false;end if;allpoints:=allpoints+jsonb_array_length(h);
 for p in select value from jsonb_array_elements(h) loop if (p->>'x')::numeric not between gx and gx+gw or (p->>'y')::numeric not between gy and gy+gh then return false;end if;end loop;
 end loop;
 if allpoints>65536 then return false;end if;
 minx:=least(minx,gx);miny:=least(miny,gy);maxx:=greatest(maxx,gx+gw);maxy:=greatest(maxy,gy+gh);
 end loop;
 return (b->>'x')::numeric>=minx and (b->>'y')::numeric>=miny and (b->>'x')::numeric+(b->>'width')::numeric<=maxx and (b->>'y')::numeric+(b->>'height')::numeric<=maxy;
 exception when others then return false;
 end $$;
-- Roles are retrieved from the authoritative row on every RPC. No JWT metadata roles.
create function sc_private.read_snapshot(p_session uuid,p_since bigint default null) returns jsonb language plpgsql security definer set search_path='' as $$
 declare u uuid:=sc_private.uid();s sc_private.sessions;m sc_private.members;c sc_private.characters;result jsonb;cap text;
 begin
 if u is null then return '{"kind":"denied"}';end if;
 select * into s from sc_private.sessions where id=p_session;
 if not found then return '{"kind":"denied"}';end if;
 if s.owner_uid=u and sc_private.permanent() then cap:='owner';
 else select * into m from sc_private.members where session_id=s.id and uid=u and status='approved';
 if not found or not sc_private.active(s) then return '{"kind":"denied"}';end if;cap:=m.capability;end if;
 if p_since=s.version and sc_private.active(s) then return jsonb_build_object('kind','unchanged','version',s.version);end if;
 if cap='owner' then
 result:=sc_private.summary(s)||jsonb_build_object('capability','owner','adventure',s.adventure,'packageReady',s.package_ready,'projection',case when sc_private.active(s) then s.projection else '{"schemaVersion":1,"version":0,"blackout":true,"bounds":null,"gridMm":1000,"shapes":[]}'::jsonb end,
 'members',coalesce((select jsonb_agg(jsonb_build_object('id',m2.id,'name',m2.name,'capability',m2.capability,'status',case when m2.status='pending' and (i.expires_at<=now() or i.consumed) then 'expired' else m2.status end) order by m2.created_at) from sc_private.members m2 join sc_private.invites i on i.id=m2.invite_id where m2.session_id=s.id),'[]'::jsonb),
 'characters',coalesce((select jsonb_agg(jsonb_build_object('id',c2.id,'sheet',c2.sheet,'assignedMemberId',c2.assigned_member) order by c2.id) from sc_private.characters c2 where c2.session_id=s.id),'[]'::jsonb));
 elsif cap='reader' then result:=sc_private.summary(s)||jsonb_build_object('capability','reader','adventure',s.adventure,'packageReady',s.package_ready);
 elsif cap='projection' then result:=jsonb_build_object('id',s.id,'version',s.version,'status','active','capability','projection','projection',s.projection);
 else select * into c from sc_private.characters where session_id=s.id and assigned_member=m.id;
 result:=jsonb_build_object('id',s.id,'version',s.version,'status','active','capability','player','character',case when c.id is null then null else jsonb_build_object('id',c.id,'sheet',c.sheet) end);end if;
 return jsonb_build_object('kind','snapshot','snapshot',result);
 end $$;
create function sc_private.create_session(p_seed jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
 declare u uuid:=sc_private.uid();sid uuid;v jsonb;resources jsonb;
 begin
 if u is null or not sc_private.permanent() then return '{"kind":"denied"}';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if sc_private.limited(u,'create',6) then return '{"kind":"rate-limited"}';end if;
 if (select count(*) from sc_private.sessions where owner_uid=u)>=12 then return '{"kind":"invalid"}';end if;
 if not sc_private.keys(p_seed,array['title','adventure','characters']) or not sc_private.label(p_seed->'title') or not sc_private.adventure(p_seed->'adventure') or jsonb_typeof(p_seed->'characters')<>'array' or jsonb_array_length(p_seed->'characters')>6 then return '{"kind":"invalid"}';end if;
 for v in select value from jsonb_array_elements(p_seed->'characters') loop if not sc_private.sheet(v) then return '{"kind":"invalid"}';end if;end loop;
 insert into sc_private.sessions(owner_uid,title,adventure) values(u,p_seed->>'title',p_seed->'adventure') returning id into sid;
 for v in select value from jsonb_array_elements(p_seed->'characters') loop
 select coalesce(jsonb_agg(value||jsonb_build_object('id',gen_random_uuid()) order by ordinality),'[]'::jsonb) into resources from jsonb_array_elements(v->'resources') with ordinality;
 insert into sc_private.characters(session_id,sheet) values(sid,jsonb_set(v,'{resources}',resources));
 end loop;
 return sc_private.read_snapshot(sid,null);
 end $$;
create function sc_private.list_sessions() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(sc_private.summary(s) order by s.created_at desc),'[]'::jsonb) from sc_private.sessions s where owner_uid=sc_private.uid() and sc_private.permanent()
$$;
create function sc_private.issue_invite(p_session uuid,p_capability text) returns jsonb language plpgsql security definer set search_path='' as $$
 declare u uuid:=sc_private.uid();s sc_private.sessions;i sc_private.invites;n text;c text;
 begin
 select * into s from sc_private.sessions where id=p_session for update;
 if u is null or not found or s.owner_uid<>u or not sc_private.permanent() or not sc_private.active(s) then return '{"kind":"denied"}';end if;
 if sc_private.limited(u,'invite',12) then return '{"kind":"rate-limited"}';end if;
 if p_capability not in ('reader','projection','player') or (select count(*) from sc_private.invites where session_id=s.id)>=48 or (select count(*) from sc_private.invites where session_id=s.id and not consumed and expires_at>now())>=12 then return '{"kind":"invalid"}';end if;
 n:=encode(extensions.gen_random_bytes(32),'hex');c:=encode(extensions.gen_random_bytes(5),'hex');
 insert into sc_private.invites(session_id,capability,nonce_hash,code_hash,expires_at) values(s.id,p_capability,extensions.digest(n,'sha256'),extensions.digest(c,'sha256'),now()+interval '10 minutes') returning * into i;
 return jsonb_build_object('id',i.id,'nonce',n,'code',c,'expiresAt',i.expires_at,'capability',i.capability);
 end $$;
create function sc_private.request_pair(p_secret text,p_capability text,p_name text) returns jsonb language plpgsql security definer set search_path='' as $$
 declare u uuid:=sc_private.uid();i sc_private.invites;s sc_private.sessions;m sc_private.members;h bytea;global_uid constant uuid:='00000000-0000-0000-0000-000000000000';
 begin
 if u is null then return '{"kind":"denied"}';end if;
 if sc_private.limited(u,'pair',8) or sc_private.limited(global_uid,'pair',120) then return '{"kind":"rate-limited"}';end if;
 if p_secret is null or p_secret !~ '^([0-9a-f]{10}|[0-9a-f]{64})$' or p_capability not in ('reader','projection','player') or not sc_private.label(to_jsonb(p_name),80) then return '{"kind":"denied"}';end if;
 h:=extensions.digest(p_secret,'sha256');select * into i from sc_private.invites where nonce_hash=h or code_hash=h;
 if not found then return '{"kind":"denied"}';end if;
 select * into s from sc_private.sessions where id=i.session_id for update;
 select * into i from sc_private.invites where id=i.id for update;
 if not sc_private.active(s) or i.consumed or i.expires_at<=now() or i.capability<>p_capability or u=s.owner_uid then return '{"kind":"denied"}';end if;
 select * into m from sc_private.members where session_id=s.id and uid=u and status in ('pending','approved');
 if found then
 if m.status='pending' and m.invite_id=i.id then return jsonb_build_object('memberId',m.id,'sessionId',s.id,'status','pending');end if;
 return '{"kind":"denied"}';end if;
 if (select count(*) from sc_private.members where session_id=s.id)>=48 or (select count(*) from sc_private.members where session_id=s.id and status in ('approved','pending'))>=12 or exists(select 1 from sc_private.members where invite_id=i.id and status='pending') then return '{"kind":"denied"}';end if;
 insert into sc_private.members(session_id,uid,invite_id,name,capability,status) values(s.id,u,i.id,p_name,p_capability,'pending') returning * into m;
 update sc_private.sessions set version=version+1 where id=s.id;
 return jsonb_build_object('memberId',m.id,'sessionId',s.id,'status','pending');
 end $$;
create function sc_private.pair_status(p_member uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('memberId',m.id,'sessionId',m.session_id,'status',case when not sc_private.active(s) or (m.status='pending' and (i.expires_at<=now() or i.consumed)) then 'expired' else m.status end)
 from sc_private.members m join sc_private.sessions s on s.id=m.session_id join sc_private.invites i on i.id=m.invite_id where m.id=p_member and m.uid=sc_private.uid()
$$;

create function sc_private.can_read_package(p_name text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from sc_private.sessions s where p_name=s.id::text||'/adventure.scadventure' and (
 (s.owner_uid=sc_private.uid() and sc_private.permanent()) or (sc_private.active(s) and s.package_ready and exists(select 1 from sc_private.members m where m.session_id=s.id and m.uid=sc_private.uid() and m.status='approved' and m.capability='reader'))))
$$;
create function sc_private.can_upload_package(p_name text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from sc_private.sessions s where p_name=s.id::text||'/adventure.scadventure' and s.owner_uid=sc_private.uid() and sc_private.permanent() and sc_private.active(s) and not s.package_ready)
$$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('sc-adventures','sc-adventures',false,33554432,array['application/octet-stream']);
-- authenticated download only: deny listing and signing URLs; no direct upsert/update.
create policy sc_package_download on storage.objects for select to authenticated using (bucket_id='sc-adventures' and sc_private.can_read_package(name) and storage.allow_any_operation(array['object.get_authenticated','object.get_authenticated_info']));
create policy sc_package_insert on storage.objects for insert to authenticated with check (bucket_id='sc-adventures' and sc_private.can_upload_package(name));
create policy sc_package_delete_pending on storage.objects for delete to authenticated using (bucket_id='sc-adventures' and sc_private.can_upload_package(name));
