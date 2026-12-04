begin;

create schema rex_private;
revoke all on schema rex_private from public, anon, authenticated;

create table rex_private.members (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table rex_private.cards (
  owner_id uuid not null references rex_private.members(user_id) on delete cascade,
  id uuid not null,
  current_version integer not null check (current_version between 0 and 500),
  primary key (owner_id, id)
);
create table rex_private.versions (
  owner_id uuid not null,
  card_id uuid not null,
  version integer not null check (version between 1 and 500),
  saved_at timestamptz not null,
  data jsonb not null,
  primary key (owner_id, card_id, version),
  foreign key (owner_id, card_id) references rex_private.cards(owner_id,id) on delete cascade
);
alter table rex_private.members enable row level security;
alter table rex_private.cards enable row level security;
alter table rex_private.versions enable row level security;
revoke all on all tables in schema rex_private from public, anon, authenticated;

create function rex_private.member()
returns uuid language plpgsql stable security invoker set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not exists (select 1 from rex_private.members where user_id = uid) then
    raise exception 'Ce compte n’est pas autorisé à accéder au carnet.' using errcode = '42501';
  end if;
  return uid;
end;
$$;

create function rex_private.check_data(doc jsonb, uid uuid, card uuid)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  key text;
  val jsonb;
  linked uuid;
  field_keys text[] := array[
    'title','project','date','type','nature','status','proof','confidence',
    'domain','task','skill','context','problem','solution','alternatives','sources',
    'limits','consequences','examples','tags','links','review','action','actionDate','change'
  ];
begin
  if pg_catalog.jsonb_typeof(doc) is distinct from 'object' or pg_catalog.octet_length(doc::text) > 200000 then
    raise exception 'Fiche invalide ou trop volumineuse.';
  end if;
  if (select pg_catalog.count(*) from pg_catalog.jsonb_object_keys(doc)) <> pg_catalog.cardinality(field_keys)
     or not (doc ?& field_keys) then
    raise exception 'Les champs de la fiche sont incomplets ou non reconnus.';
  end if;
  for key, val in select * from pg_catalog.jsonb_each(doc) loop
    if key in ('tags','links') then
      if pg_catalog.jsonb_typeof(val) <> 'array' or pg_catalog.jsonb_array_length(val) > 100 then
        raise exception 'Tags ou liens invalides.';
      end if;
      if exists (select 1 from pg_catalog.jsonb_array_elements(val) as item(v)
            where pg_catalog.jsonb_typeof(item.v) <> 'string'
               or pg_catalog.char_length(item.v #>> '{}') > 100
               or pg_catalog.btrim(item.v #>> '{}') = '') then
        raise exception 'Tag ou lien non valide.';
      end if;
    elsif pg_catalog.jsonb_typeof(val) <> 'string' or
          pg_catalog.char_length(val #>> '{}') > (case when key in ('title','project','domain','task','skill') then 160 else 10000 end) then
      raise exception 'Champ invalide ou trop long : %', key;
    end if;
  end loop;
  if pg_catalog.btrim(doc->>'title') = '' or pg_catalog.btrim(doc->>'project') = '' or doc->>'date' = ''
     or doc->>'type' not in ('experience','decision','erreur','solution','methode','source','rex')
     or doc->>'nature' not in ('fait','observation','interpretation','hypothese','validation')
     or doc->>'status' not in ('actif','verifier','approfondir','archive')
     or doc->>'proof' not in ('aucune','interne','documentee','recoupee')
     or doc->>'confidence' not in ('faible','moyenne','forte') then
    raise exception 'Informations obligatoires ou catégories invalides.';
  end if;
  foreach key in array array['date','review','actionDate'] loop
    if doc->>key <> '' and (doc->>key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or
       pg_catalog.to_char((doc->>key)::date,'YYYY-MM-DD') <> doc->>key) then
      raise exception 'Date invalide : %', key;
    end if;
  end loop;
  if doc->>'nature' = 'fait' and (doc->>'proof' = 'aucune' or pg_catalog.btrim(doc->>'sources') = '') then
    raise exception 'Un fait vérifié exige une preuve et sa référence.';
  end if;
  if doc->>'nature' = 'validation' and (doc->>'type' <> 'decision' or pg_catalog.btrim(doc->>'solution') = '') then
    raise exception 'Une décision validée exige une solution retenue.';
  end if;
  for linked in select value::uuid from pg_catalog.jsonb_array_elements_text(doc->'links') loop
    if linked = card or not exists (select 1 from rex_private.cards where owner_id = uid and id = linked) then
      raise exception 'Lien vers une fiche inaccessible ou non valide.';
    end if;
  end loop;
end;
$$;

create function public.rex_read()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := rex_private.member();
begin
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', c.id, 'versions', c.history) order by c.id)
    from (
      select v.card_id as id, pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('version',v.version,'at',v.saved_at,'data',v.data)
        order by v.version
      ) as history
      from rex_private.versions v where v.owner_id = uid group by v.card_id
    ) c
  ),'[]'::jsonb);
end;
$$;

create function public.rex_save(card uuid, expected integer, doc jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := rex_private.member();
  previous integer;
  ts timestamptz := pg_catalog.date_trunc('milliseconds',pg_catalog.clock_timestamp());
begin
  if card is null or expected is null then raise exception 'Identifiant ou version manquants.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,0));
  select current_version into previous from rex_private.cards where owner_id = uid and id = card;
  if coalesce(previous,0) <> expected then
    raise exception 'Cette fiche a été modifiée ailleurs. Recharge les données avant de reprendre.' using errcode = '40001';
  end if;
  if expected >= 500 then raise exception 'Limite de 500 versions atteinte.'; end if;
  perform rex_private.check_data(doc,uid,card);
  if previous is null then
    insert into rex_private.cards (owner_id,id,current_version) values (uid,card,0);
  end if;
  insert into rex_private.versions (owner_id,card_id,version,saved_at,data)
    values (uid,card,expected+1,ts,doc);
  update rex_private.cards set current_version = expected+1 where owner_id=uid and id=card;
  return pg_catalog.jsonb_build_object('version',expected+1,'at',ts,'data',doc);
end;
$$;

create function public.rex_import(payload jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := rex_private.member();
  entry jsonb;
  row_data jsonb;
  card_id_new uuid;
  incoming integer;
  ts timestamptz;
  previous rex_private.versions%rowtype;
  imported integer := 0;
begin
  if pg_catalog.jsonb_typeof(payload) is distinct from 'array' or
     pg_catalog.jsonb_array_length(payload) > 5000 or pg_catalog.octet_length(payload::text) > 5000000 then
    raise exception 'Import invalide ou trop volumineux.';
  end if;
  if (select pg_catalog.count(distinct value->>'id') from pg_catalog.jsonb_array_elements(payload))
      <> pg_catalog.jsonb_array_length(payload) then
    raise exception 'Identifiants manquants ou en double.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,0));
  for entry in select value from pg_catalog.jsonb_array_elements(payload) loop
    if pg_catalog.jsonb_typeof(entry->'versions') is distinct from 'array' or
       pg_catalog.jsonb_array_length(entry->'versions') not between 1 and 500 then
      raise exception 'Historique incomplet ou trop volumineux.';
    end if;
    insert into rex_private.cards (owner_id,id,current_version)
      values (uid,(entry->>'id')::uuid,0) on conflict do nothing;
  end loop;
  for entry in select value from pg_catalog.jsonb_array_elements(payload) loop
    card_id_new := (entry->>'id')::uuid;
    incoming := 0;
    for row_data in select value from pg_catalog.jsonb_array_elements(entry->'versions') with ordinality as versions(value, position) order by position loop
      incoming := incoming+1;
      if (row_data->>'version')::integer is distinct from incoming or
         row_data->>'at' is null or row_data->>'at' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then
        raise exception 'Historique invalide.';
      end if;
      ts := (row_data->>'at')::timestamptz;
      perform rex_private.check_data(row_data->'data',uid,card_id_new);
      select * into previous from rex_private.versions
        where owner_id=uid and card_id=card_id_new and version=incoming;
      if found then
        if previous.saved_at is distinct from ts or previous.data is distinct from row_data->'data' then
          raise exception 'Historique divergent. Import annulé.';
        end if;
      else
        insert into rex_private.versions (owner_id,card_id,version,saved_at,data)
          values (uid,card_id_new,incoming,ts,row_data->'data');
        imported := imported+1;
      end if;
    end loop;
    update rex_private.cards set current_version = greatest(current_version,incoming)
      where owner_id=uid and id=card_id_new;
  end loop;
  return imported;
end;
$$;

revoke all on all functions in schema rex_private from public, anon, authenticated;
revoke all on function public.rex_read(), public.rex_save(uuid,integer,jsonb), public.rex_import(jsonb)
  from public, anon, authenticated;
grant execute on function public.rex_read(), public.rex_save(uuid,integer,jsonb), public.rex_import(jsonb)
  to authenticated;
commit;
