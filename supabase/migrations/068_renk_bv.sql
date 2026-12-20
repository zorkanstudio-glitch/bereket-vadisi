-- 068: Süslerin renk çeşitleri BV ile satılır; asıl renk altınla kalır.
-- Çeşitler asıl süsün tüm ayarlarını (boyut, seviye, xp, H) alır; yalnızca ad ve fiyat değişir.
-- Mavi/yeşil/mor balya: altın yerine 2 BV (sarı ve kırmızı altınla kalır).
update public.game_config g set data = jsonb_set(g.data, '{buildings}', (g.data->'buildings') || (
    select jsonb_object_agg(v.k, (g.data->'buildings'->v.base) || jsonb_build_object('n', v.n, 'c', 0, 'bvc', v.bv))
    from (values
      ('posta_mavi','posta','Mavi posta kutusu',3), ('posta_yesil','posta','Yeşil posta kutusu',3), ('posta_mor','posta','Mor posta kutusu',3),
      ('kus_evi_mavi','kus_evi','Mavi kuş evi',3), ('kus_evi_yesil','kus_evi','Yeşil kuş evi',3), ('kus_evi_mor','kus_evi','Mor kuş evi',3),
      ('korkuluk_kirmizi','korkuluk','Kırmızı gömlekli korkuluk',2), ('korkuluk_yesil','korkuluk','Yeşil gömlekli korkuluk',2),
      ('hamak_mavi','hamak','Mavi hamak',5), ('hamak_yesil','hamak','Yeşil hamak',5), ('hamak_mor','hamak','Mor hamak',5),
      ('traktor_mavi','traktor','Mavi eski traktör',8), ('traktor_yesil','traktor','Yeşil eski traktör',8),
      ('kopek_kulubesi_mavi','kopek_kulubesi','Mavi köpek kulübesi',8), ('kopek_kulubesi_yesil','kopek_kulubesi','Yeşil köpek kulübesi',8),
      ('balya_mavi','balya_mavi','Mavi saman balyası',2), ('balya_yesil','balya_yesil','Yeşil saman balyası',2), ('balya_mor','balya_mor','Mor saman balyası',2)
    ) v(k, base, n, bv)))
  || jsonb_build_object('version', (g.data->>'version')::int + 1)
where id = 1 and not (g.data->'buildings' ? 'posta_mavi');
