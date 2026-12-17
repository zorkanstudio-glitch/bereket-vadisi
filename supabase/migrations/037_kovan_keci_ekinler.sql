-- 037: Kabak (23), pamuk (26), biber (29) ekinleri; arı kovanı (21), keçi (27), incir ağacı (28);
-- mandırada keçi peyniri (27).
update public.game_config set data = data
  || jsonb_build_object('crops', data->'crops' || '{
       "kabak":{"c":110,"t":21600,"lv":23,"xp":2},
       "pamuk":{"c":140,"t":43200,"lv":26,"xp":2},
       "biber":{"c":120,"t":28800,"lv":29,"xp":2}}'::jsonb)
  || jsonb_build_object('items', data->'items' || '{
       "kabak":{"n":"Kabak","p":215},
       "pamuk":{"n":"Pamuk","p":290},
       "biber":{"n":"Biber","p":240},
       "bal":{"n":"Bal","p":260},
       "kecisutu":{"n":"Keçi sütü","p":120},
       "kecipeyniri":{"n":"Keçi peyniri","p":460},
       "incir":{"n":"İncir","p":540}}'::jsonb)
  || jsonb_build_object('buildings', (data->'buildings' || '{
       "kovan":{"n":"Arı kovanı","cat":"animal","an":"kovan","w":1,"h":1,"H":34,"c":500,"lv":21,"xp":5,"max":4,"fruit":"bal","ft":21600,"fr":315360000,"fq":1,"fxp":3,"bees":3,"d":"6 saatte bir bal verir"},
       "keci":{"n":"Keçi","cat":"animal","an":"keci","w":1,"h":1,"H":20,"c":600,"lv":27,"xp":6,"max":6,"mini":2,"fruit":"kecisutu","ft":14400,"fr":315360000,"fq":1,"fxp":3,"d":"4 saatte bir keçi sütü verir. Bir kareye 2 keçi sığar"},
       "ag_incir":{"n":"İncir ağacı","cat":"tree","w":1,"h":1,"H":58,"c":11000,"lv":28,"xp":40,"cc":"#5e8f3a","fc":"#6b2f6b","ft":79200,"fxp":6,"fruit":"incir","d":"22 saatte bir incir verir"}}'::jsonb)
     || jsonb_build_object('mandira', jsonb_set(data->'buildings'->'mandira', '{R_}',
          (data->'buildings'->'mandira'->'R_') || '[{"i":{"kecisutu":3},"o":"kecipeyniri","q":1,"t":300,"lv":27,"xp":7}]'::jsonb)))
  || jsonb_build_object('order', data->'order'
       || jsonb_build_object('crops', (data->'order'->'crops') || '["kabak","pamuk","biber"]'::jsonb)
       || jsonb_build_object('items', ((data->'order'->'items') - 'kabak' - 'pamuk') || '["kabak","pamuk","biber","bal","kecisutu","kecipeyniri","incir"]'::jsonb)
       || jsonb_build_object('buildings', (data->'order'->'buildings') || '["kovan","keci","ag_incir"]'::jsonb))
  || jsonb_build_object('market', jsonb_set(data->'market', '{floor}', (data->'market'->'floor') || '{
       "kabak":22,"pamuk":29,"biber":24,"bal":78,"kecisutu":17,"kecipeyniri":51,"incir":162}'::jsonb))
  || jsonb_build_object('version', coalesce((data->>'version')::int,0) + 1),
  updated_at = now()
where id = 1;
