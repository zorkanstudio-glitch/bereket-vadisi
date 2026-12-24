-- Ekinlerin büyüme süresi yarıya iner (ahududu 1 sa -> 30 dk). XP ve hasat miktarı aynı.
-- Çürüme payı yine büyüme süresinin 2 katı.
update public.game_config set data = jsonb_set(data, '{crops}', (
  select jsonb_object_agg(k, v || jsonb_build_object('t', (v->>'t')::int / 2, 'rot', (v->>'t')::int))
  from jsonb_each(data->'crops') e(k, v)))
  || jsonb_build_object('version', coalesce((data->>'version')::int, 0) + 1);

-- Tarlada büyümekte olan ekinler: geçen süre de yarıya ölçeklenir, böylece ilerleme oranı aynı kalır
-- (yarısı büyümüş ekin yine yarısı büyümüş; hiçbir ekin bu değişiklik yüzünden çürümez).
alter table public.saves disable trigger saves_guard;
update public.saves s set data = jsonb_set(s.data, '{objs}', (
  select jsonb_agg(case when o->>'t' = 'field' and o->>'crop' is not null and o->>'pt' is not null
    then o || jsonb_build_object('pt', (o->>'pt')::bigint + (public.bv_now_ms() - (o->>'pt')::bigint) / 2)
    else o end order by i)
  from jsonb_array_elements(s.data->'objs') with ordinality t(o, i)))
where exists (select 1 from jsonb_array_elements(s.data->'objs') o where o->>'t' = 'field' and o->>'crop' is not null and o->>'pt' is not null);
alter table public.saves enable trigger saves_guard;
