-- 039: Reçel evi (24) ve meyve sıkma evi (30), tarifleri ve ürünleri.
update public.game_config set data = data
  || jsonb_build_object('items', data->'items' || '{
       "cilekreceli":{"n":"Çilek reçeli","p":230},
       "bogurtlenreceli":{"n":"Böğürtlen reçeli","p":360},
       "kirazreceli":{"n":"Kiraz reçeli","p":400},
       "elmasuyu":{"n":"Elma suyu","p":280},
       "portakalsuyu":{"n":"Portakal suyu","p":800},
       "narsuyu":{"n":"Nar suyu","p":1050}}'::jsonb)
  || jsonb_build_object('buildings', data->'buildings' || '{
       "recel":{"n":"Reçel evi","cat":"bld","w":2,"h":2,"H":34,"R":24,"c":2000,"lv":24,"max":1,"d":"Meyvelerden reçel kaynatır","R_":[
         {"i":{"cilek":4},"o":"cilekreceli","q":1,"t":240,"lv":24,"xp":6},
         {"i":{"bogurtlen":2},"o":"bogurtlenreceli","q":1,"t":300,"lv":25,"xp":7},
         {"i":{"kiraz":2},"o":"kirazreceli","q":1,"t":360,"lv":26,"xp":8}]},
       "sikma":{"n":"Meyve sıkma evi","cat":"bld","w":2,"h":2,"H":34,"R":24,"c":3000,"lv":30,"max":1,"d":"Meyvelerden taze meyve suyu sıkar","R_":[
         {"i":{"elma":4},"o":"elmasuyu","q":1,"t":240,"lv":30,"xp":6},
         {"i":{"portakal":2},"o":"portakalsuyu","q":1,"t":360,"lv":31,"xp":10},
         {"i":{"nar":2},"o":"narsuyu","q":1,"t":480,"lv":32,"xp":12}]}}'::jsonb)
  || jsonb_build_object('order', data->'order'
       || jsonb_build_object('items', (data->'order'->'items') || '["cilekreceli","bogurtlenreceli","kirazreceli","elmasuyu","portakalsuyu","narsuyu"]'::jsonb)
       || jsonb_build_object('buildings', '["field", "ev", "ambar", "pano", "firin", "mandira", "dokuma", "recel", "sikma", "cit", "cicek", "balya_sari", "balya_kirmizi", "balya_mavi", "balya_yesil", "balya_mor", "agac", "korkuluk", "kuyu", "havuz", "wtree", "kaya", "cali", "ag_elma", "ag_armut", "ag_kiraz", "ag_seftali", "ag_erik", "ag_portakal", "ag_nar", "ag_zeytin", "tavuk", "koyun", "inek", "kus_evi", "odun", "bank", "fici", "posta", "kus_banyosu", "ruzgar_gulu", "cardak", "el_arabasi", "kovan", "keci", "ag_incir", "salincak", "kamp_atesi", "bal_kabagi", "gul_kemeri", "bisiklet", "guvercinlik", "tabela", "su_pompasi", "balon"]'::jsonb))
  || jsonb_build_object('market', jsonb_set(data->'market', '{floor}', (data->'market'->'floor') || '{
       "cilekreceli":25,"bogurtlenreceli":40,"kirazreceli":44,"elmasuyu":31,"portakalsuyu":88,"narsuyu":115}'::jsonb))
  || jsonb_build_object('version', coalesce((data->>'version')::int,0) + 1),
  updated_at = now()
where id = 1;
