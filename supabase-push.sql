-- Notifications push d'Alerte Coupure 237 : rappel de relevé et alerte « crédit bientôt épuisé ».
-- Déjà appliqué sur le projet Supabase (migrations notifications_push, notifications_push_droits_service, notifications_push_planification).
-- Les tables ne sont lisibles par personne côté public (RLS sans règle) ; l'application passe par les fonctions ci-dessous.
-- La clé privée VAPID est créée par la fonction push-envoi au premier appel et ne quitte jamais la base.

create table if not exists public.push_cles (
  id int primary key default 1 check (id = 1),
  publique text not null,
  privee text not null,
  cree timestamptz not null default now()
);
alter table public.push_cles enable row level security;

create table if not exists public.push_abonnes (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  langue text not null default 'fr',
  tz int not null default 60,                 -- décalage horaire en minutes (Cameroun : +60)
  rappel_heure time,                          -- null : pas de rappel
  rappel_jours int[] not null default '{1,2,3,4,5,6,7}',  -- 1 = lundi … 7 = dimanche
  dernier_rappel date,
  alerte_quand timestamptz,                   -- null : pas d'alerte prévue
  alerte_titre text,
  alerte_corps text,
  alerte_envoyee boolean not null default false,
  essai_demande timestamptz,
  maj timestamptz not null default now(),
  cree timestamptz not null default now()
);
alter table public.push_abonnes enable row level security;
create index if not exists push_abonnes_alerte on public.push_abonnes (alerte_quand) where not alerte_envoyee;

grant select, insert, update, delete on public.push_cles, public.push_abonnes to service_role;
revoke all on public.push_cles, public.push_abonnes from anon, authenticated;

-- Seuls les services de notification des navigateurs sont acceptés comme adresse d'envoi.
create or replace function public.push_endpoint_ok(e text) returns boolean language sql immutable as $$
  select length(e) < 1000 and e ~ '^https://(fcm\.googleapis\.com|[a-z0-9.-]*\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]*\.push\.services\.mozilla\.com|[a-z0-9.-]*\.notify\.windows\.com)/'
$$;

create or replace function public.push_cle() returns text
language sql stable security definer set search_path = public as $$
  select publique from push_cles where id = 1
$$;

create or replace function public.push_enregistrer(
  p_endpoint text, p_p256dh text, p_auth text, p_langue text, p_tz int,
  p_rappel_heure text, p_rappel_jours int[],
  p_alerte_quand timestamptz, p_alerte_titre text, p_alerte_corps text
) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not push_endpoint_ok(p_endpoint) then raise exception 'adresse refusée'; end if;
  if length(p_p256dh) > 200 or length(p_auth) > 100 then raise exception 'clés invalides'; end if;
  if p_rappel_jours is not null and (cardinality(p_rappel_jours) > 7 or exists (select 1 from unnest(p_rappel_jours) j where j < 1 or j > 7)) then raise exception 'jours invalides'; end if;
  if (select count(*) from push_abonnes) > 20000 and not exists (select 1 from push_abonnes where endpoint = p_endpoint) then raise exception 'complet'; end if;
  insert into push_abonnes as a (endpoint, p256dh, auth, langue, tz, rappel_heure, rappel_jours, alerte_quand, alerte_titre, alerte_corps, alerte_envoyee, maj)
  values (p_endpoint, p_p256dh, p_auth, case when p_langue = 'en' then 'en' else 'fr' end, greatest(-720, least(840, coalesce(p_tz, 60))),
          nullif(p_rappel_heure, '')::time, coalesce(p_rappel_jours, '{1,2,3,4,5,6,7}'),
          p_alerte_quand, left(p_alerte_titre, 120), left(p_alerte_corps, 300), false, now())
  on conflict (endpoint) do update set
    p256dh = excluded.p256dh, auth = excluded.auth, langue = excluded.langue, tz = excluded.tz,
    rappel_heure = excluded.rappel_heure, rappel_jours = excluded.rappel_jours,
    alerte_envoyee = case when a.alerte_quand is not distinct from excluded.alerte_quand then a.alerte_envoyee else false end,
    alerte_quand = excluded.alerte_quand, alerte_titre = excluded.alerte_titre, alerte_corps = excluded.alerte_corps,
    maj = now();
  return true;
end $$;

create or replace function public.push_supprimer(p_endpoint text) returns boolean
language sql security definer set search_path = public as $$
  delete from push_abonnes where endpoint = p_endpoint returning true
$$;

-- Notification d'essai : envoyée par push-envoi (au plus une par minute).
create or replace function public.push_essai(p_endpoint text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update push_abonnes set essai_demande = now()
   where endpoint = p_endpoint and (essai_demande is null or essai_demande < now() - interval '1 minute');
  return found;
end $$;

revoke all on function public.push_cle(), public.push_enregistrer(text,text,text,text,int,text,int[],timestamptz,text,text), public.push_supprimer(text), public.push_essai(text) from public;
grant execute on function public.push_cle(), public.push_enregistrer(text,text,text,text,int,text,int[],timestamptz,text,text), public.push_supprimer(text), public.push_essai(text) to anon, authenticated;

-- Envoi toutes les 5 minutes.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('push-envoi', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://byezbuxezwhfjyomnial.supabase.co/functions/v1/push-envoi',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 20000)
$$);

-- Journal des 30 derniers envois (affiché dans l'application : Relevés > Notifications > Journal).
alter table public.push_abonnes add column if not exists journal jsonb not null default '[]'::jsonb;
create or replace function public.push_journal(p_endpoint text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select journal from push_abonnes where endpoint = p_endpoint), '[]'::jsonb)
$$;
revoke all on function public.push_journal(text) from public;
grant execute on function public.push_journal(text) to anon, authenticated;

-- Essai immédiat ou différé (p_delai en secondes, 10 min au plus), effacement du journal, envoi chaque minute
-- (migration notifications_push_essai_differe ; remplace push_essai(text) et la planification toutes les 5 minutes ci-dessus).
drop function if exists public.push_essai(text);
create or replace function public.push_essai(p_endpoint text, p_delai int default 0) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update push_abonnes set essai_demande = now() + make_interval(secs => greatest(0, least(600, coalesce(p_delai, 0))))
   where endpoint = p_endpoint and (essai_demande is null or essai_demande < now() - interval '30 seconds' or essai_demande > now());
  return found;
end $$;
create or replace function public.push_journal_effacer(p_endpoint text) returns boolean
language sql security definer set search_path = public as $$
  update push_abonnes set journal = '[]'::jsonb where endpoint = p_endpoint returning true
$$;
revoke all on function public.push_essai(text, int), public.push_journal_effacer(text) from public;
grant execute on function public.push_essai(text, int), public.push_journal_effacer(text) to anon, authenticated;
select cron.alter_job((select jobid from cron.job where jobname = 'push-envoi'), schedule := '* * * * *');

-- Rappel réarmé quand l'heure ou les jours changent (migration notifications_push_rappel_rearme).
-- push_enregistrer remet dernier_rappel à null et note rappel_maj ; push-envoi n'envoie pas un rappel
-- dont l'heure était déjà passée au moment du réglage.
alter table public.push_abonnes add column if not exists rappel_maj timestamptz not null default now();
-- (corps complet de push_enregistrer : voir la migration ; seules les lignes dernier_rappel / rappel_maj du « on conflict » changent)

-- Rappel avec la tension (migration notifications_push_rappel_tension) : colonne rappel_tension,
-- et push_enregistrer reçoit un 11e paramètre p_rappel_tension boolean default false
-- (l'ancienne version à 10 paramètres est supprimée ; les anciennes applications restent compatibles grâce à la valeur par défaut).
alter table public.push_abonnes add column if not exists rappel_tension boolean not null default false;

-- Pré-alerte avant les coupures programmées (migration notifications_push_prealerte_coupures, décembre 2026) :
-- l'application envoie la liste des coupures à venir de ses quartiers (au plus 30) avec l'heure de la pré-alerte ;
-- push-envoi envoie chacune une seule fois (coupures_envoyees), et jamais après le début de la coupure.
alter table public.push_abonnes add column if not exists coupures jsonb not null default '[]'::jsonb;
alter table public.push_abonnes add column if not exists coupures_envoyees text[] not null default '{}';
create or replace function public.push_coupures(p_endpoint text, p_liste jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare L jsonb;
begin
  if p_liste is null or jsonb_typeof(p_liste) <> 'array' or jsonb_array_length(p_liste) > 30 or length(p_liste::text) > 20000 then raise exception 'liste invalide'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('k', left(x->>'k', 80), 'quand', (x->>'quand')::timestamptz, 'debut', (x->>'debut')::timestamptz,
                                               'titre', left(x->>'titre', 120), 'corps', left(x->>'corps', 300))), '[]'::jsonb)
    into L from jsonb_array_elements(p_liste) x where coalesce(x->>'k', '') <> '';
  update push_abonnes a set coupures = L,
         coupures_envoyees = array(select e from unnest(a.coupures_envoyees) e where e in (select y->>'k' from jsonb_array_elements(L) y))
   where endpoint = p_endpoint;
  return found;
end $$;
revoke all on function public.push_coupures(text, jsonb) from public;
grant execute on function public.push_coupures(text, jsonb) to anon, authenticated;
