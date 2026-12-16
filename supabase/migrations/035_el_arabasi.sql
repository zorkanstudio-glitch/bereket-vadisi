-- 035: 15. seviye süsü: çiçekli el arabası.
update public.game_config set data = jsonb_set(jsonb_set(data,
  '{buildings,el_arabasi}', '{"n":"Çiçekli el arabası","cat":"dec","w":1,"h":1,"H":30,"c":240,"lv":15,"xp":6}'),
  '{order,buildings}', (data->'order'->'buildings') || '["el_arabasi"]')
  || jsonb_build_object('version', coalesce((data->>'version')::int,0) + 1),
  updated_at = now()
where id = 1;
