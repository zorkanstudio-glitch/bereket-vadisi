-- 022: Hediyeler. game_config > gifts.
-- Günlük giriş hediyesi: act > daily. Türkiye gününde bir kez; dün de alındıysa seri sürer (7 günlük döngü), yoksa 1. günden başlar.
--   Kayıtta data.daily = {d: 'YYYY-MM-DD', n: serinin günü}. Ödül gifts.daily[n-1]: c + cl × seviye altın, xp, bv,
--   crop: açık ekinlerin en yüksek seviyelisinden o kadar adet (ambar doluysa yerine cropCoin + cropCl × seviye altın).
-- Arkadaşa hediye: act > gsend {to}. Ücretsizdir, gönderenin ambarından bir şey çıkmaz. Aynı kişiye günde 1, günde en çok sendMax.
--   Alıcı act > gopen {id} ile açar: yarı olasılıkla fc + fcl × seviye altın, yarı olasılıkla açık bir ekinden fq adet
--   (ambar doluysa altın). Günde en çok openMax hediye açılır; keepDays günden eski açılmamış hediye açılamaz.
--   Engellenen oyuncu hediye gönderemez. act dönüşünde gres: bu çağrıda kazanılan ödüller.

update public.game_config set
  data = data || jsonb_build_object('gifts', $g${
    "daily": [{"c": 30, "cl": 3}, {"c": 40, "cl": 4, "xp": 10}, {"crop": 3}, {"c": 60, "cl": 5}, {"bv": 1}, {"c": 80, "cl": 6, "xp": 20}, {"c": 150, "cl": 10, "bv": 3}],
    "cropCoin": 40, "cropCl": 4,
    "sendMax": 30, "openMax": 10, "keepDays": 7, "fc": 15, "fcl": 2, "fq": 2
  }$g$::jsonb),
  doc = doc || jsonb_build_object('gifts',
    'Hediyeler. daily: 7 günlük giriş hediyesi (c + cl × seviye altın, xp, bv; crop: en yüksek seviyeli açık ekinden adet, ambar doluysa cropCoin + cropCl × seviye altın). Arkadaş hediyesi: günde aynı kişiye 1, toplam sendMax gönderilir; günde openMax açılır; keepDays gün saklanır; açılınca yarı olasılıkla fc + fcl × seviye altın, yarı olasılıkla açık bir ekinden fq adet.')
where id = 1;

create table if not exists public.gifts (
  id bigserial primary key,
  from_id uuid not null references auth.users on delete cascade,
  to_id uuid not null references auth.users on delete cascade,
  day date not null default public.today_tr(),
  opened boolean not null default false,
  got jsonb,
  t timestamptz not null default now(),
  unique (from_id, to_id, day)
);
create index if not exists gifts_to on public.gifts(to_id, day desc);
alter table public.gifts enable row level security;
drop policy if exists gifts_read on public.gifts;
create policy gifts_read on public.gifts for select to authenticated using (to_id = (select auth.uid()) or from_id = (select auth.uid()));
revoke all on public.gifts from anon, authenticated;
grant select on public.gifts to authenticated;

-- ödül ver: e = {c, cl, xp, bv, crop} ya da {rnd: true, ...}; dönüş {s, got}
create or replace function public.bv_gift(s jsonb, cfg jsonb, e jsonb) returns jsonb
  language plpgsql volatile set search_path = '' as $$
declare lv int := coalesce((s->>'lv')::int, 1); g jsonb := cfg->'gifts'; got jsonb := '{}'; c bigint := 0; q int; it text;
begin
  if coalesce((e->>'rnd')::boolean, false) then
    if random() < 0.5 then
      c := coalesce((g->>'fc')::int, 15) + coalesce((g->>'fcl')::int, 2) * lv;
    else
      q := coalesce((g->>'fq')::int, 2);
      select key into it from jsonb_each(cfg->'crops') where (value->>'lv')::int <= lv order by random() limit 1;
    end if;
  else
    c := coalesce((e->>'c')::int, 0) + coalesce((e->>'cl')::int, 0) * lv;
    if e ? 'crop' then
      q := (e->>'crop')::int;
      select key into it from jsonb_each(cfg->'crops') where (value->>'lv')::int <= lv order by (value->>'lv')::int desc, key limit 1;
    end if;
  end if;
  if it is not null then
    if public.bv_invtotal(s) + q > coalesce((s->>'cap')::int, 50) then
      c := c + coalesce((g->>'cropCoin')::int, 40) + coalesce((g->>'cropCl')::int, 4) * lv; it := null;
    else
      s := public.bv_give(s, it, q); got := got || jsonb_build_object('i', it, 'q', q);
    end if;
  end if;
  if c > 0 then s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + c)); got := got || jsonb_build_object('c', c); end if;
  if coalesce((e->>'bv')::int, 0) > 0 then
    s := jsonb_set(s, '{bv}', to_jsonb(coalesce((s->>'bv')::int, 0) + (e->>'bv')::int)); got := got || jsonb_build_object('bv', (e->>'bv')::int);
  end if;
  if coalesce((e->>'xp')::int, 0) > 0 then s := public.bv_addxp(s, cfg, (e->>'xp')::int); got := got || jsonb_build_object('xp', (e->>'xp')::int); end if;
  return jsonb_build_object('s', s, 'got', got);
end $$;
revoke execute on function public.bv_gift(jsonb, jsonb, jsonb) from public, anon, authenticated;

-- saves_guard: daily istemciden değiştirilemez
do $do$
declare d text := pg_get_functiondef('public.saves_guard()'::regprocedure);
  a1 text := $q$'bv', coalesce(old.data->'bv', '0'));$q$;
begin
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'saves_guard beklenen gibi degil'; end if;
  d := replace(d, a1, $q$'bv', coalesce(old.data->'bv', '0'), 'daily', old.data->'daily');$q$);
  execute d;
end $do$;

-- act(): daily, gsend, gopen; dönüşte daily ve gres
do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a0 text := $q$st bigint; got int;$q$;
  a1 text := $q$      elsif k = 'style' then
$q$;
  a2 text := $q$'bv', coalesce(s->'bv', '0'), 'rej', rej);$q$;
  a text;
begin
  foreach a in array array[a0, a1, a2] loop
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'act tanimi beklenen gibi degil: %', a; end if;
  end loop;
  d := replace(d, a0, a0 || $q$ dd date := public.today_tr(); gres jsonb := '[]'; G record;$q$);
  d := replace(d, a1, $q$      elsif k = 'daily' then
        if s->'daily'->>'d' = dd::text then raise exception 'alindi'; end if;
        n := case when s->'daily'->>'d' = (dd - 1)::text then coalesce((s->'daily'->>'n')::int, 0) % 7 + 1 else 1 end;
        tmp := public.bv_gift(s, cfg, cfg->'gifts'->'daily'->(n - 1));
        s := jsonb_set(tmp->'s', '{daily}', jsonb_build_object('d', dd::text, 'n', n));
        gres := gres || jsonb_build_array((tmp->'got') || jsonb_build_object('k', 'daily', 'n', n));

      elsif k = 'gsend' then
        if (op->>'to') is null or (op->>'to') !~ '^[0-9a-f-]{36}$' or (op->>'to')::uuid = uid then raise exception 'gecersiz'; end if;
        if not exists (select 1 from public.players where id = (op->>'to')::uuid) then raise exception 'gecersiz'; end if;
        if exists (select 1 from public.blocks where blocker = (op->>'to')::uuid and blocked = uid) then raise exception 'gecersiz'; end if;
        if exists (select 1 from public.gifts where from_id = uid and to_id = (op->>'to')::uuid and day = dd) then raise exception 'gonderildi'; end if;
        if (select count(*) from public.gifts where from_id = uid and day = dd) >= coalesce((cfg->'gifts'->>'sendMax')::int, 30) then raise exception 'sinir'; end if;
        insert into public.gifts(from_id, to_id, day) values (uid, (op->>'to')::uuid, dd);

      elsif k = 'gopen' then
        select * into G from public.gifts where id = (op->>'id')::bigint and to_id = uid for update;
        if not found or G.opened then raise exception 'gecersiz'; end if;
        if G.day < dd - coalesce((cfg->'gifts'->>'keepDays')::int, 7) then raise exception 'eski'; end if;
        if (select count(*) from public.gifts where to_id = uid and opened and (t at time zone 'Europe/Istanbul')::date = dd) >= coalesce((cfg->'gifts'->>'openMax')::int, 10) then raise exception 'sinir'; end if;
        tmp := public.bv_gift(s, cfg, '{"rnd": true}');
        s := tmp->'s';
        update public.gifts set opened = true, got = tmp->'got', t = now() where id = G.id;
        gres := gres || jsonb_build_array((tmp->'got') || jsonb_build_object('k', 'gift', 'id', G.id, 'from', G.from_id));

$q$ || a1);
  d := replace(d, a2, $q$'bv', coalesce(s->'bv', '0'), 'daily', s->'daily', 'gres', gres, 'rej', rej);$q$);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
