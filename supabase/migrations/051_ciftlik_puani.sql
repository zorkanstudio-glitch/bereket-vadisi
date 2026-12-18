-- 051: Yıldız puanı artık çiftlik başına. Ziyaretçi gezdiği çiftliğe 1-5 yıldız verir (kendi çiftliğine veremez).
-- Eski oyun geneli puan tablosu (ratings) yönetim paneli için yerinde kalır.
create table public.farm_ratings (
  farm uuid not null references auth.users on delete cascade,
  voter uuid not null references auth.users on delete cascade,
  s smallint not null check (s between 1 and 5),
  t timestamptz not null default now(),
  primary key (farm, voter),
  check (farm <> voter)
);
alter table public.farm_ratings enable row level security;

create or replace function public.farm_rating(f uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('n', count(*), 'avg', coalesce(round(avg(s), 2), 0),
    'mine', coalesce((select s from public.farm_ratings where farm = f and voter = auth.uid()), 0))
  from public.farm_ratings where farm = f $$;

create or replace function public.farm_rate(f uuid, v int) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'oturum'; end if;
  if public.bv_banned(me) then raise exception 'yasakli'; end if;
  if f = me then raise exception 'kendi_ciftligin'; end if;
  if v not between 1 and 5 then raise exception 'gecersiz'; end if;
  if not exists(select 1 from public.farms where id = f) then raise exception 'gecersiz'; end if;
  insert into public.farm_ratings(farm, voter, s) values (f, me, v)
    on conflict (farm, voter) do update set s = excluded.s, t = now();
  return public.farm_rating(f);
end $$;

revoke all on function public.farm_rating(uuid), public.farm_rate(uuid, int) from public, anon;
grant execute on function public.farm_rating(uuid), public.farm_rate(uuid, int) to authenticated;
