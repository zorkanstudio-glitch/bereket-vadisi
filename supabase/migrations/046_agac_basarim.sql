-- 046: Ağaç dikimi başarımının son kademesi (50) ulaşılamazdı: ağaç hakkı seviye 40'ta 37. Hedefler 1-5-10-20-35.
update public.game_config set data = jsonb_set(data, '{ach}', (
  select jsonb_agg(case when e->>'k' = 'tree' then e || '{"t": [1, 5, 10, 20, 35]}'::jsonb else e end order by o)
  from jsonb_array_elements(data->'ach') with ordinality x(e, o))) || jsonb_build_object('version', (data->>'version')::int + 1);
