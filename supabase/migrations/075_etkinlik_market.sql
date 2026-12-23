-- Etkinlik nesneleri etkinlik süresince Market > Etkinlik sekmesinde BV ile satılır.
-- Tek tek fiyatların toplamı, aynı nesneleri içeren paketten biraz pahalı (paket avantajlı kalsın).
update public.game_config set data = jsonb_set(data, '{buildings}', (
  select jsonb_object_agg(k, case when p.bv is null then v else v || jsonb_build_object('bvc', p.bv) end)
  from jsonb_each(data->'buildings') e(k, v)
  left join (values ('heykel',12),('cik_selale',12),('cik_fener',10),('cik_fincan',10),('cik_agac',12),
                    ('cik_kulube',20),('kuzu_cik',45),('inek_cil',40),('inek_cik',50)) p(t, bv) on p.t = e.k))
  || jsonb_build_object('version', coalesce((data->>'version')::int, 0) + 1);

-- act > buy: 'ev' kategorisi yalnızca fiyatı varsa, etkinlik sürüyorsa ve nesne bu etkinliğin havuzundaysa alınır
do $$
declare d text; a text := $x$coalesce(b->>'cat', '') not in ('farm', 'bld', 'dec', 'tree', 'animal')$x$;
  r text := $x$not (coalesce(b->>'cat', '') in ('farm', 'bld', 'dec', 'tree', 'animal') or (b->>'cat' = 'ev' and b ? 'bvc' and public.bv_evon(cfg, dd) and coalesce(cfg->'event'->'pool', '[]') @> jsonb_build_array(jsonb_build_object('t', op->>'t'))))$x$;
begin
  d := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'act: buy kategorisi bulunamadi'; end if;
  execute replace(d, a, r);
end $$;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
