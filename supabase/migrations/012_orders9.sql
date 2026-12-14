-- 012: Sipariş panosu 9 yer. Teslim edilen ya da değiştirilen siparişin yeri, ödülü kadar bekler:
--      bekleme (sn) = altın × orderWaitCoin + XP × orderWaitXp. Bekleyen yer {w: bitiş ms} olarak tutulur.
--      Süresi biten yere sunucu yeni sipariş koyar (bir sonraki act çağrısında).
-- Saman balyalarına açıklama: "Bir kareye 4 tane sığar".

update public.game_config set data = jsonb_set(
    data || jsonb_build_object('economy', data->'economy' || '{"orderSlots":9,"orderWaitCoin":2,"orderWaitXp":30}'::jsonb),
    '{buildings}', (select jsonb_object_agg(key, case when key like 'balya\_%' then value || '{"d":"Bir kareye 4 tane sığar"}' else value end)
                    from jsonb_each(data->'buildings'))),
  updated_at = now() where id = 1;

-- panoyu doldur: eksik yerlere ve süresi biten bekleyen yerlere yeni sipariş
create or replace function public.bv_fillorders(s jsonb, cfg jsonb, nowms bigint) returns jsonb language plpgsql volatile set search_path = '' as $$
declare o jsonb := case when jsonb_typeof(s->'orders') = 'array' then s->'orders' else '[]'::jsonb end;
  n int := coalesce((cfg->'economy'->>'orderSlots')::int, 9); k int;
begin
  for k in 0 .. jsonb_array_length(o) - 1 loop
    if o->k->'i' is null and coalesce((o->k->>'w')::bigint, 0) <= nowms then
      o := jsonb_set(o, array[k::text], public.bv_neworder(s, cfg));
    end if;
  end loop;
  while jsonb_array_length(o) < n loop o := o || jsonb_build_array(public.bv_neworder(s, cfg)); end loop;
  return jsonb_set(s, '{orders}', o);
end $$;

-- teslim ya da değiştirme sonrası yerin bekleme kaydı
create or replace function public.bv_orderwait(e jsonb, cfg jsonb, nowms bigint) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('w', nowms + 1000 * round(coalesce((e->>'c')::numeric, 0) * coalesce((cfg->'economy'->>'orderWaitCoin')::numeric, 2)
                                             + coalesce((e->>'xp')::numeric, 0) * coalesce((cfg->'economy'->>'orderWaitXp')::numeric, 30))::bigint) $$;

revoke execute on function public.bv_fillorders(jsonb, jsonb, bigint), public.bv_orderwait(jsonb, jsonb, bigint) from public, anon, authenticated;

-- yeni çiftlik 9 siparişle başlar
create or replace function public.saves_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare cfg jsonb; f jsonb;
begin
  if current_setting('bv.rpc', true) = '1' then return new; end if;
  select data into cfg from public.game_config where id = 1;
  if tg_op = 'INSERT' then
    f := public.bv_newfarm(cfg, public.bv_now_ms());
    f := public.bv_fillorders(f || '{"orders":[]}'::jsonb, cfg, public.bv_now_ms());
    new.data := coalesce(new.data, '{}') || f;
    return new;
  end if;
  new.data := new.data || jsonb_build_object('coins', old.data->'coins', 'xp', old.data->'xp', 'lv', old.data->'lv',
    'inv', coalesce(old.data->'inv', '{}'), 'objs', coalesce(old.data->'objs', '[]'), 'fences', coalesce(old.data->'fences', '[]'),
    'size', old.data->'size', 'cap', old.data->'cap', 'ups', coalesce(old.data->'ups', '0'), 'nid', old.data->'nid',
    'orders', coalesce(old.data->'orders', '[]'));
  return new;
end $$;

-- act(): pano her çağrıda doldurulur; teslim ve değiştirme yeri bekletir
do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$  if jsonb_typeof(s->'orders') is distinct from 'array' or jsonb_array_length(s->'orders') < 3 then
    s := jsonb_set(s, '{orders}', jsonb_build_array(public.bv_neworder(s, cfg), public.bv_neworder(s, cfg), public.bv_neworder(s, cfg)));
  end if;
$q$;
  a2 text := $q$        if n is null or n < 0 or e is null then raise exception 'gecersiz'; end if;
$q$;
  a3 text := $q$        s := jsonb_set(s, array['orders', n::text], public.bv_neworder(s, cfg));
        nprod := nprod + 1;
$q$;
  a4 text := $q$        if n is null or n < 0 or s->'orders'->n is null then raise exception 'gecersiz'; end if;
        s := jsonb_set(s, array['orders', n::text], public.bv_neworder(s, cfg));
$q$;
begin
  if position(a1 in d) = 0 or position(a2 in d) = 0 or position(a3 in d) = 0 or position(a4 in d) = 0 then
    raise exception 'act tanimi beklenen gibi degil';
  end if;
  d := replace(d, a1, $q$  s := public.bv_fillorders(s, cfg, nowms);
$q$);
  d := replace(d, a2, a2 || $q$        if e->'i' is null then raise exception 'bekliyor'; end if;
$q$);
  d := replace(d, a3, $q$        s := jsonb_set(s, array['orders', n::text], public.bv_orderwait(e, cfg, nowms));
        nprod := nprod + 1;
$q$);
  d := replace(d, a4, $q$        e := s->'orders'->n;
        if n is null or n < 0 or e is null then raise exception 'gecersiz'; end if;
        if e->'i' is null then raise exception 'bekliyor'; end if;
        s := jsonb_set(s, array['orders', n::text], public.bv_orderwait(e, cfg, nowms));
$q$);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
