-- Alerte Coupure 237, v60. À appliquer une fois, après supabase-visites.sql.
-- L'ancienne version reste compatible. Les agrégats de rétention utilisent les jours complets à Douala.
begin;
alter table public.visites add column if not exists resultat boolean;
alter table public.visites add column if not exists quartier_enregistre boolean;
alter table public.visites add column if not exists alertes_configurees boolean;
alter table public.visites add column if not exists accord_installation boolean;
alter table public.visites add column if not exists installation_confirmee boolean;
alter table public.visites add column if not exists parcours_v60 boolean;

create or replace function public.visite_compter(p_appareil text, p_zone text, p_langue text, p_mode text, p_version text)
returns text language plpgsql security definer set search_path = '' as $$
declare j date := (now() at time zone 'Africa/Douala')::date;
begin
  if p_appareil is null or char_length(p_appareil) not between 16 and 64 then return 'invalide'; end if;
  insert into public.visites as v (jour, appareil, zone, langue, mode, version, parcours_v60)
  values (j, p_appareil, left(coalesce(p_zone, ''), 40), left(coalesce(p_langue, ''), 5),
          case when p_mode in ('installee','navigateur') then p_mode else '' end,
          left(coalesce(p_version,''),10), coalesce(split_part(p_version,'.',1) ~ '^(6[0-9]|[7-9][0-9]|[1-9][0-9]{2,})$', false))
  on conflict (jour, appareil) do update set
    mode = case when v.mode = 'installee' or excluded.mode = 'installee' then 'installee'
                else coalesce(nullif(excluded.mode,''),v.mode) end,
    zone = coalesce(nullif(excluded.zone,''), v.zone),
    parcours_v60 = coalesce(v.parcours_v60,false) or excluded.parcours_v60;
  delete from public.visites where jour < j - 400;
  return 'ok60';
end $$;
revoke all on function public.visite_compter(text,text,text,text,text) from public;
grant execute on function public.visite_compter(text,text,text,text,text) to anon, authenticated;

-- Aucun paramètre de lieu précis ni de texte libre dans les étapes.
create or replace function public.visite_etapes(p_appareil text, p_etapes text[])
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_appareil is null or length(p_appareil) not between 16 and 64 or p_etapes is null
     or cardinality(p_etapes) not between 1 and 5
     or not (p_etapes <@ array['resultat','quartier','alertes','accord','installation']) then return false; end if;
  update public.visites set
    resultat = coalesce(resultat,false) or 'resultat' = any(p_etapes),
    quartier_enregistre = coalesce(quartier_enregistre,false) or 'quartier' = any(p_etapes),
    alertes_configurees = coalesce(alertes_configurees,false) or 'alertes' = any(p_etapes),
    accord_installation = coalesce(accord_installation,false) or 'accord' = any(p_etapes),
    installation_confirmee = coalesce(installation_confirmee,false) or 'installation' = any(p_etapes)
  where appareil = p_appareil and jour = (now() at time zone 'Africa/Douala')::date and parcours_v60;
  return true;
end $$;
revoke all on function public.visite_etapes(text,text[]) from public;
grant execute on function public.visite_etapes(text,text[]) to anon, authenticated;

create or replace function public.stats_parcours()
returns json language plpgsql security definer set search_path = '' as $$
declare j date := (now() at time zone 'Africa/Douala')::date;
begin
  if auth.uid() is null or not exists(select 1 from public.admins where user_id = auth.uid()) then
    raise exception 'reserve a l''administrateur' using errcode='42501';
  end if;
  return (
    with premier as (
      select appareil, min(jour) as debut, min(jour) filter(where mode = 'installee') as icone
      from public.visites group by appareil
    ), jours as (
      select v.jour, count(*) filter(where v.parcours_v60) as suivis,
        count(*) filter(where v.resultat) as resultats,
        count(*) filter(where v.quartier_enregistre) as quartiers,
        count(*) filter(where v.alertes_configurees) as alertes,
        count(*) filter(where v.accord_installation) as accords,
        count(*) filter(where v.installation_confirmee) as confirmations,
        count(*) filter(where p.icone = v.jour) as premieres_icones,
        count(*) filter(where p.debut = v.jour) as nouveaux,
        case when v.jour + 1 < j then count(*) filter(where p.debut = v.jour and d1.appareil is not null) end as j1,
        case when v.jour + 7 < j then count(*) filter(where p.debut = v.jour and d7.appareil is not null) end as j7
      from public.visites v join premier p using(appareil)
      left join public.visites d1 on d1.appareil = v.appareil and d1.jour = v.jour+1
      left join public.visites d7 on d7.appareil = v.appareil and d7.jour = v.jour+7
      where v.jour between j-29 and j group by v.jour
    )
    select coalesce(json_agg(jours order by jour desc),'[]'::json) from jours
  );
end $$;
revoke all on function public.stats_parcours() from public, anon;
grant execute on function public.stats_parcours() to authenticated;
commit;
