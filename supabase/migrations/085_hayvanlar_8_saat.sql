-- 085: Bütün hayvanlar (arı kovanı dahil) 8 saatte bir ürün verir.
update public.game_config set data = jsonb_set(data, '{buildings}', (data->'buildings') || (
  select jsonb_object_agg(k, v || jsonb_build_object('ft', 28800, 'd', regexp_replace(v->>'d', '[0-9]+ saatte', '8 saatte')))
  from jsonb_each(data->'buildings') x(k, v) where k in ('inek','keci','kovan','koyun','ordek','tavuk','alpaka')))
  || jsonb_build_object('version', (data->>'version')::int + 1), updated_at = now()
where id = 1;
