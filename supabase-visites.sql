-- Alerte Coupure 237 : compteur anonyme des utilisateurs, visible seulement par l'administrateur.
-- À coller une seule fois dans Supabase > SQL Editor, puis « Run » (déjà appliqué le 13 déc. 2026).
--
-- L'application appelle visite_compter(...) au plus une fois par jour et par appareil, avec :
--   le numéro d'appareil tiré au hasard (le même que pour les signalements), la ville choisie,
--   la langue et le type d'ouverture (application installée ou navigateur).
-- Ni nom, ni numéro de compteur, ni numéro de téléphone, ni position.
--
-- Personne ne peut lire la table depuis l'application : la clé publique ne donne accès qu'à la fonction.
-- Pour voir les chiffres : Supabase > Table Editor > vues « stats_jours » et « stats_villes »,
-- ou SQL Editor : select * from stats_jours;

create table if not exists public.visites (
  jour       date not null,   -- jour, heure du Cameroun
  appareil   text not null,   -- identifiant aléatoire créé par l'application
  zone       text not null default '',
  langue     text not null default '',
  mode       text not null default '' check (mode in ('', 'installee', 'navigateur')),
  version    text not null default '',
  primary key (jour, appareil)
);
alter table public.visites enable row level security;
revoke all on public.visites from anon, authenticated;

create or replace function public.visite_compter(p_appareil text, p_zone text, p_langue text, p_mode text, p_version text)
returns text language plpgsql security definer set search_path = public as $$
declare j date := (now() at time zone 'Africa/Douala')::date;
begin
  if p_appareil is null or char_length(p_appareil) not between 16 and 64 then return 'invalide'; end if;
  insert into visites (jour, appareil, zone, langue, mode, version)
  values (j, p_appareil, left(coalesce(p_zone, ''), 40), left(coalesce(p_langue, ''), 5),
          case when p_mode in ('installee', 'navigateur') then p_mode else '' end, left(coalesce(p_version, ''), 10))
  on conflict (jour, appareil) do nothing;
  -- on ne garde que 13 mois
  delete from visites where jour < j - 400;
  return 'ok';
end $$;
revoke all on function public.visite_compter(text, text, text, text, text) from public;
grant execute on function public.visite_compter(text, text, text, text, text) to anon, authenticated;

-- Utilisateurs par jour : total, nouveaux (premier jour vu), application installée.
create or replace view public.stats_jours with (security_invoker = on) as
  with premier as (select appareil, min(jour) as j1 from visites group by appareil)
  select v.jour,
         count(*)::int                                         as utilisateurs,
         count(*) filter (where p.j1 = v.jour)::int            as nouveaux,
         count(*) filter (where v.mode = 'installee')::int     as app_installee
  from visites v join premier p using (appareil)
  group by v.jour order by v.jour desc;

-- Utilisateurs par ville sur les 30 derniers jours.
create or replace view public.stats_villes with (security_invoker = on) as
  select coalesce(nullif(zone, ''), '(non choisie)') as ville, count(distinct appareil)::int as utilisateurs_30_jours
  from visites where jour > (now() at time zone 'Africa/Douala')::date - 30
  group by 1 order by 2 desc;

revoke all on public.stats_jours, public.stats_villes from anon, authenticated;

-- ===== Tableau de statistiques de l'administrateur (STATISTIQUES.html) =====
-- Seuls les comptes listés dans admins peuvent appeler stats_admin() (connexion avec e-mail et mot de passe).
create table if not exists public.admins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;
-- insert into public.admins values ('<identifiant du compte administrateur>');

create or replace function public.stats_admin() returns json
language plpgsql security definer set search_path = public as $$
declare j date := (now() at time zone 'Africa/Douala')::date;
begin
  if auth.uid() is null or not exists (select 1 from admins where user_id = auth.uid()) then
    raise exception 'reserve a l''administrateur' using errcode = '42501';
  end if;
  return json_build_object(
    'jour', j,
    'aujourdhui', (select count(*) from visites where jour = j),
    'hier', (select count(*) from visites where jour = j - 1),
    'sept_jours', (select count(distinct appareil) from visites where jour > j - 7),
    'trente_jours', (select count(distinct appareil) from visites where jour > j - 30),
    'depuis_debut', (select count(distinct appareil) from visites),
    'installee_30j', (select count(distinct appareil) from visites where jour > j - 30 and mode = 'installee'),
    'par_jour', (select coalesce(json_agg(s order by s.jour desc), '[]') from (select * from stats_jours where jour > j - 30) s),
    'par_ville', (select coalesce(json_agg(v), '[]') from stats_villes v),
    'par_langue', (select coalesce(json_agg(x), '[]') from (select langue, count(distinct appareil) n from visites where jour > j - 30 group by 1 order by 2 desc) x),
    'signalements', (select count(*) from signalements),
    'signalements_appareils', (select count(distinct appareil) from signalements),
    'ia_appareils', (select count(distinct appareil) from ia_usage),
    'comptes', (select count(*) from auth.users),
    'abonnes_email', (select count(*) from abonnes),
    'notifications', (select count(*) from push_abonnes)
  );
end $$;
revoke all on function public.stats_admin() from public, anon;
grant execute on function public.stats_admin() to authenticated;
