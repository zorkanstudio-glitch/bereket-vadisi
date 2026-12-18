-- 044: Tavuk ve ördek sınırı 12'den 8'e (tavuk ineği geçmesin). Fazlası olanlarınki silinmez.
update public.game_config set data = jsonb_set(jsonb_set(data, '{buildings,tavuk,max}', '8'), '{buildings,ordek,max}', '8') || jsonb_build_object('version', (data->>'version')::int + 1);
