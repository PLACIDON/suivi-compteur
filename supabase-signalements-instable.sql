-- Alerte Coupure 237 : « Courant instable » et derniers signalements (déjà appliqué : migration signalements_instable).
-- Complète supabase.sql :
--   * un troisième état de signalement, 'instable' (courant qui va et vient, baisse de tension) ;
--   * etat_quartiers renvoie aussi le nombre d'« instable » et l'heure du dernier signalement de coupure,
--     pour que l'application calcule la fiabilité d'une coupure signalée ;
--   * derniers_signalements(zone) : les derniers signalements (quartier, état, heure), sans aucun identifiant d'appareil.

alter table public.signalements drop constraint if exists signalements_etat_check;
alter table public.signalements add constraint signalements_etat_check check (etat in ('coupe', 'revenu', 'instable'));

create or replace function public.signaler(p_zone text, p_quartier text, p_libelle text, p_etat text, p_appareil text)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_etat is null or p_etat not in ('coupe', 'revenu', 'instable')
     or p_zone is null or char_length(p_zone) not between 1 and 40
     or p_quartier is null or char_length(p_quartier) not between 2 and 60
     or p_libelle is null or char_length(p_libelle) not between 2 and 60
     or p_appareil is null or char_length(p_appareil) not between 16 and 64 then
    return 'invalide';
  end if;
  -- Un même appareil ne répète pas le même signalement avant 30 minutes.
  if exists (select 1 from signalements
             where appareil = p_appareil and zone = p_zone and quartier = p_quartier and etat = p_etat
               and created_at > now() - interval '30 minutes') then
    return 'deja';
  end if;
  -- Pas plus de 10 signalements par appareil et par heure, tous quartiers confondus.
  if (select count(*) from signalements
      where appareil = p_appareil and created_at > now() - interval '1 hour') >= 10 then
    return 'trop';
  end if;
  insert into signalements (zone, quartier, libelle, etat, appareil)
  values (p_zone, p_quartier, p_libelle, p_etat, p_appareil);
  return 'ok';
end
$$;

-- Les colonnes changent : il faut supprimer puis recréer la fonction (les anciennes versions de l'application
-- lisent les mêmes colonnes qu'avant et ignorent les nouvelles).
drop function if exists public.etat_quartiers(text);
create function public.etat_quartiers(p_zone text)
returns table (quartier text, libelle text, coupes int, revenus int, depuis timestamptz, dernier timestamptz, instables int, dernier_coupe timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  with derniers as (
    select distinct on (s.appareil, s.quartier) s.appareil, s.quartier, s.libelle, s.etat, s.created_at
    from signalements s
    where s.zone = p_zone and s.created_at > now() - interval '4 hours'
    order by s.appareil, s.quartier, s.created_at desc
  )
  select d.quartier,
         min(d.libelle),
         (count(*) filter (where d.etat = 'coupe'))::int,
         (count(*) filter (where d.etat = 'revenu' and d.created_at > now() - interval '2 hours'))::int,
         min(d.created_at) filter (where d.etat = 'coupe'),
         max(d.created_at),
         (count(*) filter (where d.etat = 'instable' and d.created_at > now() - interval '2 hours'))::int,
         max(d.created_at) filter (where d.etat = 'coupe')
  from derniers d
  group by d.quartier
$$;

-- Les 15 derniers signalements des 6 dernières heures, d'une zone ou de tout le pays (zone vide).
-- Ni appareil ni identifiant : seulement la zone, le nom du quartier, l'état et l'heure.
create or replace function public.derniers_signalements(p_zone text)
returns table (zone text, libelle text, etat text, quand timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select s.zone, s.libelle, s.etat, s.created_at
  from signalements s
  where s.created_at > now() - interval '6 hours'
    and (coalesce(p_zone, '') = '' or s.zone = p_zone)
  order by s.created_at desc
  limit 15
$$;

revoke all on function public.etat_quartiers(text) from public;
revoke all on function public.derniers_signalements(text) from public;
grant execute on function public.etat_quartiers(text) to anon, authenticated;
grant execute on function public.derniers_signalements(text) to anon, authenticated;
