-- 069: Koleksiyonlar.
-- Yönetici (site/admin › Koleksiyonlar) game_config.kol bölümünden aktif koleksiyonu seçer.
-- Her koleksiyonun 9 parçası vardır; parçalar aktif koleksiyonun "kaynak" listesindeki etkinlik nesnelerinden çıkar:
--   * ürün veren etkinlik hayvanı/ağacı: ürünü toplarken (act 'pick') sansHasat olasılıkla,
--   * süs: cdH saatte bir dokunup aranır (act 'kolara'), sans olasılıkla.
-- Parça yalnızca eksiklerden seçilir (kopya çıkmaz). 3., 6. ve 9. parçada sırayla altın, XP (DP) ve BV verilir.
-- Oyuncu durumu: saves.data.kol = { <koleksiyon id>: { p: [parça sıraları], o: verilen ödül sayısı } }.

update public.game_config g set data = g.data
  || jsonb_build_object('kol', jsonb_build_object(
       'aktif', 'cikolata', 'sans', 0.5, 'sansHasat', 0.25, 'cdH', 12,
       'liste', jsonb_build_array(jsonb_build_object(
         'id', 'cikolata', 'n', 'Çikolata Koleksiyonu',
         'kaynak', jsonb_build_array('heykel', 'cik_selale', 'inek_cil', 'inek_cik'),
         'parca', jsonb_build_array('Kakao çekirdeği', 'Kakao meyvesi', 'Çikolata tableti', 'Çikolatalı kurabiye', 'Pralin',
                                    'Sıcak çikolata', 'Çikolata kalıbı', 'Trüf', 'Çikolata kutusu'),
         'odul', jsonb_build_object('c', 1000, 'xp', 150, 'bv', 5)))))
  || jsonb_build_object('version', (g.data->>'version')::int + 1)
where id = 1 and not (g.data ? 'kol');

create or replace function public.kol_drop(s jsonb, cfg jsonb, t text, p numeric)
returns jsonb language plpgsql set search_path to '' as $$
declare K jsonb := cfg->'kol'; C jsonb; st jsonb; miss int[]; pk int; cnt int; n int; given int; r jsonb; od jsonb;
begin
  if K is null or coalesce(K->>'aktif', '') = '' then return jsonb_build_object('s', s); end if;
  select e into C from jsonb_array_elements(coalesce(K->'liste', '[]')) e where e->>'id' = K->>'aktif' limit 1;
  if C is null or not (coalesce(C->'kaynak', '[]') ? t) then return jsonb_build_object('s', s); end if;
  st := public.bv_jobj(public.bv_jobj(s->'kol')->(C->>'id'));
  n := least(jsonb_array_length(coalesce(C->'parca', '[]')), 9);
  select array_agg(i) into miss from generate_series(0, n - 1) i where not (coalesce(st->'p', '[]') @> to_jsonb(i));
  if miss is null then return jsonb_build_object('s', s, 'r', jsonb_build_object('k', 'kolt')); end if;
  if random() >= p then return jsonb_build_object('s', s, 'r', jsonb_build_object('k', 'kol0')); end if;
  pk := miss[1 + floor(random() * array_length(miss, 1))::int];
  st := st || jsonb_build_object('p', coalesce(st->'p', '[]') || to_jsonb(pk));
  cnt := jsonb_array_length(st->'p'); given := coalesce((st->>'o')::int, 0); od := public.bv_jobj(C->'odul');
  r := jsonb_build_object('k', 'kol', 'id', C->>'id', 'p', pk, 'n', cnt);
  while given < least(3, cnt / 3) loop
    given := given + 1;
    if given = 1 then
      s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + coalesce((od->>'c')::int, 0))); r := r || jsonb_build_object('c', coalesce((od->>'c')::int, 0));
    elsif given = 2 then
      s := public.bv_addxp(s, cfg, coalesce((od->>'xp')::int, 0)); r := r || jsonb_build_object('xp', coalesce((od->>'xp')::int, 0));
    else
      s := jsonb_set(s, '{bv}', to_jsonb(coalesce((s->>'bv')::int, 0) + coalesce((od->>'bv')::int, 0))); r := r || jsonb_build_object('bv', coalesce((od->>'bv')::int, 0));
    end if;
  end loop;
  st := st || jsonb_build_object('o', given);
  s := jsonb_set(s, '{kol}', public.bv_jobj(s->'kol') || jsonb_build_object(C->>'id', st));
  if cnt >= n then s := public.bv_stat(s, 'koleksiyon', 1); end if;
  return jsonb_build_object('s', s, 'r', r);
end $$;
revoke execute on function public.kol_drop(jsonb, jsonb, text, numeric) from public, anon, authenticated;

-- saves_guard: istemci kol alanını değiştiremez.
do $$ declare d text := pg_get_functiondef('public.saves_guard()'::regprocedure);
  a text := '''seeds'', public.bv_jobj(old.data->''seeds''));';
begin
  if position('''kol''' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'guard_desen'; end if;
  execute replace(d, a, '''seeds'', public.bv_jobj(old.data->''seeds''), ''kol'', public.bv_jobj(old.data->''kol''));');
end $$;

-- act: pick kancası, kolara işlemi, dönüşte kol.
do $$ declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := 's := public.bv_addxp(s, cfg, coalesce((b->>''fxp'')::int, 0));
        nprod := nprod + 1;';
  a2 text := '      else
        raise exception ''islem'';';
  a3 text := '''seeds'', public.bv_jobj(s->''seeds''), ''rej'', rej);';
begin
  if position('kol_drop' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'act_desen1'; end if;
  if (length(d) - length(replace(d, a2, ''))) / length(a2) <> 1 then raise exception 'act_desen2'; end if;
  if (length(d) - length(replace(d, a3, ''))) / length(a3) <> 1 then raise exception 'act_desen3'; end if;
  d := replace(d, a1, a1 || '
        tmp := public.kol_drop(s, cfg, o->>''t'', coalesce((cfg->''kol''->>''sansHasat'')::numeric, 0.25));
        s := tmp->''s''; if tmp ? ''r'' and tmp->''r''->>''k'' = ''kol'' then gres := gres || jsonb_build_array(tmp->''r''); end if;');
  d := replace(d, a2, '      elsif k = ''kolara'' then
        i := public.bv_obj(s, (op->>''id'')::int);
        if i is null then raise exception ''gecersiz''; end if;
        o := s->''objs''->i; b := cfg->''buildings''->(o->>''t'');
        if b->>''cat'' is distinct from ''ev'' or b->>''fruit'' is not null then raise exception ''gecersiz''; end if;
        if not exists (select 1 from jsonb_array_elements(coalesce(cfg->''kol''->''liste'', ''[]'')) e2
                       where e2->>''id'' = cfg->''kol''->>''aktif'' and coalesce(e2->''kaynak'', ''[]'') ? (o->>''t'')) then raise exception ''kol_yok''; end if;
        if nowms - coalesce((o->>''kt'')::bigint, 0) < coalesce((cfg->''kol''->>''cdH'')::numeric, 12) * 3600000 - 3000 then raise exception ''olmadi''; end if;
        s := jsonb_set(s, array[''objs'', i::text], o || jsonb_build_object(''kt'', nowms));
        tmp := public.kol_drop(s, cfg, o->>''t'', coalesce((cfg->''kol''->>''sans'')::numeric, 0.5));
        s := tmp->''s''; gres := gres || jsonb_build_array(coalesce(tmp->''r'', jsonb_build_object(''k'', ''kol0'')));
' || a2);
  d := replace(d, a3, '''seeds'', public.bv_jobj(s->''seeds''), ''kol'', public.bv_jobj(s->''kol''), ''rej'', rej);');
  execute d;
end $$;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
