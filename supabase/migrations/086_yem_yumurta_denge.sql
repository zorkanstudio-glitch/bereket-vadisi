-- 086: Hayvan ekonomisi dengesi.
-- Yem: 1 buğday = 3 tavuk yemi (önce 2), 2 inek yemi (önce 1).
-- Yumurta: değer 25 -> 35, pazar tabanı 4 -> 6. Yumurtalı tariflerin tabanı girdileri kadar artar (mısır ekmeği 21 -> 25, kek 48 -> 52).
update public.game_config set data = jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(data,
  '{buildings,kumes,R_,0,q}', '3'),
  '{buildings,ahir,R_,0,q}', '2'),
  '{economy,feedWheat}', '{"tavukyemi":3,"inekyemi":2}'),
  '{items,yumurta,p}', '35'),
  '{market,floor,yumurta}', '6'),
  '{market,floor,misirekmegi}', '25'),
  '{market,floor,kek}', '52')
  || jsonb_build_object('version', (data->>'version')::int + 1), updated_at = now()
where id = 1;
