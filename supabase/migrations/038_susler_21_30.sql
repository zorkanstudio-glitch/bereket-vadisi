-- 038: 21-30. seviye süsleri (25. seviyenin piknik masası görseli bekleniyor).
update public.game_config set data = data
  || jsonb_build_object('buildings', data->'buildings' || '{
     "salincak":{"n":"Salıncak","cat":"dec","w":1,"h":1,"H":40,"c":450,"lv":21,"xp":8},
     "kamp_atesi":{"n":"Kamp ateşi","cat":"dec","w":1,"h":1,"H":22,"c":480,"lv":22,"xp":8},
     "bal_kabagi":{"n":"Bal kabağı yığını","cat":"dec","w":1,"h":1,"H":22,"c":500,"lv":23,"xp":9},
     "gul_kemeri":{"n":"Gül kemeri","cat":"dec","w":1,"h":1,"H":46,"c":550,"lv":24,"xp":9},
     "bisiklet":{"n":"Çiçekli bisiklet","cat":"dec","w":1,"h":1,"H":30,"c":650,"lv":26,"xp":10},
     "guvercinlik":{"n":"Güvercinlik","cat":"dec","w":1,"h":1,"H":52,"c":700,"lv":27,"xp":10},
     "tabela":{"n":"Yön tabelası","cat":"dec","w":1,"h":1,"H":50,"c":750,"lv":28,"xp":11},
     "su_pompasi":{"n":"El pompası","cat":"dec","w":1,"h":1,"H":36,"c":800,"lv":29,"xp":11},
     "balon":{"n":"Sıcak hava balonu","cat":"dec","w":2,"h":2,"H":110,"c":2500,"lv":30,"xp":40}}'::jsonb)
  || jsonb_build_object('order', data->'order' || jsonb_build_object('buildings', (data->'order'->'buildings')
       || '["salincak","kamp_atesi","bal_kabagi","gul_kemeri","bisiklet","guvercinlik","tabela","su_pompasi","balon"]'::jsonb))
  || jsonb_build_object('version', coalesce((data->>'version')::int,0) + 1),
  updated_at = now()
where id = 1;
