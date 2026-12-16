-- 034: 17. seviye mısır, 20. seviye domates; 12-20. seviye süsleri (el arabası görseli gelince 15. seviyeye eklenecek).
update public.game_config set data = jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(data,
  '{crops}', (data->'crops') || '{"misir":{"c":95,"t":28800,"lv":17,"xp":2},"domates":{"c":80,"t":14400,"lv":20,"xp":1}}'),
  '{items}', (data->'items') || '{"misir":{"n":"Mısır","p":185},"domates":{"n":"Domates","p":150}}'),
  '{order,crops}', (data->'order'->'crops') || '["misir","domates"]'),
  '{buildings}', (data->'buildings') || '{
    "kus_evi":{"n":"Kuş evi","cat":"dec","w":1,"h":1,"H":50,"c":150,"lv":12,"xp":5},
    "odun":{"n":"Odun yığını","cat":"dec","w":1,"h":1,"H":24,"c":180,"lv":13,"xp":5},
    "bank":{"n":"Bahçe bankı","cat":"dec","w":1,"h":1,"H":22,"c":220,"lv":14,"xp":6},
    "fici":{"n":"Su fıçısı","cat":"dec","w":1,"h":1,"H":24,"c":260,"lv":16,"xp":6},
    "posta":{"n":"Posta kutusu","cat":"dec","w":1,"h":1,"H":34,"c":300,"lv":17,"xp":7},
    "kus_banyosu":{"n":"Kuş banyosu","cat":"dec","w":1,"h":1,"H":28,"c":350,"lv":18,"xp":7},
    "ruzgar_gulu":{"n":"Rüzgâr gülü","cat":"dec","w":1,"h":1,"H":50,"c":420,"lv":19,"xp":8},
    "cardak":{"n":"Çardak","cat":"dec","w":2,"h":2,"H":70,"c":900,"lv":20,"xp":20}}'),
  '{order,buildings}', (data->'order'->'buildings') || '["kus_evi","odun","bank","fici","posta","kus_banyosu","ruzgar_gulu","cardak"]')
  || jsonb_build_object('version', coalesce((data->>'version')::int,0) + 1),
  updated_at = now()
where id = 1;
