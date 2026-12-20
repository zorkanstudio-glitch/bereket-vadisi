-- 072: Çikolata etkinliğine 5 yeni nesne; koleksiyon albümü 9 çıkartma.
-- Şans kutusu: yeni süsler heykele yakın oranlarla, kuzu ineklerdeki gibi nadir; altın/ekin payı 835 → 727 (toplam 1000).
-- Yeni paketler: Şeker bahçesi (ağaç + fener + fincan, 30 BV), Kakao kuzusu paketi (kuzu + kulübe, 60 BV).
update public.game_config g set data = g.data
  || jsonb_build_object('buildings', g.data->'buildings'
       || jsonb_build_object(
         'kuzu_cik',   jsonb_build_object('n','Kakao kuzusu','d','Çok nadir! 4 saatte bir yün verir','cat','ev','w',1,'h',1,'H',40,'c',0,'xp',0,'pet',1,'fruit','yun','ft',14400,'fq',1,'fxp',3),
         'cik_kulube', jsonb_build_object('n','Çikolata kulübesi','d','Etkinlik süsü','cat','ev','w',2,'h',2,'H',70,'c',0,'xp',0),
         'cik_agac',   jsonb_build_object('n','Şekerleme ağacı','d','Etkinlik süsü','cat','ev','w',1,'h',1,'H',60,'c',0,'xp',0),
         'cik_fincan', jsonb_build_object('n','Dev sıcak çikolata','d','Etkinlik süsü','cat','ev','w',1,'h',1,'H',44,'c',0,'xp',0),
         'cik_fener',  jsonb_build_object('n','Lolipop feneri','d','Etkinlik süsü','cat','ev','w',1,'h',1,'H',56,'c',0,'xp',0)))
  || jsonb_build_object('event', g.data->'event'
       || jsonb_build_object('pool', jsonb_build_array(
            jsonb_build_object('k','std','w',727), jsonb_build_object('w',80,'bv',1),
            jsonb_build_object('t','heykel','w',50), jsonb_build_object('t','cik_fener','w',35), jsonb_build_object('t','cik_fincan','w',30),
            jsonb_build_object('t','cik_selale','w',30), jsonb_build_object('t','cik_agac','w',25), jsonb_build_object('t','cik_kulube','w',15),
            jsonb_build_object('t','inek_cil','w',3), jsonb_build_object('t','kuzu_cik','w',3), jsonb_build_object('t','inek_cik','w',2)))
       || jsonb_build_object('packs', (g.data->'event'->'packs') || jsonb_build_array(
            jsonb_build_object('id','seker','n','Şeker bahçesi paketi','t',jsonb_build_object('cik_agac',1,'cik_fener',1,'cik_fincan',1),'bvc',30),
            jsonb_build_object('id','kuzu','n','Kakao kuzusu paketi','t',jsonb_build_object('kuzu_cik',1,'cik_kulube',1),'bvc',60))))
  || jsonb_build_object('kol', jsonb_set(g.data->'kol', '{liste}', (
       select jsonb_agg(case when e->>'id' = 'cikolata' then e || jsonb_build_object('parca', jsonb_build_array(
         'heykel','cik_fener','cik_fincan','cik_agac','cik_selale','cik_kulube','inek_cil','kuzu_cik','inek_cik')) else e end)
       from jsonb_array_elements(g.data->'kol'->'liste') e)))
  || jsonb_build_object('version', (g.data->>'version')::int + 1)
where id = 1 and not (g.data->'buildings' ? 'kuzu_cik');
