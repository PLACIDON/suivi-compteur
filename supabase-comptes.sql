-- Alerte Coupure 237 : comptes utilisateurs et sauvegarde des données dans le cloud.
-- Déjà appliqué sur le projet Supabase (migration comptes_sauvegardes).
--
-- Principe : une seule ligne par compte, qui contient la copie de l'objet DB de l'application
-- (compteurs, recharges, relevés, etc.). Seul le propriétaire, connecté, peut la lire ou la modifier :
-- la règle RLS impose auth.uid() = user_id. Les visiteurs non connectés (rôle anon) n'y ont aucun accès.
-- La colonne version sert à détecter qu'un autre appareil a écrit entre-temps : l'application relit,
-- fusionne et réessaie, sans jamais perdre ce qui est dans le téléphone.

create table if not exists public.sauvegardes (
  user_id  uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  donnees  jsonb not null,
  version  bigint not null default 1,
  appareil text,                                   -- identifiant aléatoire du dernier appareil qui a écrit
  maj      timestamptz not null default now(),
  constraint sauvegardes_taille check (pg_column_size(donnees) < 4000000),
  constraint sauvegardes_objet check (jsonb_typeof(donnees) = 'object'),
  constraint sauvegardes_appareil check (appareil is null or char_length(appareil) <= 64)
);

alter table public.sauvegardes enable row level security;

revoke all on public.sauvegardes from anon, authenticated;
grant select, insert, update, delete on public.sauvegardes to authenticated;

drop policy if exists "lecture de sa sauvegarde" on public.sauvegardes;
drop policy if exists "creation de sa sauvegarde" on public.sauvegardes;
drop policy if exists "modification de sa sauvegarde" on public.sauvegardes;
drop policy if exists "suppression de sa sauvegarde" on public.sauvegardes;

create policy "lecture de sa sauvegarde" on public.sauvegardes
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "creation de sa sauvegarde" on public.sauvegardes
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "modification de sa sauvegarde" on public.sauvegardes
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "suppression de sa sauvegarde" on public.sauvegardes
  for delete to authenticated using ((select auth.uid()) = user_id);

-- La date de mise à jour est posée par la base, pas par le téléphone.
create or replace function public.sauvegardes_maj() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.maj := now();
  return new;
end
$$;
revoke all on function public.sauvegardes_maj() from public, anon, authenticated;

drop trigger if exists sauvegardes_maj on public.sauvegardes;
create trigger sauvegardes_maj before insert or update on public.sauvegardes
  for each row execute function public.sauvegardes_maj();

-- Rapports envoyés par e-mail (fonction rapport-mail) : sert seulement à limiter à 10 envois par compte et par 24 h.
create table if not exists public.rapports_envois (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  quand timestamptz not null default now()
);
create index if not exists rapports_envois_user_quand on public.rapports_envois(user_id, quand);
alter table public.rapports_envois enable row level security;
revoke all on public.rapports_envois from anon, authenticated;

-- Bilans automatiques déjà envoyés (fonction rapport-auto) : un seul envoi par compte et par période.
create table if not exists public.rapports_auto (
  user_id uuid not null references auth.users(id) on delete cascade,
  cle text not null,
  quand timestamptz not null default now(),
  primary key (user_id, cle)
);
alter table public.rapports_auto enable row level security;
revoke all on public.rapports_auto from anon, authenticated;
-- appel chaque heure (7 min après l'heure) :
-- select cron.schedule('rapport-auto', '7 * * * *', $$ select net.http_post(url := 'https://byezbuxezwhfjyomnial.supabase.co/functions/v1/rapport-auto',
--   headers := '{"Content-Type":"application/json"}'::jsonb, body := '{}'::jsonb, timeout_milliseconds := 60000) $$);

-- Suppression complète du compte par son propriétaire connecté (Compte → « Supprimer mon compte »).
-- Les tables ci-dessus sont effacées par « on delete cascade ». Déjà appliqué (migration supprimer_mon_compte).
create or replace function public.supprimer_mon_compte() returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'non connecté' using errcode = '28000'; end if;
  delete from auth.users where id = u;
end
$$;
revoke all on function public.supprimer_mon_compte() from public, anon;
grant execute on function public.supprimer_mon_compte() to authenticated;

-- Durcissement (version 53) : chemin de recherche figé pour duree_route, et la fonction d'événement rls_auto_enable n'est plus appelable par l'API.
alter function public.duree_route(text) set search_path = public;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
