-- Alerte Coupure 237 : droits des tâches serveur (déjà appliqué le 13 déc. 2026 : migration droits_service_role_taches_serveur).
-- Constat du 13 déc. 2026 dans les journaux Supabase : refus 403 chaque heure pour la fonction rapport-auto
-- (lecture de sauvegardes) et pour la tâche GitHub des alertes (registre alertes_envois).
-- Cause : le rôle service_role, utilisé seulement côté serveur avec la clé secrète, n'a plus de droit de lecture
-- ni d'écriture sur ces tables. On lui rend uniquement ce dont ces tâches ont besoin ; rien ne change pour
-- l'application ni pour les visiteurs (anon et authenticated restent comme avant).
grant select on public.sauvegardes to service_role;
grant select, insert, update, delete on public.rapports_auto to service_role;
grant select, insert, update, delete on public.rapports_envois to service_role;
grant select, insert, delete on public.alertes_envois to service_role;
