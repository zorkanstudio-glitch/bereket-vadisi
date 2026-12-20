-- 067: Piknik sepeti süsü (seviye 25).
update public.game_config g set data = g.data
  || jsonb_build_object('buildings', g.data->'buildings' || jsonb_build_object('piknik', jsonb_build_object(
       'n', 'Piknik sepeti', 'cat', 'dec', 'w', 1, 'h', 1, 'H', 26, 'c', 600, 'lv', 25, 'xp', 10)))
  || jsonb_build_object('version', (g.data->>'version')::int + 1)
where id = 1 and not (g.data->'buildings' ? 'piknik');
