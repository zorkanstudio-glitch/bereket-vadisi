-- 071: Koleksiyon parçası = etkinlik nesnesi. Oyuncu nesneyi elde etmişse (çiftlikte ya da kutusunda) çıkartması albüme eklenir.
-- Şans, arama (kolara) ve hasat kancası kaldırıldı. Her act sonunda kol_sync sahipliği tarar (geriye dönük de çalışır).
-- Ödül: parça sayısının üçte biri, üçte ikisi ve tamamında sırayla altın, XP, BV (9 parçada 3/6/9).
-- saves.data.kol = { <koleksiyon id>: { p: [nesne anahtarları], o: verilen ödül sayısı } }.

update public.game_config g set data = jsonb_set(g.data, '{kol}', jsonb_build_object(
    'aktif', 'cikolata',
    'liste', jsonb_build_array(jsonb_build_object(
      'id', 'cikolata', 'n', 'Çikolata Koleksiyonu', 'bitis', '2027-01-15',
      'parca', jsonb_build_array('heykel', 'cik_selale', 'inek_cil', 'inek_cik'),
      'odul', jsonb_build_object('c', 1000, 'xp', 150, 'bv', 5)))))
  || jsonb_build_object('version', (g.data->>'version')::int + 1)
where id = 1 and g.data->'kol' ? 'sans';

create or replace function public.kol_sync(s jsonb, cfg jsonb)
returns jsonb language plpgsql set search_path to '' as $$
declare K jsonb := cfg->'kol'; C jsonb; st jsonb; P jsonb; prev jsonb; np jsonb := '[]'; nw text[] := '{}'; t text;
  n int; cnt int; given int; th int[]; od jsonb; r jsonb := '[]'; last jsonb; i int;
begin
  if K is null or coalesce(K->>'aktif', '') = '' then return jsonb_build_object('s', s); end if;
  select e into C from jsonb_array_elements(coalesce(K->'liste', '[]')) e where e->>'id' = K->>'aktif' limit 1;
  if C is null then return jsonb_build_object('s', s); end if;
  if coalesce(C->>'bitis', '') <> '' and public.today_tr() > (C->>'bitis')::date then return jsonb_build_object('s', s); end if;
  P := coalesce(C->'parca', '[]'); n := jsonb_array_length(P);
  if n = 0 then return jsonb_build_object('s', s); end if;
  st := public.bv_jobj(public.bv_jobj(s->'kol')->(C->>'id'));
  prev := coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(st->'p', '[]')) x where jsonb_typeof(x) = 'string'), '[]');
  for t in select jsonb_array_elements_text(P) loop
    if prev ? t then np := np || to_jsonb(t);
    elsif coalesce((public.bv_jobj(s->'box')->>t)::int, 0) > 0
       or exists (select 1 from jsonb_array_elements(coalesce(s->'objs', '[]')) o where o->>'t' = t) then
      np := np || to_jsonb(t); nw := nw || t;
    end if;
  end loop;
  if cardinality(nw) = 0 then return jsonb_build_object('s', s); end if;
  cnt := jsonb_array_length(np); given := coalesce((st->>'o')::int, 0); od := public.bv_jobj(C->'odul');
  th := array[ceil(n / 3.0)::int, ceil(n * 2 / 3.0)::int, n];
  last := '{}';
  while given < 3 and cnt >= th[given + 1] loop
    given := given + 1;
    if given = 1 then
      s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + coalesce((od->>'c')::int, 0))); last := last || jsonb_build_object('c', coalesce((od->>'c')::int, 0));
    elsif given = 2 then
      s := public.bv_addxp(s, cfg, coalesce((od->>'xp')::int, 0)); last := last || jsonb_build_object('xp', coalesce((od->>'xp')::int, 0));
    else
      s := jsonb_set(s, '{bv}', to_jsonb(coalesce((s->>'bv')::int, 0) + coalesce((od->>'bv')::int, 0))); last := last || jsonb_build_object('bv', coalesce((od->>'bv')::int, 0));
    end if;
  end loop;
  for i in 1..cardinality(nw) loop
    r := r || jsonb_build_array(jsonb_build_object('k', 'kol', 'id', C->>'id', 't', nw[i], 'n', cnt, 'N', n)
           || case when i = cardinality(nw) then last else '{}' end);
  end loop;
  s := jsonb_set(s, '{kol}', public.bv_jobj(s->'kol') || jsonb_build_object(C->>'id', jsonb_build_object('p', np, 'o', given)));
  if cnt >= n then s := public.bv_stat(s, 'koleksiyon', 1); end if;
  return jsonb_build_object('s', s, 'r', r);
end $$;
revoke execute on function public.kol_sync(jsonb, jsonb) from public, anon, authenticated;

do $$ declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure); a int; b int;
  h1 text := '
        tmp := public.kol_drop(s, cfg, o->>''t'', coalesce((cfg->''kol''->>''sansHasat'')::numeric, 0.25));
        s := tmp->''s''; if tmp ? ''r'' and tmp->''r''->>''k'' = ''kol'' then gres := gres || jsonb_build_array(tmp->''r''); end if;';
  u text := '  update public.saves set data = s, updated_at = now() where id = uid;';
begin
  if position('kol_sync' in d) > 0 then return; end if;
  if position(h1 in d) = 0 then raise exception 'act_h1'; end if;
  d := replace(d, h1, '');
  a := position('      elsif k = ''kolara'' then' in d);
  b := position('      else
        raise exception ''islem'';' in d);
  if a = 0 or b <= a then raise exception 'act_kolara'; end if;
  d := left(d, a - 1) || substr(d, b);
  if (length(d) - length(replace(d, u, ''))) / length(u) <> 1 then raise exception 'act_update'; end if;
  d := replace(d, u, '  tmp := public.kol_sync(s, cfg); s := tmp->''s''; gres := gres || coalesce(tmp->''r'', ''[]'');
' || u);
  execute d;
end $$;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
drop function if exists public.kol_drop(jsonb, jsonb, text, numeric);
