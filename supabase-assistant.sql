-- Assistant IA : nombre de questions par téléphone et par jour (aucune question ni réponse n'est gardée).
create table if not exists public.ia_usage (
  appareil text not null,
  jour date not null,
  n int not null default 0,
  primary key (appareil, jour)
);
alter table public.ia_usage enable row level security;   -- aucune politique : illisible côté public, seule la fonction serveur y touche

-- Compte une question. Renvoie le nouveau total du téléphone, -1 si sa limite du jour est atteinte, -2 si la limite totale l'est.
create or replace function public.ia_compter(p_appareil text, p_jour date, p_max int, p_total int)
returns int language plpgsql security definer set search_path = public as $$
declare v int; t int;
begin
  select coalesce(sum(n), 0) into t from ia_usage where jour = p_jour;
  if t >= p_total then return -2; end if;
  insert into ia_usage(appareil, jour, n) values (p_appareil, p_jour, 1)
    on conflict (appareil, jour) do update set n = ia_usage.n + 1 where ia_usage.n < p_max
    returning n into v;
  if v is null then return -1; end if;
  delete from ia_usage where jour < p_jour - 7;
  return v;
end $$;
revoke all on function public.ia_compter(text, date, int, int) from public, anon, authenticated;
grant execute on function public.ia_compter(text, date, int, int) to service_role;
