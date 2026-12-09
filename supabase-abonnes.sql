-- Alerte Coupure 237 : abonnés aux alertes par e-mail.
-- À coller une seule fois dans Supabase > SQL Editor, puis « Run ». Peut être relancé sans rien dupliquer.
--
-- Principe : l'application n'a aucun accès direct à la table. Elle passe par trois fonctions :
--   abonner(...)        inscrit une adresse (non confirmée) ;
--   confirmer(jeton)    confirme l'adresse, depuis le lien reçu par e-mail ;
--   desabonner(jeton)   supprime l'inscription, depuis le lien présent dans chaque e-mail.
-- Seule la tâche d'envoi (GitHub Actions, clé secrète) peut lire la liste des adresses.

create table if not exists public.abonnes (
  id                   bigint generated always as identity primary key,
  created_at           timestamptz not null default now(),
  email                text not null unique,
  zone                 text not null default '',        -- ville ou région, ex. v:YAOUNDE ; vide = tout le pays
  quartiers            text not null,                   -- noms séparés par des virgules, tels que saisis
  langue               text not null default 'fr' check (langue in ('fr', 'en')),
  appareil             text not null,                   -- identifiant aléatoire de l'application, pour limiter les abus
  jeton                uuid not null default gen_random_uuid() unique,
  confirme             boolean not null default false,
  confirmation_envoyee timestamptz                      -- date d'envoi de l'e-mail de confirmation
);
create index if not exists abonnes_appareil_date on public.abonnes (appareil, created_at desc);

alter table public.abonnes enable row level security;
revoke all on public.abonnes from anon, authenticated;
grant select, update, delete on public.abonnes to service_role;

-- Inscrire ou modifier une adresse. Renvoie 'ok', 'trop' ou 'invalide'.
-- Une adresse déjà inscrite doit reconfirmer : ainsi personne ne peut changer les quartiers d'un autre à son insu.
create or replace function public.abonner(p_email text, p_zone text, p_quartiers text, p_langue text, p_appareil text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_quartiers text := trim(coalesce(p_quartiers, ''));
begin
  if v_email !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' or char_length(v_email) > 120
     or char_length(v_quartiers) not between 2 and 200
     or p_zone is null or char_length(p_zone) > 40
     or p_langue is null or p_langue not in ('fr', 'en')
     or p_appareil is null or char_length(p_appareil) not between 16 and 64 then
    return 'invalide';
  end if;
  -- Pas plus de 3 inscriptions par appareil et par jour, ni plus de 300 par jour au total.
  if (select count(*) from abonnes where appareil = p_appareil and created_at > now() - interval '1 day') >= 3
     or (select count(*) from abonnes where created_at > now() - interval '1 day') >= 300 then
    return 'trop';
  end if;
  insert into abonnes (email, zone, quartiers, langue, appareil)
  values (v_email, p_zone, v_quartiers, p_langue, p_appareil)
  on conflict (email) do update
    set zone = excluded.zone, quartiers = excluded.quartiers, langue = excluded.langue, appareil = excluded.appareil,
        created_at = now(), jeton = gen_random_uuid(), confirme = false, confirmation_envoyee = null;
  return 'ok';
end
$$;

-- Confirmer une adresse. Renvoie 'ok' ou 'inconnu'.
create or replace function public.confirmer(p_jeton uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  update abonnes set confirme = true where jeton = p_jeton;
  if found then return 'ok'; end if;
  return 'inconnu';
end
$$;

-- Se désabonner : l'adresse est supprimée de la base. Renvoie 'ok' ou 'inconnu'.
create or replace function public.desabonner(p_jeton uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from abonnes where jeton = p_jeton;
  if found then return 'ok'; end if;
  return 'inconnu';
end
$$;

revoke all on function public.abonner(text, text, text, text, text) from public;
revoke all on function public.confirmer(uuid) from public;
revoke all on function public.desabonner(uuid) from public;
grant execute on function public.abonner(text, text, text, text, text) to anon;
grant execute on function public.confirmer(uuid) to anon;
grant execute on function public.desabonner(uuid) to anon;

-- Ménage (facultatif) : supprime les inscriptions jamais confirmées après 7 jours.
-- delete from public.abonnes where not confirme and created_at < now() - interval '7 days';

-- Registre des envois programmés (migration alertes_envois) : un créneau n'est envoyé qu'une fois,
-- même si GitHub lance plusieurs passages (voir creneau.mjs). Seule la clé secrète y accède.
create table if not exists public.alertes_envois (
  creneau text primary key check (char_length(creneau) <= 64),
  fait timestamptz not null default now()
);
alter table public.alertes_envois enable row level security;
revoke all on public.alertes_envois from anon, authenticated;
