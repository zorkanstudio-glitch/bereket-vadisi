-- Bereket Vadisi. Kişisel veri yok: e-posta, telefon, gerçek ad, IP tutulmaz.

create table public.accounts (
  id uuid primary key references auth.users on delete cascade,
  farm text not null,
  farm_key text not null unique,
  rs text not null,              -- kurtarma kelimeleri tuzu
  rh text not null,              -- kurtarma kelimeleri PBKDF2 özeti
  fails int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
alter table public.accounts enable row level security;   -- politika yok: yalnızca sunucu fonksiyonu (service role)
revoke all on public.accounts from anon, authenticated;

create table public.saves (
  id uuid primary key default auth.uid() references auth.users on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.saves enable row level security;
create policy saves_own on public.saves for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create table public.players (
  id uuid primary key default auth.uid() references auth.users on delete cascade,
  code text not null unique,
  name text not null check (char_length(name) between 2 and 40),
  farm text not null check (char_length(farm) between 3 and 20),
  lv int not null default 1 check (lv between 1 and 999),
  t timestamptz not null default now()
);
alter table public.players enable row level security;
create policy players_read on public.players for select to authenticated using (true);
create policy players_ins on public.players for insert to authenticated with check (id = (select auth.uid()));
create policy players_upd on public.players for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create table public.farms (
  id uuid primary key default auth.uid() references auth.users on delete cascade,
  snap jsonb not null,
  t timestamptz not null default now()
);
alter table public.farms enable row level security;
create policy farms_read on public.farms for select to authenticated using (true);
create policy farms_ins on public.farms for insert to authenticated with check (id = (select auth.uid()));
create policy farms_upd on public.farms for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create table public.ratings (
  id uuid primary key default auth.uid() references auth.users on delete cascade,
  s smallint not null check (s between 1 and 5),
  t timestamptz not null default now()
);
alter table public.ratings enable row level security;
create policy ratings_own on public.ratings for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create or replace function public.rating_summary() returns table(avg numeric, n bigint)
  language sql stable security definer set search_path = '' as
  $$ select round(avg(s)::numeric, 2), count(*) from public.ratings $$;

create table public.player_days (
  id uuid not null references auth.users on delete cascade,
  day date not null,
  prod int not null default 0,
  rev int not null default 0,
  primary key (id, day)
);
alter table public.player_days enable row level security;
create policy days_read on public.player_days for select to authenticated using (id = (select auth.uid()));

create or replace function public.today_tr() returns date language sql stable set search_path = '' as
  $$ select (now() at time zone 'Europe/Istanbul')::date $$;

create or replace function public.idle_day(uid uuid, prod_min int default 5) returns int
  language plpgsql stable security definer set search_path = '' as $$
declare r record; n int := 0; tp int := 0;
begin
  select prod into tp from public.player_days where id = uid and day = public.today_tr();
  if coalesce(tp,0) >= prod_min then return 0; end if;
  for r in select day, prod, rev from public.player_days where id = uid and day < public.today_tr() order by day desc loop
    if r.prod >= prod_min then exit; end if;
    if r.rev > 0 then n := n + 1; end if;
  end loop;
  return n + 1;
end $$;

create or replace function public.report_prod(n int) returns int
  language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or n < 1 then return 0; end if;
  insert into public.player_days(id, day, prod) values (auth.uid(), public.today_tr(), least(n, 50))
    on conflict (id, day) do update set prod = least(public.player_days.prod + least(n, 50), 2000);
  return public.idle_day(auth.uid());
end $$;

create or replace function public.revive_status() returns json
  language sql stable security definer set search_path = '' as $$
  select json_build_object('day', public.idle_day(auth.uid()), 'noReward', public.idle_day(auth.uid()) >= 8, 'banned', public.idle_day(auth.uid()) >= 10)
$$;

create table public.revives (
  id bigint generated always as identity primary key,
  to_id uuid not null references auth.users on delete cascade,
  from_id uuid not null default auth.uid() references auth.users on delete cascade,
  field int not null,
  pt bigint not null,
  t timestamptz not null default now(),
  check (to_id <> from_id)
);
create index revives_to on public.revives(to_id, t desc);
alter table public.revives enable row level security;
create policy revives_read on public.revives for select to authenticated using (to_id = (select auth.uid()) or from_id = (select auth.uid()));
create policy revives_ins on public.revives for insert to authenticated with check (from_id = (select auth.uid()));

create or replace function public.revives_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if public.idle_day(new.from_id) >= 10 then
    raise exception 'canlandirma_kapali' using errcode = 'P0001';
  end if;
  if (select count(*) from public.revives where from_id = new.from_id and t > now() - interval '1 day') >= 200 then
    raise exception 'gunluk_sinir' using errcode = 'P0001';
  end if;
  insert into public.player_days(id, day, rev) values (new.from_id, public.today_tr(), 1)
    on conflict (id, day) do update set rev = public.player_days.rev + 1;
  new.t := now();
  return new;
end $$;
create trigger revives_guard before insert on public.revives for each row execute function public.revives_guard();

create table public.forum_posts (
  id bigint generated always as identity primary key,
  author uuid not null default auth.uid() references auth.users on delete cascade,
  parent bigint references public.forum_posts on delete cascade,
  title text check (title is null or char_length(title) between 3 and 80),
  body text not null check (char_length(body) between 1 and 1000),
  t timestamptz not null default now()
);
create index forum_parent on public.forum_posts(parent, t);
alter table public.forum_posts enable row level security;
create policy forum_read on public.forum_posts for select to authenticated using (true);
create policy forum_ins on public.forum_posts for insert to authenticated with check (author = (select auth.uid()));
create policy forum_del on public.forum_posts for delete to authenticated using (author = (select auth.uid()));
