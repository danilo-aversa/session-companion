-- F source-bound online authority. D remains independent. No direct table grants.
create table sc_private.session_tools (
 session_id uuid primary key references sc_private.sessions(id) on delete cascade,
 source jsonb not null, state jsonb not null, undo jsonb, events jsonb not null default '[]'::jsonb,
 receipts jsonb not null default '{}'::jsonb
);
alter table sc_private.session_tools enable row level security;
revoke all on sc_private.session_tools from public,anon,authenticated;

create function sc_private.f_id(v jsonb) returns boolean language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(v)='string' and (v#>>'{}') ~ '^[A-Za-z0-9_-]{1,128}$' and (v#>>'{}') not in ('__proto__','constructor','prototype'),false)
$$;
create function sc_private.f_text(v jsonb,n int,required boolean default true) returns boolean language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(v)='string' and length(v#>>'{}')<=n and (not required or length(btrim(v#>>'{}'))>0),false)
$$;
create function sc_private.f_array(v jsonb,n int,minimum int default 0) returns boolean language sql immutable set search_path='' as $$
 select case when jsonb_typeof(v)='array' then jsonb_array_length(v) between minimum and n else false end
$$;
create function sc_private.f_value(v jsonb,d jsonb) returns boolean language sql immutable set search_path='' as $$
 select coalesce(case d->>'kind' when 'boolean' then jsonb_typeof(v)='boolean'
 when 'integer' then sc_private.integer(v,(d->>'min')::numeric,(d->>'max')::numeric)
 when 'enum' then sc_private.f_id(v) and (d->'values') @> jsonb_build_array(v) else false end,false)
$$;
create function sc_private.f_config(v jsonb) returns boolean language plpgsql immutable set search_path='' as $$
begin
 if not sc_private.f_id(v->'id') or not sc_private.f_text(v->'label',256) then return false;end if;
 case v->>'kind' when 'clock' then return sc_private.keys(v,array['kind','id','label','segments']) and sc_private.integer(v->'segments',1,100);
 when 'timer' then return sc_private.keys(v,array['kind','id','label','durationMs']) and sc_private.integer(v->'durationMs',1000,86400000);
 else return coalesce(v->>'kind' in ('initiative','journal','handout','party') and sc_private.keys(v,array['kind','id','label']),false);end case;
end $$;
create function sc_private.f_initial_tool(v jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('id',v->'id','kind',v->'kind')||case v->>'kind'
 when 'initiative' then '{"entries":[],"turn":0,"round":1}'::jsonb when 'clock' then '{"value":0}'::jsonb
 when 'timer' then jsonb_build_object('remainingMs',v->'durationMs','deadline',null)
 when 'journal' then '{"entries":[]}'::jsonb else '{}'::jsonb end
$$;
-- Result is {ok,nodes} or SQL NULL on malformed/oversized condition.
create function sc_private.f_pred(p jsonb,defs jsonb,vals jsonb,depth int default 1) returns jsonb language plpgsql immutable set search_path='' as $$
declare op text:=p->>'op';sub jsonb;result jsonb;passed boolean;nodes int:=1;d jsonb;v jsonb;
begin
 if depth>6 or octet_length(p::text)>32768 then return null;end if;
 if op in ('all','any') then
  if not sc_private.keys(p,array['op','conditions']) or not sc_private.f_array(p->'conditions',16,1) then return null;end if;
  passed:=op='all';
  for sub in select value from jsonb_array_elements(p->'conditions') loop
   result:=sc_private.f_pred(sub,defs,vals,depth+1);if result is null then return null;end if;
   nodes:=nodes+(result->>'nodes')::int;if nodes>128 then return null;end if;
   if op='all' then passed:=passed and (result->>'ok')::boolean;else passed:=passed or (result->>'ok')::boolean;end if;
  end loop;
 elsif op='not' then
  if not sc_private.keys(p,array['op','condition']) then return null;end if;
  result:=sc_private.f_pred(p->'condition',defs,vals,depth+1);if result is null or (result->>'nodes')::int>=128 then return null;end if;
  nodes:=1+(result->>'nodes')::int;passed:=not (result->>'ok')::boolean;
 else
  if not sc_private.keys(p,array['op','variableId','value']) or not sc_private.f_id(p->'variableId') then return null;end if;
  d:=defs->(p->>'variableId');v:=vals->(p->>'variableId');
  if d is null or not sc_private.f_value(p->'value',d) then return null;end if;
  if op='eq' then passed:=v=p->'value';
  elsif d->>'kind'='integer' and op in ('lt','lte','gt','gte') then
   passed:=case op when 'lt' then v<(p->'value') when 'lte' then v<=(p->'value') when 'gt' then v>(p->'value') else v>=(p->'value') end;
  else return null;end if;
 end if;
 return jsonb_build_object('ok',passed,'nodes',nodes);
end $$;
create function sc_private.f_context(v jsonb) returns boolean language sql immutable set search_path='' as $$
 select coalesce(case v->>'kind'
 when 'section' then sc_private.keys(v,array['kind','position']) and sc_private.keys(v->'position',array['chapterId','sectionId']) and sc_private.f_id(v->'position'->'chapterId') and sc_private.f_id(v->'position'->'sectionId')
 when 'entity' then sc_private.keys(v,array['kind','ref']) and sc_private.keys(v->'ref',array['id','type']) and sc_private.f_id(v->'ref'->'id') and v->'ref'->>'type' in ('location','npc','encounter','clue','objective','handout','lore')
 when 'region' then sc_private.keys(v,array['kind','ref']) and sc_private.keys(v->'ref',array['mapId','floorId','regionId']) and sc_private.f_id(v->'ref'->'mapId') and sc_private.f_id(v->'ref'->'floorId') and sc_private.f_id(v->'ref'->'regionId')
 when 'element' then sc_private.keys(v,array['kind','mapId','floorId','elementId']) and sc_private.f_id(v->'mapId') and sc_private.f_id(v->'floorId') and sc_private.f_id(v->'elementId')
 else false end,false)
$$;
revoke all on function sc_private.f_context(jsonb) from public,anon,authenticated;
-- Validate the owner's immutable declaration; no mutable state is accepted.
create function sc_private.f_source(s jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare d jsonb;v jsonb;a jsonb;e jsonb;h jsonb;k text;defs jsonb:='{}';vals jsonb:='{}';seen text[]:='{}';choices text[];
begin
 if octet_length(s::text)>262144 or not sc_private.keys(s,array['schemaVersion','sourceDigest','definition','handouts','contexts']) or s->'schemaVersion'<>'1'::jsonb or jsonb_typeof(s->'sourceDigest')<>'string' or (s->>'sourceDigest') !~ '^[a-f0-9]{64}$' then return false;end if;
 d:=s->'definition';if not sc_private.keys(d,array['schemaVersion','variables','actions','utilities']) or d->'schemaVersion'<>'1'::jsonb or not sc_private.f_array(d->'variables',128) or not sc_private.f_array(d->'actions',128) or not sc_private.f_array(d->'utilities',32) or not sc_private.f_array(s->'handouts',32) or not sc_private.f_array(s->'contexts',4096) then return false;end if;
 for h in select value from jsonb_array_elements(s->'contexts') loop if not sc_private.f_context(h) then return false;end if;end loop;
 for h in select value from jsonb_array_elements(s->'handouts') loop
  if not sc_private.keys(h,array['id','title','text']) or not sc_private.f_id(h->'id') or not sc_private.f_text(h->'title',256) or not sc_private.f_text(h->'text',16384,false) or h->>'id'=any(seen) then return false;end if;seen:=array_append(seen,h->>'id');
 end loop;
 for v in select value from jsonb_array_elements(d->'variables') loop
  k:=v->>'id';if not sc_private.f_id(v->'id') or not sc_private.f_text(v->'label',256) or defs ? k then return false;end if;
  if v->>'kind'='boolean' then if not sc_private.keys(v,array['id','label','kind','initial']) then return false;end if;
  elsif v->>'kind'='integer' then
   if not sc_private.keys(v,array['id','label','kind','initial','min','max']) or not sc_private.integer(v->'min',-1000000,1000000) or not sc_private.integer(v->'max',-1000000,1000000) then return false;end if;
   if (v->>'min')::numeric>(v->>'max')::numeric then return false;end if;
  elsif v->>'kind'='enum' then
   if not sc_private.keys(v,array['id','label','kind','initial','values']) or not sc_private.f_array(v->'values',32,1) then return false;end if;
   choices:='{}';for e in select value from jsonb_array_elements(v->'values') loop if not sc_private.f_id(e) or (e#>>'{}')=any(choices) then return false;end if;choices:=array_append(choices,e#>>'{}');end loop;
  else return false;end if;
  if not sc_private.f_value(v->'initial',v) then return false;end if;defs:=defs||jsonb_build_object(k,v);vals:=vals||jsonb_build_object(k,v->'initial');
 end loop;
 seen:='{}';
 for a in select value from jsonb_array_elements(d->'actions') loop
  if not sc_private.keys(a,array['id','label','effects'],array['context','condition']) or not sc_private.f_id(a->'id') or not sc_private.f_text(a->'label',256) or a->>'id'=any(seen) or not sc_private.f_array(a->'effects',16,1) then return false;end if;seen:=array_append(seen,a->>'id');
  if a ? 'context' and not exists(select 1 from jsonb_array_elements(s->'contexts') q where q=a->'context') then return false;end if;
  if a ? 'condition' and sc_private.f_pred(a->'condition',defs,vals) is null then return false;end if;
  for e in select value from jsonb_array_elements(a->'effects') loop
   if e->>'op'='request-disclosure' then
    if not sc_private.keys(e,array['op','handoutId']) or not sc_private.f_id(e->'handoutId') or not exists(select 1 from jsonb_array_elements(s->'handouts') h0 where h0->'id'=e->'handoutId') then return false;end if;
   else
    if not sc_private.f_id(e->'variableId') then return false;end if;v:=defs->(e->>'variableId');if v is null then return false;end if;
    if e->>'op'='set' then if not sc_private.keys(e,array['op','variableId','value']) or not sc_private.f_value(e->'value',v) then return false;end if;
    elsif e->>'op'='increment' then if not sc_private.keys(e,array['op','variableId','delta']) or v->>'kind'<>'integer' or not sc_private.integer(e->'delta',-1000000,1000000) then return false;end if;
    else return false;end if;
   end if;
  end loop;
 end loop;
 seen:='{}';for v in select value from jsonb_array_elements(d->'utilities') loop if not sc_private.f_config(v) or v->>'id'=any(seen) then return false;end if;seen:=array_append(seen,v->>'id');end loop;
 return true;
end $$;
create function sc_private.f_initial(s jsonb,scope jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('schemaVersion',1,'scope',scope,'sourceDigest',s->'sourceDigest','version',0,
 'values',coalesce((select jsonb_object_agg(v->>'id',v->'initial') from jsonb_array_elements(s->'definition'->'variables') v),'{}'::jsonb),
 'configs',s->'definition'->'utilities','tools',coalesce((select jsonb_agg(sc_private.f_initial_tool(v) order by ordinality) from jsonb_array_elements(s->'definition'->'utilities') with ordinality q(v,ordinality)),'[]'::jsonb),
 'pinned','[]'::jsonb,'publishedHandouts','[]'::jsonb,'publishedClocks','[]'::jsonb,'history','[]'::jsonb,'archived',false)
$$;
create function sc_private.f_disclosure(src jsonb,s jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('handouts',coalesce((select jsonb_agg(h||jsonb_build_object('assetIds','[]'::jsonb) order by p.ordinality) from jsonb_array_elements(s->'publishedHandouts') with ordinality p(v,ordinality) join lateral jsonb_array_elements(src->'handouts') h on p.v->'id'=h->'id'),'[]'::jsonb),
 'clocks',coalesce((select jsonb_agg(jsonb_build_object('id',c->'id','label',c->'label','segments',c->'segments','value',t->'value') order by p.ordinality) from jsonb_array_elements(s->'publishedClocks') with ordinality p(v,ordinality) join lateral jsonb_array_elements(s->'configs') c on c->'id'=p.v join lateral jsonb_array_elements(s->'tools') t on t->'id'=c->'id' where c->>'kind'='clock'),'[]'::jsonb))
$$;

-- Private pure transition. No database writes before every condition/effect is checked.
create function sc_private.f_reduce(src jsonb,s jsonb,a jsonb,prior_undo jsonb,at_ms bigint) returns jsonb language plpgsql immutable set search_path='' as $$
declare k text:=a->>'kind';key text:=a->>'id';d jsonb;defs jsonb;act jsonb;e jsonb;v jsonb;cfg jsonb;t jsonb;idx int;idx2 int;n bigint;turn_no int;round_no int;remaining bigint;entry jsonb;old_entry jsonb;entries jsonb;history jsonb;requests jsonb:='[]';undo jsonb:=null;label text:=k;overridden boolean:=false;version_no bigint:=(s->>'version')::bigint+1;seen text[]:='{}';
begin
 if octet_length(a::text)>131072 or jsonb_typeof(a)<>'object' or k is null or version_no>9007199254740990 then return null;end if;
 if k='trigger' then
  if not sc_private.keys(a,array['kind','actionId','override']) or not sc_private.f_id(a->'actionId') or jsonb_typeof(a->'override')<>'boolean' then return null;end if;
  select value into act from jsonb_array_elements(src->'definition'->'actions') where value->'id'=a->'actionId';if not found then return null;end if;
  select coalesce(jsonb_object_agg(value->>'id',value),'{}'::jsonb) into defs from jsonb_array_elements(src->'definition'->'variables');
  overridden:=(a->>'override')::boolean;label:=act->>'label';
  if act ? 'condition' and not ((sc_private.f_pred(act->'condition',defs,s->'values')->>'ok')::boolean) and not overridden then return '{"kind":"condition-failed","reasons":["Declared condition is not satisfied"]}'::jsonb;end if;
  v:=s->'values';undo:=jsonb_build_object('version',version_no,'values',v);
  for e in select value from jsonb_array_elements(act->'effects') loop
   if e->>'op'='request-disclosure' then requests:=requests||jsonb_build_array(e->'handoutId');undo:=null;
   else key:=e->>'variableId';d:=defs->key;entry:=case when e->>'op'='set' then e->'value' else to_jsonb((v->>key)::numeric+(e->>'delta')::numeric) end;
    if not sc_private.f_value(entry,d) then return null;end if;v:=jsonb_set(v,array[key],entry);end if;
  end loop;s:=jsonb_set(s,'{values}',v);
 elsif k='undo' then
  if not sc_private.keys(a,array['kind']) or prior_undo is null or prior_undo->'version'<>s->'version' then return null;end if;
  s:=jsonb_set(s,'{values}',prior_undo->'values');
 elsif k='add-tool' then
  cfg:=a->'config';if not sc_private.keys(a,array['kind','config']) or not sc_private.f_config(cfg) or jsonb_array_length(s->'configs')>=32 or exists(select 1 from jsonb_array_elements(s->'configs') c where c->'id'=cfg->'id') then return null;end if;
  s:=jsonb_set(jsonb_set(s,'{configs}',s->'configs'||jsonb_build_array(cfg)),'{tools}',s->'tools'||jsonb_build_array(sc_private.f_initial_tool(cfg)));
 elsif k in ('handout-publish','handout-revoke') then
  if not sc_private.f_id(a->'handoutId') or not exists(select 1 from jsonb_array_elements(src->'handouts') h where h->'id'=a->'handoutId') then return null;end if;
  if k='handout-publish' then
   if not sc_private.keys(a,array['kind','handoutId'],array['assetIds']) or (a ? 'assetIds' and a->'assetIds'<>'[]'::jsonb) then return null;end if;
  elsif not sc_private.keys(a,array['kind','handoutId']) then return null;end if;
  select coalesce(jsonb_agg(value order by ordinality),'[]'::jsonb) into entries from jsonb_array_elements(s->'publishedHandouts') with ordinality where value->'id'<>a->'handoutId';
  if k='handout-publish' then entries:=entries||jsonb_build_array(jsonb_build_object('id',a->'handoutId','assetIds','[]'::jsonb));end if;
  s:=jsonb_set(s,'{publishedHandouts}',entries);
 else
  if not sc_private.f_id(a->'id') then return null;end if;
  select value into cfg from jsonb_array_elements(s->'configs') where value->>'id'=key;if not found then return null;end if;
  select value,(ordinality-1)::int into t,idx from jsonb_array_elements(s->'tools') with ordinality where value->>'id'=key;if not found then return null;end if;
  if k in ('remove-tool','pin','unpin','clock-reset','clock-publish','clock-revoke','timer-start','timer-pause','timer-reset') and not sc_private.keys(a,array['kind','id']) then return null;end if;
  if k='remove-tool' then
   select coalesce(jsonb_agg(value order by ordinality),'[]'::jsonb) into entries from jsonb_array_elements(s->'configs') with ordinality where value->>'id'<>key;
   s:=jsonb_set(jsonb_set(jsonb_set(jsonb_set(s,'{configs}',entries),'{tools}',(s->'tools')-idx),'{pinned}',(s->'pinned')-key),'{publishedClocks}',(s->'publishedClocks')-key);idx:=null;
  elsif k in ('pin','unpin') then
   entries:=s->'pinned';if k='unpin' then entries:=entries-key;elsif not entries @> jsonb_build_array(key) then entries:=entries||jsonb_build_array(key);end if;s:=jsonb_set(s,'{pinned}',entries);
  elsif k in ('clock-step','clock-reset','clock-publish','clock-revoke') and cfg->>'kind'='clock' then
   if k='clock-step' then if not sc_private.keys(a,array['kind','id','delta']) or not sc_private.integer(a->'delta',-100,100) then return null;end if;n:=(t->>'value')::bigint+(a->>'delta')::bigint;if n<0 or n>(cfg->>'segments')::bigint then return null;end if;t:=jsonb_set(t,'{value}',to_jsonb(n));
   elsif k='clock-reset' then t:=jsonb_set(t,'{value}','0'::jsonb);
   else entries:=s->'publishedClocks';if k='clock-revoke' then entries:=entries-key;elsif not entries @> jsonb_build_array(key) then entries:=entries||jsonb_build_array(key);end if;s:=jsonb_set(s,'{publishedClocks}',entries);end if;
  elsif k in ('timer-start','timer-pause','timer-reset') and cfg->>'kind'='timer' then
   remaining:=(t->>'remainingMs')::bigint;if t->'deadline'<>'null'::jsonb then remaining:=greatest(0,least(remaining,(t->>'deadline')::bigint-at_ms));end if;
   if k='timer-start' then if remaining=0 or t->'deadline'<>'null'::jsonb then return null;end if;t:=jsonb_set(jsonb_set(t,'{remainingMs}',to_jsonb(remaining)),'{deadline}',to_jsonb(at_ms+remaining));
   elsif k='timer-pause' then t:=jsonb_set(jsonb_set(t,'{remainingMs}',to_jsonb(remaining)),'{deadline}','null'::jsonb);
   else t:=jsonb_set(jsonb_set(t,'{remainingMs}',cfg->'durationMs'),'{deadline}','null'::jsonb);end if;
  elsif k='initiative-set' and cfg->>'kind'='initiative' then
   if not sc_private.keys(a,array['kind','id','entries']) or not sc_private.f_array(a->'entries',64) then return null;end if;
   for entry in select value from jsonb_array_elements(a->'entries') loop
    if not sc_private.keys(entry,array['id','label','initiative','notes'],array['entity','character']) or not sc_private.f_id(entry->'id') or entry->>'id'=any(seen) or not sc_private.f_text(entry->'label',256) or not sc_private.integer(entry->'initiative',-1000000,1000000) or not sc_private.f_text(entry->'notes',2048,false) then return null;end if;seen:=array_append(seen,entry->>'id');
    if entry ? 'entity' and not exists(select 1 from jsonb_array_elements(src->'contexts') q where q=jsonb_build_object('kind','entity','ref',entry->'entity')) then return null;end if;
    if entry ? 'character' and (not sc_private.keys(entry->'character',array['id','revision']) or not sc_private.f_id(entry->'character'->'id') or not sc_private.f_id(entry->'character'->'revision')) then return null;end if;
   end loop;
   old_entry:=(t->'entries')->((t->>'turn')::int);select (ordinality-1)::int into idx2 from jsonb_array_elements(a->'entries') with ordinality where value->'id'=old_entry->'id';
   t:=jsonb_set(jsonb_set(t,'{entries}',a->'entries'),'{turn}',to_jsonb(coalesce(idx2,0)));
  elsif k='initiative-step' and cfg->>'kind'='initiative' then
   if not sc_private.keys(a,array['kind','id','direction']) or a->'direction' not in ('1'::jsonb,'-1'::jsonb) then return null;end if;
   n:=jsonb_array_length(t->'entries');if n=0 then return null;end if;turn_no:=(t->>'turn')::int;round_no:=(t->>'round')::int;
   if a->'direction'='1'::jsonb then if turn_no=n-1 then turn_no:=0;round_no:=round_no+1;else turn_no:=turn_no+1;end if;elsif turn_no>0 then turn_no:=turn_no-1;elsif round_no>1 then round_no:=round_no-1;turn_no:=n-1;end if;
   if round_no>1000000 then return null;end if;t:=jsonb_set(jsonb_set(t,'{turn}',to_jsonb(turn_no)),'{round}',to_jsonb(round_no));
  elsif k in ('journal-add','journal-edit','journal-remove') and cfg->>'kind'='journal' then
   if not sc_private.f_id(a->'entryId') then return null;end if;
   select value,(ordinality-1)::int into old_entry,idx2 from jsonb_array_elements(t->'entries') with ordinality where value->'id'=a->'entryId';
   if k='journal-remove' then if not sc_private.keys(a,array['kind','id','entryId']) or old_entry is null then return null;end if;t:=jsonb_set(t,'{entries}',(t->'entries')-idx2);
   else
    if not sc_private.keys(a,array['kind','id','entryId','text'],array['context']) or not sc_private.f_text(a->'text',4096) or (a ? 'context' and not exists(select 1 from jsonb_array_elements(src->'contexts') q where q=a->'context')) then return null;end if;
    if k='journal-add' and (old_entry is not null or jsonb_array_length(t->'entries')>=128) or k='journal-edit' and old_entry is null then return null;end if;
    n:=coalesce((old_entry->>'createdAt')::bigint,at_ms);entry:=jsonb_build_object('id',a->'entryId','text',a->'text','createdAt',n,'updatedAt',greatest(n,at_ms));if a ? 'context' then entry:=entry||jsonb_build_object('context',a->'context');end if;
    if old_entry is null then t:=jsonb_set(t,'{entries}',(t->'entries')||jsonb_build_array(entry));else t:=jsonb_set(t,array['entries',idx2::text],entry);end if;
   end if;
  else return null;end if;
  if idx is not null then s:=jsonb_set(s,array['tools',idx::text],t);end if;
 end if;
 history:=(s->'history')||jsonb_build_array(jsonb_build_object('version',version_no,'at',at_ms,'kind',k,'label',label,'override',overridden,'requests',requests));if jsonb_array_length(history)>128 then history:=history-0;end if;
 s:=jsonb_set(jsonb_set(s,'{history}',history),'{version}',to_jsonb(version_no));if octet_length(s::text)>524288 then return null;end if;
 return jsonb_build_object('kind','applied','state',s,'undo',undo);
end $$;
-- All public entry points use the existing D uid/permanent/membership/expiry authority.
create function sc_private.f_snapshot(p_session uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=sc_private.uid();s sc_private.sessions;t sc_private.session_tools;
begin
 if u is null then return '{"kind":"denied"}';end if;select * into s from sc_private.sessions where id=p_session for share;
 if not found or not sc_private.active(s) then return '{"kind":"denied"}';end if;
 if s.owner_uid=u and sc_private.permanent() then
  select * into t from sc_private.session_tools where session_id=s.id;if not found then return '{"kind":"uninitialized"}';end if;
  return jsonb_build_object('kind','owner','state',t.state);
 end if;
 if not exists(select 1 from sc_private.members m where m.session_id=s.id and m.uid=u and m.status='approved') then return '{"kind":"denied"}';end if;
 select * into t from sc_private.session_tools where session_id=s.id;
 if not found then return '{"kind":"guest","disclosure":{"handouts":[],"clocks":[]}}';end if;
 return jsonb_build_object('kind','guest','disclosure',sc_private.f_disclosure(t.source,t.state));
end $$;
create function sc_private.f_init(p_session uuid,p_source jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=sc_private.uid();s sc_private.sessions;t sc_private.session_tools;st jsonb;
begin
 if u is null then return '{"kind":"denied"}';end if;select * into s from sc_private.sessions where id=p_session for update;
 if not found or s.owner_uid<>u or not sc_private.permanent() or not sc_private.active(s) then return '{"kind":"denied"}';end if;
 if not s.package_ready or p_source->'sourceDigest' is distinct from s.adventure->'digest' or not sc_private.f_source(p_source) then return '{"kind":"invalid"}';end if;
 select * into t from sc_private.session_tools where session_id=s.id;
 if found then if t.source<>p_source then return '{"kind":"invalid"}';end if;return jsonb_build_object('kind','owner','state',t.state);end if;
 st:=sc_private.f_initial(p_source,jsonb_build_object('id',s.adventure->'id','revision',s.adventure->'revision','sessionId',s.id));
 insert into sc_private.session_tools(session_id,source,state) values(s.id,p_source,st);
 update sc_private.sessions set version=version+1 where id=s.id;return jsonb_build_object('kind','owner','state',st);
end $$;
create function sc_private.f_command(p_session uuid,p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=sc_private.uid();s sc_private.sessions;t sc_private.session_tools;result jsonb;receipt jsonb;req text;fp text;at_ms bigint;next_events jsonb;
begin
 if u is null then return '{"kind":"denied"}';end if;select * into s from sc_private.sessions where id=p_session for update;
 if not found or s.owner_uid<>u or not sc_private.permanent() or not sc_private.active(s) then return '{"kind":"denied"}';end if;
 if sc_private.limited(u,'f-command',120) then return '{"kind":"rate-limited"}';end if;
 if octet_length(p_command::text)>140000 or not sc_private.keys(p_command,array['schemaVersion','requestId','expectedVersion','action']) or p_command->'schemaVersion'<>'1'::jsonb or not sc_private.f_id(p_command->'requestId') or not sc_private.integer(p_command->'expectedVersion',0,9007199254740990) then return '{"kind":"invalid"}';end if;
 select * into t from sc_private.session_tools where session_id=s.id for update;if not found then return '{"kind":"invalid"}';end if;
 req:=p_command->>'requestId';fp:=encode(extensions.digest(p_command::text,'sha256'),'hex');receipt:=t.receipts->req;
 if receipt is not null then if receipt->>'digest'<>fp then return '{"kind":"invalid"}';end if;return jsonb_build_object('kind','duplicate','version',receipt->'version','state',t.state);end if;
 if p_command->'expectedVersion'<>t.state->'version' then return jsonb_build_object('kind','conflict','version',t.state->'version','state',t.state);end if;
 if jsonb_array_length(t.events)>=512 then return '{"kind":"rate-limited"}';end if;
 at_ms:=floor(extract(epoch from clock_timestamp())*1000)::bigint;result:=sc_private.f_reduce(t.source,t.state,p_command->'action',t.undo,at_ms);
 if result is null then return '{"kind":"invalid"}';end if;
 if result->>'kind'='condition-failed' then return result||jsonb_build_object('state',t.state);end if;
 next_events:=t.events||jsonb_build_array(jsonb_build_object('action',p_command->'action','at',at_ms));if octet_length(next_events::text)>524288 then return '{"kind":"rate-limited"}';end if;
 update sc_private.session_tools set state=result->'state',undo=nullif(result->'undo','null'::jsonb),events=next_events,receipts=t.receipts||jsonb_build_object(req,jsonb_build_object('digest',fp,'version',result->'state'->'version')) where session_id=s.id;
 update sc_private.sessions set version=version+1 where id=s.id;
 return jsonb_build_object('kind','applied','version',result->'state'->'version','state',result->'state');
end $$;
create function public.sc_f_snapshot(p_session uuid) returns jsonb language sql security invoker set search_path='' as $$ select sc_private.f_snapshot(p_session) $$;
create function public.sc_f_init(p_session uuid,p_source jsonb) returns jsonb language sql security invoker set search_path='' as $$ select sc_private.f_init(p_session,p_source) $$;
create function public.sc_f_command(p_session uuid,p_command jsonb) returns jsonb language sql security invoker set search_path='' as $$ select sc_private.f_command(p_session,p_command) $$;
revoke all on function public.sc_f_snapshot(uuid),public.sc_f_init(uuid,jsonb),public.sc_f_command(uuid,jsonb) from public,anon,authenticated;
revoke all on function sc_private.f_snapshot(uuid),sc_private.f_init(uuid,jsonb),sc_private.f_command(uuid,jsonb) from public,anon,authenticated;
revoke all on function sc_private.f_id(jsonb),sc_private.f_text(jsonb,int,boolean),sc_private.f_array(jsonb,int,int),sc_private.f_value(jsonb,jsonb),sc_private.f_config(jsonb),sc_private.f_initial_tool(jsonb),sc_private.f_pred(jsonb,jsonb,jsonb,int),sc_private.f_source(jsonb),sc_private.f_initial(jsonb,jsonb),sc_private.f_disclosure(jsonb,jsonb),sc_private.f_reduce(jsonb,jsonb,jsonb,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.sc_f_snapshot(uuid),public.sc_f_init(uuid,jsonb),public.sc_f_command(uuid,jsonb),sc_private.f_snapshot(uuid),sc_private.f_init(uuid,jsonb),sc_private.f_command(uuid,jsonb) to authenticated;

-- Restore only into a fresh, package-ready, undisclosed D session; replay validated inputs.
create function sc_private.f_backup(p_session uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=sc_private.uid();s sc_private.sessions;t sc_private.session_tools;
begin
 if u is null then return '{"kind":"denied"}';end if;
 select * into s from sc_private.sessions where id=p_session for share;
 if not found or s.owner_uid<>u or not sc_private.permanent() then return '{"kind":"denied"}';end if;
 select * into t from sc_private.session_tools where session_id=s.id;
 if not found then return '{"kind":"uninitialized"}';end if;
 return jsonb_build_object('kind','backup','sourceDigest',t.source->'sourceDigest','events',t.events);
end $$;
create function sc_private.f_restore(p_session uuid,p_source jsonb,p_events jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=sc_private.uid();s sc_private.sessions;st jsonb;prior jsonb:=null;e jsonb;result jsonb;
begin
 if u is null then return '{"kind":"denied"}';end if;
 select * into s from sc_private.sessions where id=p_session for update;
 if not found or s.owner_uid<>u or not sc_private.permanent() or not sc_private.active(s) then return '{"kind":"denied"}';end if;
 if not s.package_ready or p_source->'sourceDigest' is distinct from s.adventure->'digest' or not sc_private.f_source(p_source) or not sc_private.f_array(p_events,512) or octet_length(p_events::text)>524288 or exists(select 1 from sc_private.session_tools where session_id=s.id) or exists(select 1 from sc_private.members where session_id=s.id and status='approved') then return '{"kind":"invalid"}';end if;
 st:=sc_private.f_initial(p_source,jsonb_build_object('id',s.adventure->'id','revision',s.adventure->'revision','sessionId',s.id));
 for e in select value from jsonb_array_elements(p_events) loop
  if not sc_private.keys(e,array['action','at']) or not sc_private.integer(e->'at',0,9007199168340991) then return '{"kind":"invalid"}';end if;
  result:=sc_private.f_reduce(p_source,st,e->'action',prior,(e->>'at')::bigint);
  if result is null or result->>'kind'<>'applied' then return '{"kind":"invalid"}';end if;
  st:=result->'state';prior:=nullif(result->'undo','null'::jsonb);
 end loop;
 insert into sc_private.session_tools(session_id,source,state,undo,events) values(s.id,p_source,st,prior,p_events);
 update sc_private.sessions set version=version+1 where id=s.id;
 return jsonb_build_object('kind','owner','state',st);
end $$;
create function public.sc_f_backup(p_session uuid) returns jsonb language sql security invoker set search_path='' as $$ select sc_private.f_backup(p_session) $$;
create function public.sc_f_restore(p_session uuid,p_source jsonb,p_events jsonb) returns jsonb language sql security invoker set search_path='' as $$ select sc_private.f_restore(p_session,p_source,p_events) $$;
revoke all on function public.sc_f_backup(uuid),public.sc_f_restore(uuid,jsonb,jsonb),sc_private.f_backup(uuid),sc_private.f_restore(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.sc_f_backup(uuid),public.sc_f_restore(uuid,jsonb,jsonb),sc_private.f_backup(uuid),sc_private.f_restore(uuid,jsonb,jsonb) to authenticated;
