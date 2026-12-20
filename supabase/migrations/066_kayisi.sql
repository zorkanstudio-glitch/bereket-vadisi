-- 066: Kayısı ağacı (seviye 31) ve kayısı reçeli (Reçel evi, seviye 33).
update public.game_config g set data = g.data
  || jsonb_build_object('items', g.data->'items'
       || jsonb_build_object('kayisi', jsonb_build_object('n', 'Kayısı', 'p', 520))
       || jsonb_build_object('kayisireceli', jsonb_build_object('n', 'Kayısı reçeli', 'p', 800)))
  || jsonb_build_object('buildings', jsonb_set(
       g.data->'buildings' || jsonb_build_object('ag_kayisi', jsonb_build_object(
         'n', 'Kayısı ağacı', 'd', '21 saatte bir kayısı verir', 'cat', 'tree', 'w', 1, 'h', 1, 'H', 58,
         'c', 12000, 'lv', 31, 'xp', 42, 'fruit', 'kayisi', 'ft', 75600, 'fxp', 6, 'cc', '#4f9a3a', 'fc', '#f29a3a')),
       '{recel,R_}', (g.data->'buildings'->'recel'->'R_') || jsonb_build_array(
         jsonb_build_object('i', jsonb_build_object('kayisi', 1), 'o', 'kayisireceli', 'q', 1, 't', 420, 'lv', 33, 'xp', 10))))
  || jsonb_build_object('market', jsonb_set(g.data->'market', '{floor}',
       (g.data->'market'->'floor') || jsonb_build_object('kayisi', 156, 'kayisireceli', 240)))
  || jsonb_build_object('version', (g.data->>'version')::int + 1)
where id = 1 and not (g.data->'buildings' ? 'ag_kayisi');
