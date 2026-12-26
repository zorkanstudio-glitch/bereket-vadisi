-- 084: Tavuk 1 yemi 8 saatte yer (yumurta 8 saatte bir).
update public.game_config set data = jsonb_set(data, '{buildings,tavuk}', (data->'buildings'->'tavuk') || '{"ft":28800,"d":"Kümeste yaşar. Tavuk yemi yiyince 8 saatte yumurta verir"}'::jsonb) || jsonb_build_object('version', (data->>'version')::int + 1), updated_at = now() where id = 1;
