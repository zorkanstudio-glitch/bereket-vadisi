-- 058: Birlik görevlerinde yalnızca 12 saatte (görev süresinin yarısı) yetişen ürünler; pahalı ürünlerde 5'e yuvarlama yok.
-- (057 dosyası bu sürümle güncellendi; canlıya ayrıca uygulandı.)

create or replace function public.bl_board(bid bigint, seq int, nmem int) returns jsonb language plpgsql stable set search_path to '' as $$
declare cfg jsonb; bc jsonb; pool text[]; np int; res jsonb := '[]'; q int; nc int; j int; pick text; picks text[]; items jsonb; tv numeric; tot numeric; p numeric; qty int; lv int;
begin
  select data into cfg from public.game_config where id = 1; bc := cfg->'birlik'; lv := (bc->>'lv')::int;
  select array_agg(k order by k) into pool from (
    select k from jsonb_each(cfg->'crops') e(k, v) where (v->>'lv')::int <= lv and (v->>'t')::int <= (bc->>'hours')::int * 1800
    union
    select distinct v->>'fruit' from jsonb_each(cfg->'buildings') e(k, v)
      where v->>'cat' in ('animal', 'tree') and v ? 'fruit' and coalesce((v->>'lv')::int, 1) <= lv and coalesce((v->>'ft')::int, 0) <= (bc->>'hours')::int * 1800 and v->>'bvc' is null and v->>'wild' is null
  ) x(k) where cfg->'items' ? k and coalesce((cfg->'items'->k->>'p')::numeric, 0) > 0;
  np := coalesce(array_length(pool, 1), 0);
  if np = 0 then return res; end if;
  for q in 0..2 loop
    nc := least(np, q + 1); picks := '{}'; j := 0;
    while coalesce(array_length(picks, 1), 0) < nc and j < 50 loop
      pick := pool[1 + abs(hashtext(bid::text || ':' || seq || ':' || q || ':' || j)) % np];
      if not pick = any(picks) then picks := picks || pick; end if;
      j := j + 1;
    end loop;
    items := '{}'; tot := 0;
    foreach pick in array picks loop
      p := (cfg->'items'->pick->>'p')::numeric;
      tv := (bc->>'perVal')::numeric / nc / p;
      qty := greatest(2, case when tv < 20 then ceil(tv) else ceil(tv / 5) * 5 end::int) * greatest(nmem, 1);
      items := items || jsonb_build_object(pick, qty); tot := tot + qty * p;
    end loop;
    res := res || jsonb_build_array(jsonb_build_object('idx', q, 'i', items, 'd', (bc->>'hours')::int * 3600,
      'c', round(tot * (bc->>'rewardPct')::numeric / 100)::int, 'xp', round(tot / (bc->>'xpDiv')::numeric)::int));
  end loop;
  return res;
end $$;

