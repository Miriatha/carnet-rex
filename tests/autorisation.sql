-- À exécuter dans le SQL Editor du projet dédié après la migration.
-- Les trois identités et leurs fiches fictives sont annulées en fin de transaction.
begin;

insert into auth.users (id) values
  ('00000000-0000-4000-8000-000000000101'),
  ('00000000-0000-4000-8000-000000000102'),
  ('00000000-0000-4000-8000-000000000103');
insert into rex_private.members values
  ('00000000-0000-4000-8000-000000000101'),
  ('00000000-0000-4000-8000-000000000102');

set local role anon;
do $$
begin
  if has_function_privilege(current_user,'public.rex_read()','execute') then
    raise exception 'Le rôle anonyme peut appeler rex_read.';
  end if;
  if has_function_privilege(current_user,'public.rex_save(uuid,integer,jsonb)','execute')
     or has_function_privilege(current_user,'public.rex_import(jsonb)','execute') then
    raise exception 'Le rôle anonyme possède une autorisation d’écriture.';
  end if;
end;
$$;
reset role;

set local role authenticated;
do $$
declare
  card uuid := '00000000-0000-4000-8000-000000000201';
  doc jsonb := '{
    "title":"Test","project":"Essai privé","date":"2026-12-04","type":"decision",
    "nature":"validation","status":"actif","proof":"aucune","confidence":"moyenne",
    "domain":"","task":"","skill":"","context":"","problem":"","solution":"Vérifier.",
    "alternatives":"","sources":"","limits":"","consequences":"","examples":"",
    "tags":[],"links":[],"review":"","action":"","actionDate":"","change":""
  }'::jsonb;
  saved jsonb;
  export jsonb;
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
  if has_schema_privilege(current_user,'rex_private','usage') then
    raise exception 'Les tables internes ne doivent pas être accessibles directement.';
  end if;
  saved := public.rex_save(card,0,doc);
  if saved->>'version' <> '1' then raise exception 'Création incorrecte.'; end if;
  saved := public.rex_save(card,1,doc || '{"title":"Version suivante"}');
  if saved->>'version' <> '2' then raise exception 'Nouvelle version incorrecte.'; end if;
  begin
    perform public.rex_save(card,1,doc);
    raise exception 'Une écriture concurrente a écrasé la version courante.';
  exception when serialization_failure then null;
  end;
  export := public.rex_read();
  if export #>> '{0,versions,0,data,title}' is distinct from 'Test'
     or export #>> '{0,versions,1,data,title}' is distinct from 'Version suivante' then
    raise exception 'Les anciennes versions ont changé.';
  end if;
  if public.rex_import(export) <> 0 then raise exception 'L’import identique a ajouté des versions.'; end if;

  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000102',true);
  if public.rex_read() <> '[]' then raise exception 'Une fiche est visible depuis un autre compte.'; end if;
  if public.rex_import(export) <> 2 then raise exception 'La restauration a perdu des versions.'; end if;
  if public.rex_read() <> export then raise exception 'La sauvegarde restaurée diffère de l’original.'; end if;
  begin
    perform public.rex_import(jsonb_set(export,'{0,versions,0,data,title}','"Version altérée"'));
    raise exception 'L’import divergent a été accepté.' using errcode = 'XX000';
  exception when raise_exception then null;
  end;
  if public.rex_read() <> export then raise exception 'L’import divergent a modifié les données.'; end if;

  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000103',true);
  begin
    perform public.rex_read();
    raise exception 'Un compte sans autorisation a pu lire le carnet.';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

select 'Création, historique, concurrence, import et séparation des utilisateurs vérifiés.' as resultat;
rollback;
