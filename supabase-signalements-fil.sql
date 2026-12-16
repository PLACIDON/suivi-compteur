-- Liste « Derniers signalements », version 2 (17 déc. 2026).
-- Problème : l'ancienne liste montrait chaque bouton touché, un par un. Un seul « Coupé chez moi »
-- (même annulé 8 secondes plus tard par le même téléphone) s'affichait avec une pastille rouge,
-- comme une coupure confirmée.
-- Nouvelle fonction (l'ancienne derniers_signalements reste pour les anciennes versions de l'appli) :
--   * les essais sont ignorés : « coupé » puis « revenu » (ou l'inverse) du même téléphone, dans le
--     même quartier, à moins de 2 minutes d'écart ;
--   * une ligne par quartier, avec le dernier état de chaque téléphone (comme etat_quartiers) ;
--   * seulement des NOMBRES de téléphones, jamais d'identifiant d'appareil.

create or replace function public.derniers_signalements_v2(p_zone text)
returns table(zone text, quartier text, libelle text, coupes integer, revenus integer, instables integer, quand timestamptz)
language sql
stable
security definer
set search_path to 'public'
as $$
  with recents as (
    select s.id, s.appareil, s.zone, s.quartier, s.libelle, s.etat, s.created_at
    from signalements s
    where s.created_at > now() - interval '6 hours'
      and (coalesce(p_zone, '') = '' or s.zone = p_zone)
  ),
  essais as (
    -- paires coupé ↔ revenu du même téléphone, même quartier, à moins de 2 minutes
    select a.id from recents a
    where exists (
      select 1 from recents b
      where b.appareil = a.appareil and b.zone = a.zone and b.quartier = a.quartier and b.id <> a.id
        and ((a.etat = 'coupe' and b.etat = 'revenu') or (a.etat = 'revenu' and b.etat = 'coupe'))
        and abs(extract(epoch from (b.created_at - a.created_at))) <= 120
    )
  ),
  derniers as (
    select distinct on (r.appareil, r.zone, r.quartier) r.zone, r.quartier, r.libelle, r.etat, r.created_at
    from recents r
    where r.id not in (select id from essais)
    order by r.appareil, r.zone, r.quartier, r.created_at desc
  )
  select d.zone, d.quartier, min(d.libelle),
         (count(*) filter (where d.etat = 'coupe'))::int,
         (count(*) filter (where d.etat = 'revenu'))::int,
         (count(*) filter (where d.etat = 'instable'))::int,
         max(d.created_at)
  from derniers d
  group by d.zone, d.quartier
  order by max(d.created_at) desc
  limit 15
$$;

grant execute on function public.derniers_signalements_v2(text) to anon, authenticated;
