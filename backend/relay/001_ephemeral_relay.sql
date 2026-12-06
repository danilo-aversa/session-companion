-- Supabase-first ephemeral relay only. Never apply the legacy authority migrations.
create schema sc_relay;
revoke all on schema sc_relay from public, anon, authenticated;
create table sc_relay.tables (
 id text primary key check(id ~ '^[0-9a-f]{32}$'),
 owner_hash text not null, guest_hash text not null, public_key text not null, tag text not null,
 host_proof text not null, expires timestamptz not null
);
create table sc_relay.claims (
 table_id text not null references sc_relay.tables(id) on delete cascade,
 id text not null, guest_hash text not null, public_key text not null, request text not null,
 offer text, answer text, expires timestamptz not null, primary key(table_id,id)
);
create table sc_relay.peers (
 id text primary key, table_tag text not null, owner_hash text not null, guest_hash text not null,
 owner_seen timestamptz not null, guest_seen timestamptz not null, expires timestamptz not null,
 owner_seq bigint not null default 0, guest_seq bigint not null default 0,
 owner_ack bigint not null default 0, guest_ack bigint not null default 0
);
create table sc_relay.messages (
 peer_id text not null references sc_relay.peers(id) on delete cascade,
 side text not null check(side in ('o','g')), seq bigint not null check(seq>0),
 cipher text not null check(length(cipher) between 40 and 100000),
 primary key(peer_id,side,seq)
);
create index sc_relay_table_expiry on sc_relay.tables(expires);
create index sc_relay_claim_expiry on sc_relay.claims(expires);
create index sc_relay_peer_expiry on sc_relay.peers(expires);
alter table sc_relay.tables enable row level security;
alter table sc_relay.claims enable row level security;
alter table sc_relay.peers enable row level security;
alter table sc_relay.messages enable row level security;
revoke all on all tables in schema sc_relay from public, anon, authenticated;
-- Capability-authenticated RPC. The public wrapper is invoker; this fixed
-- non-exposed implementation is the only privileged entry, no dynamic SQL.
-- Each operation checks a random scoped capability (stored only as SHA-256).
create function sc_relay.dispatch(p_method text,p_path text,p_auth text,p_body jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 t sc_relay.tables%rowtype; c sc_relay.claims%rowtype; p sc_relay.peers%rowtype;
 a text; m text[]; tid text; cid text; part text; sender_side text; other_side text;
 now_at timestamptz := clock_timestamp(); own boolean; hold boolean; guest boolean;
 s bigint; ack bigint; sent bigint; received bigint; old_ack bigint; v text; rows jsonb;
 b jsonb := coalesce(p_body,'{}'::jsonb);
begin
 if p_method not in ('GET','POST','PUT','DELETE') or p_path is null or length(p_path)>150 or octet_length(b::text)>105000 then return jsonb_build_object('status',400); end if;
 if p_path='/health/table-v1' and p_method='GET' then return jsonb_build_object('status',200,'data',jsonb_build_object('ok',true,'protocol','sc-table-v1')); end if;
 if p_auth is null or p_auth !~ '^[0-9a-f]{64}$' then return jsonb_build_object('status',401); end if;
 a := encode(sha256(convert_to(p_auth,'UTF8')),'hex');
 -- Indexed bounded opportunistic cleanup; no background execution needed.
 if p_method='POST' and (p_path='/tables' or p_path like '%/claims' or p_path like '%/peer') then
  delete from sc_relay.tables where id in (select id from sc_relay.tables where expires<=now_at limit 32);
  delete from sc_relay.claims where (table_id,id) in (select table_id,id from sc_relay.claims where expires<=now_at limit 64);
  delete from sc_relay.peers where id in (select id from sc_relay.peers where expires<=now_at or owner_seen<now_at-interval '90 seconds' or guest_seen<now_at-interval '90 seconds' limit 64);
 end if;
 if p_path='/tables' and p_method='POST' then
  if coalesce(b->>'table','') !~ '^[0-9a-f]{32}$' or coalesce(b->>'guestHash','') !~ '^[0-9a-f]{64}$' or coalesce(b->>'publicKey','') !~ '^04[0-9a-f]{128}$' or coalesce(b->>'tag','') !~ '^[0-9a-f]{64}$' or coalesce(b->>'hostProof','') !~ '^[0-9a-f]{64}$' then return jsonb_build_object('status',400); end if;
  perform pg_advisory_xact_lock(8616201);
  if (select count(*) from sc_relay.tables)>=12 or (select count(*) from sc_relay.tables where owner_hash=a)>=2 then return jsonb_build_object('status',429); end if;
  insert into sc_relay.tables values(b->>'table',a,b->>'guestHash',b->>'publicKey',b->>'tag',b->>'hostProof',now_at+interval '10 minutes') on conflict do nothing;
  if not found then return jsonb_build_object('status',409); end if;
  return jsonb_build_object('status',201,'data',jsonb_build_object('ok',true));
 end if;
 m:=regexp_match(p_path,'^/relay/([0-9a-f]{32})$');
 if m is not null then
  select * into p from sc_relay.peers where id=m[1] for update;
  if not found or p.expires<=now_at or p.owner_seen<now_at-interval '90 seconds' or p.guest_seen<now_at-interval '90 seconds' then return jsonb_build_object('status',404); end if;
  if a=p.owner_hash then sender_side:='o'; other_side:='g'; sent:=p.owner_seq; received:=p.guest_seq; old_ack:=p.owner_ack;
  elsif a=p.guest_hash then sender_side:='g'; other_side:='o'; sent:=p.guest_seq; received:=p.owner_seq; old_ack:=p.guest_ack;
  else return jsonb_build_object('status',403); end if;
  if p_method='DELETE' then delete from sc_relay.peers where id=p.id; return jsonb_build_object('status',200,'data',jsonb_build_object('ok',true)); end if;
  if p_method<>'POST' or coalesce(b->>'ack','') !~ '^[0-9]{1,10}$' then return jsonb_build_object('status',400); end if;
  ack:=(b->>'ack')::bigint;
  if ack<old_ack or ack>received then return jsonb_build_object('status',409); end if;
  -- Validate before mutating; a send may be retried after a lost HTTP reply.
  if b ? 'cipher' then
   if coalesce(b->>'seq','') !~ '^[0-9]{1,10}$' or coalesce(b->>'cipher','') !~ '^[A-Za-z0-9_-]{40,100000}$' then return jsonb_build_object('status',400); end if;
   s:=(b->>'seq')::bigint; v:=b->>'cipher';
   if s>sent+1 or s<1 then return jsonb_build_object('status',409); end if;
   if s<=sent then
    if exists(select 1 from sc_relay.messages where peer_id=p.id and sc_relay.messages.side=sender_side and seq=s and cipher<>v) then return jsonb_build_object('status',409); end if;
   else
    if (select count(*) from sc_relay.messages where peer_id=p.id and sc_relay.messages.side=sender_side)>=16 then return jsonb_build_object('status',429); end if;
    insert into sc_relay.messages values(p.id,sender_side,s,v); sent:=s;
   end if;
  end if;
  delete from sc_relay.messages where peer_id=p.id and sc_relay.messages.side=other_side and seq<=ack;
  if sender_side='o' then update sc_relay.peers set owner_seq=sent,owner_ack=ack,owner_seen=now_at where id=p.id;
  else update sc_relay.peers set guest_seq=sent,guest_ack=ack,guest_seen=now_at where id=p.id; end if;
  select coalesce(jsonb_agg(jsonb_build_object('seq',q.seq,'cipher',q.cipher) order by q.seq),'[]'::jsonb) into rows from
   (select seq,cipher from sc_relay.messages where peer_id=p.id and sc_relay.messages.side=other_side and seq>ack order by seq limit 4) q;
  return jsonb_build_object('status',200,'data',jsonb_build_object('sent',sent,'messages',rows));
 end if;
 m:=regexp_match(p_path,'^/tables/([0-9a-f]{32})(?:/claims(?:/([0-9a-f]{32})(?:/(offer|answer|peer))?)?)?$');
 if m is null then return jsonb_build_object('status',404); end if;
 tid:=m[1]; cid:=m[2]; part:=m[3];
 select * into t from sc_relay.tables where id=tid for update;
 if not found or t.expires<=now_at then return jsonb_build_object('status',404); end if;
 own:=a=t.owner_hash; hold:=a=t.guest_hash;
 if p_path='/tables/'||tid then
  if p_method='GET' and hold then return jsonb_build_object('status',200,'data',jsonb_build_object('publicKey',t.public_key,'tag',t.tag,'hostProof',t.host_proof,'expires',floor(extract(epoch from t.expires)*1000)::bigint)); end if;
  if p_method='PUT' and own then update sc_relay.tables set expires=now_at+interval '10 minutes' where id=tid returning * into t; return jsonb_build_object('status',200,'data',jsonb_build_object('expires',floor(extract(epoch from t.expires)*1000)::bigint)); end if;
  if p_method='DELETE' and own then delete from sc_relay.tables where id=tid; return jsonb_build_object('status',200,'data',jsonb_build_object('ok',true)); end if;
 elsif cid is null then
  if p_method='GET' and own then
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'publicKey',public_key,'request',request,'phase',case when answer is not null then 'answered' when offer is not null then 'offered' else 'requested' end)),'[]'::jsonb) into rows from sc_relay.claims where table_id=tid and expires>now_at;
   return jsonb_build_object('status',200,'data',jsonb_build_object('claims',rows));
  end if;
  if p_method='POST' and hold then
   if coalesce(b->>'claim','') !~ '^[0-9a-f]{32}$' or coalesce(b->>'guestHash','') !~ '^[0-9a-f]{64}$' or coalesce(b->>'publicKey','') !~ '^04[0-9a-f]{128}$' or coalesce(b->>'request','') !~ '^[A-Za-z0-9_-]{40,4096}$' then return jsonb_build_object('status',400); end if;
   if (select count(*) from sc_relay.claims where table_id=tid)>=12 then return jsonb_build_object('status',429); end if;
   insert into sc_relay.claims(table_id,id,guest_hash,public_key,request,expires) values(tid,b->>'claim',b->>'guestHash',b->>'publicKey',b->>'request',least(t.expires,now_at+interval '2 minutes')) on conflict do nothing;
   if not found then return jsonb_build_object('status',409); end if;
   return jsonb_build_object('status',201,'data',jsonb_build_object('ok',true));
  end if;
 else
  select * into c from sc_relay.claims where table_id=tid and id=cid;
  if not found or c.expires<=now_at then return jsonb_build_object('status',404); end if;
  guest:=a=c.guest_hash;
  if part is null and p_method='DELETE' and (own or guest) then delete from sc_relay.claims where table_id=tid and id=cid; return jsonb_build_object('status',200,'data',jsonb_build_object('ok',true)); end if;
  if part='offer' and p_method='GET' and guest then return jsonb_build_object('status',200,'data',jsonb_build_object('value',c.offer)); end if;
  if part='answer' and p_method='GET' and own then return jsonb_build_object('status',200,'data',jsonb_build_object('value',c.answer)); end if;
  if p_method='PUT' and (part='offer' and own or part='answer' and guest) then
   v:=b->>'value';
   if coalesce(v,'') !~ '^[A-Za-z0-9_-]{40,100000}$' then return jsonb_build_object('status',400); end if;
   if part='offer' and (c.offer is null or c.offer=v) then update sc_relay.claims set offer=v where table_id=tid and id=cid;
   elsif part='answer' and c.offer is not null and (c.answer is null or c.answer=v) then update sc_relay.claims set answer=v where table_id=tid and id=cid;
   else return jsonb_build_object('status',409); end if;
   return jsonb_build_object('status',200,'data',jsonb_build_object('ok',true));
  end if;
  if part='peer' and p_method='POST' and own then
   if coalesce(b->>'id','') !~ '^[0-9a-f]{32}$' or coalesce(b->>'ownerHash','') !~ '^[0-9a-f]{64}$' or coalesce(b->>'guestHash','') !~ '^[0-9a-f]{64}$' or b->>'ownerHash'=b->>'guestHash' then return jsonb_build_object('status',400); end if;
   perform pg_advisory_xact_lock(8616202);
   if (select count(*) from sc_relay.peers)>=72 or (select count(*) from sc_relay.peers where table_tag=t.tag)>=12 then return jsonb_build_object('status',429); end if;
   insert into sc_relay.peers(id,table_tag,owner_hash,guest_hash,owner_seen,guest_seen,expires) values(b->>'id',t.tag,b->>'ownerHash',b->>'guestHash',now_at,now_at,now_at+interval '26 hours') on conflict do nothing;
   if not found then return jsonb_build_object('status',409); end if;
   return jsonb_build_object('status',201,'data',jsonb_build_object('ok',true));
  end if;
 end if;
 return jsonb_build_object('status',403);
end;
$$;
revoke all on function sc_relay.dispatch(text,text,text,jsonb) from public, anon, authenticated;
grant usage on schema sc_relay to anon, authenticated;
grant execute on function sc_relay.dispatch(text,text,text,jsonb) to anon, authenticated;
create function public.sc_relay_v1(p_method text,p_path text,p_auth text,p_body jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
 select sc_relay.dispatch(p_method,p_path,p_auth,p_body);
$$;
revoke all on function public.sc_relay_v1(text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.sc_relay_v1(text,text,text,jsonb) to anon, authenticated;
