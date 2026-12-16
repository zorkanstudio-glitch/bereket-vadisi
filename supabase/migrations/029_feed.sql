-- Akışlar: nadir hayvan paylaşımları ve tebrikler. Paylaşım kaydını yalnızca sunucu açar (kutudan nadir hayvan çıkınca);
-- oyuncu yalnızca kendi kaydını paylaşıma açabilir. Tebrik eden (arkadaş ya da linkle gelen yeni oyuncu) küçük ödül alır.

create table if not exists public.feed (
  id bigserial primary key,
  uid uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'rare',
  t text not null,
  shared boolean not null default false,
  cheers int not null default 0,
  created timestamptz not null default now(),
  shared_at timestamptz
);
create index if not exists feed_shared_idx on public.feed (shared_at desc) where shared;
create table if not exists public.feed_cheers (
  post bigint not null references public.feed(id) on delete cascade,
  uid uuid not null references auth.users(id) on delete cascade,
  t timestamptz not null default now(),
  primary key (post, uid)
);
create index if not exists feed_cheers_uid_idx on public.feed_cheers (uid, t);
alter table public.feed enable row level security;
alter table public.feed_cheers enable row level security;
drop policy if exists feed_read on public.feed;
create policy feed_read on public.feed for select to authenticated using (shared or uid = (select auth.uid()));
drop policy if exists feed_cheers_read on public.feed_cheers;
create policy feed_cheers_read on public.feed_cheers for select to authenticated using (uid = (select auth.uid()));

-- Paylaşım sayfası (site/p.html) için: yalnızca paylaşılmış kaydın özeti
create or replace function public.feed_public(p bigint) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', f.id, 't', f.t, 'n', (select data->'buildings'->f.t->>'n' from public.game_config where id = 1),
    'name', coalesce(pl.name, 'Bir çiftçi'), 'cheers', f.cheers, 'at', f.shared_at)
  from public.feed f left join public.players pl on pl.id = f.uid where f.id = p and f.shared
$$;
revoke all on function public.feed_public(bigint) from public;
grant execute on function public.feed_public(bigint) to anon, authenticated;

update public.game_config set data = jsonb_set(data, '{feed}', '{"max":10,"c":5,"cl":1,"xp":3,"bvp":0.05,"site":"https://zorkanstudio-glitch.github.io/bereket-vadisi/p.html"}'::jsonb) where id = 1;

do $m$
declare f text := pg_get_functiondef('public.act'::regproc); n0 int;
begin
  n0 := length(f);
  f := replace(f, $a$tmp := public.bv_evroll(s, cfg, dd);
        s := tmp->'s';$a$, $a$tmp := public.bv_evroll(s, cfg, dd);
        s := tmp->'s';
        if cfg->'buildings'->(tmp->'got'->>'t')->>'pet' is not null then
          insert into public.feed(uid, t) values (uid, tmp->'got'->>'t') returning id into cost;
          tmp := jsonb_set(tmp, '{got,fid}', to_jsonb(cost));
        end if;$a$);
  if length(f) = n0 then raise exception 'gopen yaması tutmadı'; end if;
  n0 := length(f);
  f := replace(f, $a$      elsif k = 'boxput' then$a$, $a$      elsif k = 'share' then
        update public.feed set shared = true, shared_at = coalesce(shared_at, now()) where id = (op->>'id')::bigint and feed.uid = (select auth.uid());
        if not found then raise exception 'gecersiz'; end if;

      elsif k = 'cheer' then
        select * into G from public.feed where id = (op->>'id')::bigint and shared;
        if not found then raise exception 'gecersiz'; end if;
        if G.uid = uid then raise exception 'kendi'; end if;
        if (select count(*) from public.feed_cheers c where c.uid = (select auth.uid()) and (c.t at time zone 'Europe/Istanbul')::date = dd) >= coalesce((cfg->'feed'->>'max')::int, 10) then raise exception 'sinir'; end if;
        insert into public.feed_cheers(post, uid) values (G.id, uid) on conflict do nothing;
        if not found then raise exception 'tamam'; end if;
        update public.feed set cheers = cheers + 1 where id = G.id;
        e := jsonb_build_object('c', coalesce((cfg->'feed'->>'c')::int, 5), 'cl', coalesce((cfg->'feed'->>'cl')::int, 1), 'xp', coalesce((cfg->'feed'->>'xp')::int, 3));
        if random() < coalesce((cfg->'feed'->>'bvp')::numeric, 0.05) then e := e || '{"bv":1}'; end if;
        tmp := public.bv_gift(s, cfg, e); s := tmp->'s';
        gres := gres || jsonb_build_array((tmp->'got') || jsonb_build_object('k', 'cheer', 'id', G.id));

      elsif k = 'boxput' then$a$);
  if length(f) = n0 then raise exception 'islem yaması tutmadı'; end if;
  execute f;
end $m$;
