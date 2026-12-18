-- 049: Co-op dengesi: hedefler büyüdü (tek başına bitirilemesin, ~2 kişi gereksin), ödül oranı düştü.
update public.game_config set data = jsonb_set(data, '{coop}', data->'coop' || '{"qtyBase": 40, "rewardPct": 15}') || jsonb_build_object('version', (data->>'version')::int + 1);

create or replace function public.coop_board(lv int, slot bigint) returns jsonb language plpgsql stable set search_path to '' as $$
declare cfg jsonb; cc jsonb; pool text[]; np int; res jsonb := '[]'; q int; nc int; j int; pick text; picks text[]; tmax bigint; d bigint;
  items jsonb; c numeric; xp int; qty int; t bigint;
begin
  select data into cfg from public.game_config where id = 1; cc := cfg->'coop';
  select array_agg(k order by k) into pool from jsonb_each(cfg->'crops') e(k, v) where (v->>'lv')::int <= lv;
  np := coalesce(array_length(pool, 1), 0);
  if np = 0 then return res; end if;
  for q in 0..2 loop
    nc := least(np, q + 1); picks := '{}'; j := 0;
    while coalesce(array_length(picks, 1), 0) < nc and j < 50 loop
      pick := pool[1 + abs(hashtext(slot::text || ':' || q || ':' || j)) % np];
      if not pick = any(picks) then picks := picks || pick; end if;
      j := j + 1;
    end loop;
    tmax := 0; foreach pick in array picks loop tmax := greatest(tmax, (cfg->'crops'->pick->>'t')::bigint); end loop;
    d := least((cc->>'maxH')::int * 3600, greatest((cc->>'minH')::int * 3600, tmax * 3));
    d := ceil(d / 3600.0)::bigint * 3600;
    items := '{}'; c := 0; xp := 0;
    foreach pick in array picks loop
      t := (cfg->'crops'->pick->>'t')::bigint;
      qty := greatest(10, (round(coalesce((cc->>'qtyBase')::numeric, 25) * least(d::numeric / t, 4) / nc / 5) * 5)::int);
      items := items || jsonb_build_object(pick, qty);
      c := c + qty * coalesce((cfg->'items'->pick->>'p')::numeric, 0);
      xp := xp + qty * (cc->>'xpPer')::int;
    end loop;
    res := res || jsonb_build_array(jsonb_build_object('idx', q, 'slot', slot, 'i', items, 'd', d,
      'c', (round(c * (cc->>'rewardPct')::numeric / 100 / 10) * 10)::int, 'xp', xp, 'bv', (cc->>'goldBv')::int));
  end loop;
  return res;
end $$;
revoke all on function public.coop_board(int, bigint) from public, anon, authenticated;
