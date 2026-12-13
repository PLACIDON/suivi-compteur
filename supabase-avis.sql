-- Avis des utilisateurs (« Donner mon avis », décembre 2026) — migration avis_utilisateurs.
-- L'application envoie : le type (idee, probleme, merci, autre), le message (10 à 1000 caractères), une note de 1 à 5 (facultative),
-- un moyen de recontacter (facultatif, 120 caractères), la version, la langue et l'identifiant aléatoire de l'appareil (pour limiter les envois).
-- Personne ne peut lire la table depuis l'application : seul un compte administrateur connecté lit les avis (avis_admin).
create table if not exists public.avis (
  id bigint generated always as identity primary key,
  cree timestamptz not null default now(),
  appareil text not null,
  type text not null check (type in ('idee', 'probleme', 'merci', 'autre')),
  message text not null check (length(message) between 10 and 1000),
  note smallint check (note between 1 and 5),
  contact text check (length(contact) <= 120),
  version text, langue text,
  lu boolean not null default false
);
alter table public.avis enable row level security;
revoke all on table public.avis from anon, authenticated;
create index if not exists avis_appareil_cree on public.avis (appareil, cree);

-- Envoi : au plus 5 avis par appareil et par 24 h, 300 en tout par 24 h.
create or replace function public.avis_envoyer(p_appareil text, p_type text, p_message text, p_note int, p_contact text, p_version text, p_langue text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if coalesce(length(p_appareil), 0) not between 8 and 64 then raise exception 'appareil invalide'; end if;
  if p_type not in ('idee', 'probleme', 'merci', 'autre') then raise exception 'type invalide'; end if;
  if coalesce(length(btrim(p_message)), 0) not between 10 and 1000 then raise exception 'message invalide'; end if;
  if (select count(*) from avis where appareil = p_appareil and cree > now() - interval '24 hours') >= 5 then raise exception 'trop d''avis'; end if;
  if (select count(*) from avis where cree > now() - interval '24 hours') >= 300 then raise exception 'trop d''avis'; end if;
  insert into avis (appareil, type, message, note, contact, version, langue)
  values (p_appareil, p_type, btrim(p_message), case when p_note between 1 and 5 then p_note end,
          nullif(left(btrim(coalesce(p_contact, '')), 120), ''), left(p_version, 20), left(p_langue, 5));
  return true;
end $$;
revoke all on function public.avis_envoyer(text, text, text, int, text, text, text) from public;
grant execute on function public.avis_envoyer(text, text, text, int, text, text, text) to anon, authenticated;

-- Lecture par l'administrateur : les 200 derniers avis, et marquer un avis comme lu.
create or replace function public.avis_admin() returns json
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from admins where user_id = auth.uid()) then raise exception 'réservé à l''administrateur' using errcode = '42501'; end if;
  return coalesce((select json_agg(a order by a.cree desc) from (
    select id, cree, type, message, note, contact, version, langue, lu from avis order by cree desc limit 200) a), '[]'::json);
end $$;
create or replace function public.avis_lu(p_id bigint, p_lu boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from admins where user_id = auth.uid()) then raise exception 'réservé à l''administrateur' using errcode = '42501'; end if;
  update avis set lu = p_lu where id = p_id;
  return found;
end $$;
revoke all on function public.avis_admin() from public, anon;
revoke all on function public.avis_lu(bigint, boolean) from public, anon;
grant execute on function public.avis_admin() to authenticated;
grant execute on function public.avis_lu(bigint, boolean) to authenticated;
