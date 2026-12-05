-- Alerte Coupure 237 : signalements des habitants.
-- À coller une seule fois dans Supabase > SQL Editor, puis « Run ».
--
-- Principe : l'application n'a aucun accès direct à la table. Elle passe par deux fonctions :
--   signaler(...)        enregistre un signalement, avec des limites anti-abus ;
--   etat_quartiers(zone) renvoie des totaux par quartier, sans aucun identifiant d'appareil.

create table if not exists public.signalements (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  zone       text not null,   -- ville ou région, ex. v:YAOUNDE
  quartier   text not null,   -- nom normalisé (sans accents ni espaces), ex. CITEVERTE
  libelle    text not null,   -- nom tel que saisi, pour l'affichage
  etat       text not null check (etat in ('coupe', 'revenu')),
  appareil   text not null    -- identifiant aléatoire créé par l'application, sans lien avec la personne
);
create index if not exists signalements_zone_date on public.signalements (zone, created_at desc);
create index if not exists signalements_appareil_date on public.signalements (appareil, created_at desc);

-- Aucun accès direct à la table depuis l'application.
alter table public.signalements enable row level security;
revoke all on public.signalements from anon, authenticated;

-- Enregistrer un signalement. Renvoie 'ok', 'deja', 'trop' ou 'invalide'.
create or replace function public.signaler(p_zone text, p_quartier text, p_libelle text, p_etat text, p_appareil text)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_etat is null or p_etat not in ('coupe', 'revenu')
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

-- Situation par quartier d'une zone : on ne retient que le dernier signalement de chaque appareil sur 4 heures.
create or replace function public.etat_quartiers(p_zone text)
returns table (quartier text, libelle text, coupes int, revenus int, depuis timestamptz, dernier timestamptz)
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
         max(d.created_at)
  from derniers d
  group by d.quartier
$$;

revoke all on function public.signaler(text, text, text, text, text) from public;
revoke all on function public.etat_quartiers(text) from public;
grant execute on function public.signaler(text, text, text, text, text) to anon;
grant execute on function public.etat_quartiers(text) to anon;

-- Ménage (facultatif, à lancer de temps en temps) : supprime les signalements de plus de 30 jours.
-- delete from public.signalements where created_at < now() - interval '30 days';
