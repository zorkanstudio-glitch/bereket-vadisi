-- 087: Hayvan süreleri eski hâline döner (085/084 geri alındı).
-- tavuk 2 sa, inek 2 sa, keçi 4 sa, arı kovanı 6 sa, ördek 3 sa, koyun 8 sa, alpaka 8 sa.
update public.game_config set data = jsonb_set(data, '{buildings}', (data->'buildings') || (
  select jsonb_object_agg(k, v || jsonb_build_object('ft', t.ft, 'd', regexp_replace(v->>'d', '[0-9]+ saatte', (t.ft/3600)::text || ' saatte')))
  from jsonb_each(data->'buildings') x(k, v)
  join (values ('tavuk',7200),('inek',7200),('keci',14400),('kovan',21600),('ordek',10800),('koyun',28800),('alpaka',28800)) t(an, ft) on t.an = x.k))
  || jsonb_build_object('version', (data->>'version')::int + 1), updated_at = now()
where id = 1;

-- Şu an yemekte olan kümes/ahır hayvanlarının bitişini yeni süreye çek (8 sa → 2 sa: en çok 6 saat erken).
alter table public.saves disable trigger user;
update public.saves s set data = jsonb_set(s.data, '{objs}', (
  select jsonb_agg(case
    when o->>'t' in ('tavuk','inek') and o ? 'in' and o ? 'fe'
      and (o->>'fe')::bigint > (extract(epoch from now())*1000)::bigint
    then o || jsonb_build_object('fe', greatest((extract(epoch from now())*1000)::bigint, (o->>'fe')::bigint - 21600000))
    else o end order by ord)
  from jsonb_array_elements(s.data->'objs') with ordinality e(o, ord)))
where jsonb_typeof(s.data->'objs') = 'array' and exists (
  select 1 from jsonb_array_elements(s.data->'objs') o where o->>'t' in ('tavuk','inek') and o ? 'fe');
alter table public.saves enable trigger user;
