-- Alerte Coupure 237 : participation des habitants (sondage de la semaine et corrections avec numéro de suivi).
-- À coller une seule fois dans Supabase > SQL Editor, puis « Run ».
--
-- Comme pour les signalements, l'application n'a aucun accès direct aux tables : elle passe par des fonctions.
--   sondage_voter(...)      une réponse par appareil et par semaine (la dernière remplace la précédente) ;
--   sondage_resultats(zone) totaux par quartier pour la semaine en cours, sans identifiant d'appareil ;
--   correction_envoyer(...) enregistre une demande de correction et renvoie son numéro de suivi (ex. AC-7F3K2Q) ;
--   correction_suivi(refs)  renvoie l'état des demandes dont on connaît le numéro.
--
-- Modération : dans Supabase > Table Editor > corrections, changez « statut »
-- (recue, en_cours, corrigee, rejetee) et écrivez la réponse dans « reponse ». L'application l'affiche au demandeur.

create table if not exists public.sondages (
  semaine    date not null,   -- lundi de la semaine, heure du Cameroun
  appareil   text not null,   -- identifiant aléatoire créé par l'application
  zone       text not null,
  quartier   text not null,   -- nom normalisé
  libelle    text not null,
  reponse    text not null check (reponse in ('oui', 'non')),
  created_at timestamptz not null default now(),
  primary key (semaine, appareil)
);
create index if not exists sondages_zone on public.sondages (semaine, zone);
alter table public.sondages enable row level security;
revoke all on public.sondages from anon, authenticated;

create or replace function public.sondage_voter(p_zone text, p_quartier text, p_libelle text, p_reponse text, p_appareil text)
returns text language plpgsql security definer set search_path = public as $$
declare s date := date_trunc('week', now() at time zone 'Africa/Douala')::date;
begin
  if p_reponse is null or p_reponse not in ('oui', 'non')
     or p_zone is null or char_length(p_zone) not between 1 and 40
     or p_quartier is null or char_length(p_quartier) not between 2 and 60
     or p_libelle is null or char_length(p_libelle) not between 2 and 60
     or p_appareil is null or char_length(p_appareil) not between 16 and 64 then
    return 'invalide';
  end if;
  insert into sondages (semaine, appareil, zone, quartier, libelle, reponse)
  values (s, p_appareil, p_zone, p_quartier, p_libelle, p_reponse)
  on conflict (semaine, appareil) do update
    set zone = excluded.zone, quartier = excluded.quartier, libelle = excluded.libelle, reponse = excluded.reponse, created_at = now();
  return 'ok';
end $$;

create or replace function public.sondage_resultats(p_zone text)
returns table (quartier text, libelle text, oui int, non int)
language sql stable security definer set search_path = public as $$
  select s.quartier, min(s.libelle), (count(*) filter (where s.reponse = 'oui'))::int, (count(*) filter (where s.reponse = 'non'))::int
  from sondages s
  where s.zone = p_zone and s.semaine = date_trunc('week', now() at time zone 'Africa/Douala')::date
  group by s.quartier
$$;

create table if not exists public.corrections (
  id         bigint generated always as identity primary key,
  ref        text not null unique,
  created_at timestamptz not null default now(),
  type       text not null check (type in ('quartier', 'programme', 'carte', 'autre')),
  zone       text not null,
  quartier   text not null,
  texte      text not null,
  appareil   text not null,
  statut     text not null default 'recue' check (statut in ('recue', 'en_cours', 'corrigee', 'rejetee')),
  reponse    text,
  maj        timestamptz not null default now()
);
create index if not exists corrections_appareil on public.corrections (appareil, created_at desc);
alter table public.corrections enable row level security;
revoke all on public.corrections from anon, authenticated;

-- Renvoie le numéro de suivi, ou 'invalide' / 'trop' (5 demandes par appareil et par jour au plus).
create or replace function public.correction_envoyer(p_type text, p_zone text, p_quartier text, p_texte text, p_appareil text)
returns text language plpgsql security definer set search_path = public as $$
declare r text;
begin
  if p_type is null or p_type not in ('quartier', 'programme', 'carte', 'autre')
     or p_zone is null or char_length(p_zone) > 40
     or p_quartier is null or char_length(p_quartier) not between 2 and 60
     or p_texte is null or char_length(trim(p_texte)) not between 10 and 600
     or p_appareil is null or char_length(p_appareil) not between 16 and 64 then
    return 'invalide';
  end if;
  if (select count(*) from corrections where appareil = p_appareil and created_at > now() - interval '1 day') >= 5 then
    return 'trop';
  end if;
  loop
    r := 'AC-' || upper(substr(translate(md5(random()::text || clock_timestamp()::text), '01', ''), 1, 6));
    exit when char_length(r) = 9 and not exists (select 1 from corrections where ref = r);
  end loop;
  insert into corrections (ref, type, zone, quartier, texte, appareil) values (r, p_type, p_zone, p_quartier, trim(p_texte), p_appareil);
  return r;
end $$;

create or replace function public.correction_suivi(p_refs text[])
returns table (ref text, statut text, reponse text, maj timestamptz)
language sql stable security definer set search_path = public as $$
  select c.ref, c.statut, c.reponse, c.maj from corrections c where c.ref = any (p_refs[1:20])
$$;

-- La date « maj » suit chaque changement fait par le modérateur.
create or replace function public.corrections_maj() returns trigger language plpgsql set search_path = public as $$
begin new.maj := now(); return new; end $$;
drop trigger if exists corrections_maj on public.corrections;
create trigger corrections_maj before update on public.corrections for each row execute function public.corrections_maj();

revoke all on function public.sondage_voter(text, text, text, text, text) from public;
revoke all on function public.sondage_resultats(text) from public;
revoke all on function public.correction_envoyer(text, text, text, text, text) from public;
revoke all on function public.correction_suivi(text[]) from public;
grant execute on function public.sondage_voter(text, text, text, text, text) to anon, authenticated;
grant execute on function public.sondage_resultats(text) to anon, authenticated;
grant execute on function public.correction_envoyer(text, text, text, text, text) to anon, authenticated;
grant execute on function public.correction_suivi(text[]) to anon, authenticated;
