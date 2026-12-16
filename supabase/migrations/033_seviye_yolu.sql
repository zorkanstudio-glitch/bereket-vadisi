-- 033: Seviye yolu. Sıra: Ekin (2,5,8..), Hayvan/Makine dönüşümlü (3 hayvan, 6 makine, 9 hayvan, 12 makine..), Ağaç (4,7,10..).
-- Her seviyede 1 süs. 10: bina stili, 20: kervan, 30: Co-op (yakında), 40: Birlikler (yakında).
update public.game_config set data = (
  with lv as (select * from (values
    ('crops','yabanmersini',2),('crops','soya',5),('crops','havuc',8),('crops','bogurtlen',11),('crops','aycicegi',14),
    ('buildings','tavuk',3),('buildings','firin',6),('buildings','inek',9),('buildings','mandira',12),('buildings','koyun',15),('buildings','dokuma',18),
    ('buildings','ag_elma',4),('buildings','ag_armut',7),('buildings','ag_kiraz',10),('buildings','ag_seftali',13),('buildings','ag_erik',16),
    ('buildings','ag_portakal',19),('buildings','ag_nar',22),('buildings','ag_zeytin',25),
    ('buildings','cit',1),('buildings','cicek',1),('buildings','balya_sari',2),('buildings','balya_kirmizi',3),('buildings','balya_mavi',4),
    ('buildings','korkuluk',5),('buildings','balya_yesil',6),('buildings','balya_mor',7),('buildings','kuyu',8),('buildings','fener',9),
    ('buildings','cesme',10),('buildings','havuz',11)) v(sec,k,l))
  select jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(
    data,
    '{crops}', (data->'crops') || (select jsonb_object_agg(k, (data->'crops'->k) || jsonb_build_object('lv',l)) from lv where sec='crops')),
    '{buildings}', (data->'buildings') || (select jsonb_object_agg(k, (data->'buildings'->k) || jsonb_build_object('lv',l)) from lv where sec='buildings')),
    '{buildings,firin,R_}', (select jsonb_agg(r || jsonb_build_object('lv', case r->>'o' when 'kek' then 10 else 6 end)) from jsonb_array_elements(data->'buildings'->'firin'->'R_') r)),
    '{buildings,mandira,R_}', (select jsonb_agg(r || jsonb_build_object('lv', case r->>'o' when 'peynir' then 13 else 12 end)) from jsonb_array_elements(data->'buildings'->'mandira'->'R_') r)),
    '{buildings,dokuma,R_}', (select jsonb_agg(r || jsonb_build_object('lv', case r->>'o' when 'kazak' then 20 else 18 end)) from jsonb_array_elements(data->'buildings'->'dokuma'->'R_') r)),
    '{kervan,lv}', '20'),
    '{economy,treeFrom}', '4'),
    '{path}', '{"30":{"n":"Co-op","d":"Arkadaşlarınla birlikte büyük siparişler","ic":"coop","soon":1},"40":{"n":"Birlikler","d":"Çiftçi birliği kur ya da birine katıl","ic":"birlik","soon":1}}')
    || jsonb_build_object('version', coalesce((data->>'version')::int,0) + 1)
  ), updated_at = now()
where id = 1;
