-- Kakao kuzusu kendine özel ürün verir: Kakaolu yün
update public.game_config set data = jsonb_set(jsonb_set(jsonb_set(jsonb_set(data,
  '{items,kakaoyun}', '{"n":"Kakaolu yün","p":250}'::jsonb),
  '{market,floor,kakaoyun}', '76'::jsonb),
  '{buildings,kuzu_cik}', (data->'buildings'->'kuzu_cik') || '{"fruit":"kakaoyun","d":"Çok nadir! 4 saatte bir kakaolu yün verir"}'::jsonb),
  '{version}', to_jsonb(coalesce((data->>'version')::int,0)+1));
