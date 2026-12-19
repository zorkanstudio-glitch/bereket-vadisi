-- 064: Tarla hakkı ekinlere bağlandı. 1. seviyede 8; yeni ekin açılan her seviyede +3 hak (tarlalar yine altınla alınır).
-- Ekin seviyeleri: 2, 5, 8, 11 … 38 → 2. seviyede 11, 38. seviyede 47. Mevcut oyunculara geriye dönük bir şey verilmez.
update public.game_config g set data = jsonb_set(g.data, '{levels}', (
  select jsonb_agg(l || jsonb_build_object('fields', 8 + 3 * (
      select count(distinct (v->>'lv')::int) from jsonb_each(g.data->'crops') e(k, v)
      where (v->>'lv')::int between 2 and (l->>'lv')::int)) order by i)
  from jsonb_array_elements(g.data->'levels') with ordinality t(l, i)))
  || jsonb_build_object('version', (g.data->>'version')::int + 1)
where id = 1;
