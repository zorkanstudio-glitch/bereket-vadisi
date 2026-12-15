-- 020: Kervan (toplu büyük sipariş). economy değil, ayrı ayar: game_config > kervan.
-- lv seviyesinden itibaren çiftliğe bir kervan gelir, stay saniye kalır. kinds çeşit ürün × per sandık ister.
-- Her sandık ayrı doldurulur ve ayrı ödül verir (değer × coin altın, değer / xpDiv XP).
-- Bütün sandıklar dolunca kervan hemen yola çıkar ve bonus verir (sandık ödüllerinin bonusCoin / bonusXp katı).
-- Süre dolarsa dolmamış sandıklarla gider, bonus yok. Gittikten wait saniye sonra yenisi gelir.
-- Kayıtta data.kervan: {here: true, until, cr: [{i, q, c, xp, d}], b: {c, xp}} ya da {here: false, until}.
-- Yalnızca act() yazar (saves_guard korur). act başında bv_kervan durumu ilerletir.

update public.game_config set
  data = data || jsonb_build_object('kervan', $k${
    "lv": 15, "stay": 57600, "wait": 14400, "kinds": 3, "per": 2,
    "valMin": 100, "valLv": 14, "qMax": 20, "coin": 1.5, "xpDiv": 20, "bonusCoin": 0.5, "bonusXp": 0.5
  }$k$::jsonb),
  doc = doc || jsonb_build_object('kervan',
    'Kervan (toplu sipariş). lv: açıldığı seviye; stay: çiftlikte kalma süresi (sn); wait: gittikten sonra yenisinin gelme süresi (sn); kinds × per: sandık sayısı (kinds çeşit ürün, her birinden per sandık); bir sandığın hedef değeri = valMin + seviye × valLv (±%25), adet en çok qMax; sandık ödülü: değer × coin altın, değer / xpDiv XP; hepsi dolunca sandık ödülleri toplamının bonusCoin / bonusXp katı kadar ek ödül ve kervan hemen yola çıkar. Kayıtta data.kervan.')
where id = 1;

-- yeni kervan: sahip olunan üretimden kinds çeşit, her birinden per sandık
create or replace function public.bv_kervan_new(s jsonb, cfg jsonb, nowms bigint) returns jsonb
  language plpgsql set search_path = '' as $$
declare kv jsonb := cfg->'kervan'; lv int := coalesce((s->>'lv')::int, 1); pool text[]; cr jsonb := '[]';
  k int; j int; it text; p numeric; q int; val numeric; tc int := 0; tx int := 0; c int; x int;
begin
  select array_agg(t.x order by random()) into pool from (
    select key as x from jsonb_each(cfg->'crops') where (value->>'lv')::int <= lv
    union
    select r->>'o' from jsonb_array_elements(coalesce(s->'objs', '[]')) o, jsonb_array_elements(coalesce(cfg->'buildings'->(o->>'t')->'R_', '[]')) r
      where (r->>'lv')::int <= lv
    union
    select cfg->'buildings'->(o->>'t')->>'fruit' from jsonb_array_elements(coalesce(s->'objs', '[]')) o
      where cfg->'buildings'->(o->>'t')->>'fruit' is not null) t;
  for k in 1 .. least(coalesce(array_length(pool, 1), 0), coalesce((kv->>'kinds')::int, 3)) loop
    it := pool[k]; p := (cfg->'items'->it->>'p')::numeric;
    for j in 1 .. coalesce((kv->>'per')::int, 2) loop
      val := (coalesce((kv->>'valMin')::numeric, 100) + lv * coalesce((kv->>'valLv')::numeric, 14)) * (0.75 + random() * 0.5);
      q := greatest(1, least(coalesce((kv->>'qMax')::int, 20), round(val / p)::int));
      c := round(q * p * coalesce((kv->>'coin')::numeric, 1.5))::int;
      x := greatest(3, round(q * p / coalesce((kv->>'xpDiv')::numeric, 20))::int);
      cr := cr || jsonb_build_object('i', it, 'q', q, 'c', c, 'xp', x, 'd', 0);
      tc := tc + c; tx := tx + x;
    end loop;
  end loop;
  return jsonb_build_object('here', true, 'until', nowms + coalesce((kv->>'stay')::bigint, 57600) * 1000, 'cr', cr,
    'b', jsonb_build_object('c', round(tc * coalesce((kv->>'bonusCoin')::numeric, .5))::int, 'xp', round(tx * coalesce((kv->>'bonusXp')::numeric, .5))::int));
end $$;

-- durumu ilerlet: gelme, gitme
create or replace function public.bv_kervan(s jsonb, cfg jsonb, nowms bigint) returns jsonb
  language plpgsql set search_path = '' as $$
declare kv jsonb := cfg->'kervan'; k jsonb := s->'kervan';
begin
  if kv is null or coalesce((s->>'lv')::int, 1) < coalesce((kv->>'lv')::int, 15) then return s; end if;
  if k is null or jsonb_typeof(k) <> 'object' then
    return jsonb_set(s, '{kervan}', public.bv_kervan_new(s, cfg, nowms));
  end if;
  if (k->>'until')::bigint > nowms then return s; end if;
  if (k->>'here')::boolean then
    return jsonb_set(s, '{kervan}', jsonb_build_object('here', false, 'until', nowms + coalesce((kv->>'wait')::bigint, 14400) * 1000));
  end if;
  return jsonb_set(s, '{kervan}', public.bv_kervan_new(s, cfg, nowms));
end $$;

revoke execute on function public.bv_kervan_new(jsonb, jsonb, bigint), public.bv_kervan(jsonb, jsonb, bigint) from public, anon, authenticated;

-- saves_guard: kervan istemciden değiştirilemez
do $do$
declare d text := pg_get_functiondef('public.saves_guard()'::regprocedure);
  a1 text := $q$'style', old.data->'style');$q$;
begin
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'saves_guard beklenen gibi degil'; end if;
  d := replace(d, a1, $q$'style', old.data->'style', 'kervan', old.data->'kervan');$q$);
  execute d;
end $do$;

-- act(): başta kervanı ilerlet; yeni işlem kfill {k: sandık sırası}; dönüşte kervan
do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a0 text := $q$  s := public.bv_fillorders(s, cfg, nowms);
$q$;
  a1 text := $q$      elsif k = 'style' then
$q$;
  a2 text := $q$'style', s->'style', 'rej', rej);$q$;
begin
  if (length(d) - length(replace(d, a0, ''))) / length(a0) <> 1
    or (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1
    or (length(d) - length(replace(d, a2, ''))) / length(a2) <> 1 then raise exception 'act tanimi beklenen gibi degil'; end if;
  d := replace(d, a0, a0 || $q$  s := public.bv_kervan(s, cfg, nowms);
$q$);
  d := replace(d, a1, $q$      elsif k = 'kfill' then
        n := (op->>'k')::int; e := s->'kervan'->'cr'->n;
        if not coalesce((s->'kervan'->>'here')::boolean, false) then raise exception 'kervan_yok'; end if;
        if n is null or n < 0 or e is null then raise exception 'gecersiz'; end if;
        if (e->>'d')::int = 1 then raise exception 'yuklu'; end if;
        if coalesce((s->'inv'->>(e->>'i'))::int, 0) < (e->>'q')::int then raise exception 'yok'; end if;
        s := public.bv_give(s, e->>'i', -(e->>'q')::int);
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + (e->>'c')::int));
        s := public.bv_addxp(s, cfg, (e->>'xp')::int);
        s := jsonb_set(s, array['kervan', 'cr', n::text, 'd'], '1');
        nprod := nprod + 1;
        if not exists (select 1 from jsonb_array_elements(s->'kervan'->'cr') c2 where (c2->>'d')::int = 0) then
          s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + coalesce((s->'kervan'->'b'->>'c')::int, 0)));
          s := public.bv_addxp(s, cfg, coalesce((s->'kervan'->'b'->>'xp')::int, 0));
          s := jsonb_set(s, '{kervan}', jsonb_build_object('here', false, 'until', nowms + coalesce((cfg->'kervan'->>'wait')::bigint, 14400) * 1000, 'done', true));
        end if;

$q$ || a1);
  d := replace(d, a2, $q$'style', s->'style', 'kervan', s->'kervan', 'rej', rej);$q$);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
