-- Çürüme payı = büyüme süresinin 2 katı (4 saatte büyüyen: 4 sa sonra olgun, 12. saatte çürür)
update public.game_config set data = jsonb_set(jsonb_set(data, '{crops}',
  (select jsonb_object_agg(k, v || jsonb_build_object('rot', 2 * (v->>'t')::int)) from jsonb_each(data->'crops') e(k, v))),
  '{version}', to_jsonb(coalesce((data->>'version')::int, 0) + 1));
