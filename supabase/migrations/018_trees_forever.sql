-- Meyve ağaçları kalıcı: ömür ve çürüme yok. Olgunlaşan meyve toplanana kadar ağaçta bekler.
-- Toplam ağaç hakkı seviyeye bağlı: 5. seviyede 1, 6'da 2, 7'de 3 ... (economy.treeFrom = 5; hak = seviye - treeFrom + 1).
-- Süs ağacı (agac) kaldırıldı: marketten çıkar, yeni çiftlikte yok, var olanlar silinir ve yarı fiyatı (15) iade edilir.

-- 1) Oyun verisi: ağaçlarda tür başına sınır yok (toplam hak var), süs ağacı satılmaz.
update public.game_config set data = (
  select jsonb_set(jsonb_set(d, '{economy,treeFrom}', '5'), '{buildings}',
    (select jsonb_object_agg(k, case when v->>'cat' = 'tree' then v - 'max' - 'fr' when k = 'agac' then v - 'cat' else v end)
       from jsonb_each(d->'buildings') x(k, v)))
  from (select data d) t),
  doc = doc || jsonb_build_object('agaclar', 'Meyve ağaçları (cat tree): fruit: verdiği meyve, ft: meyve süresi (sn), fxp: toplama XP, xp: satın alma XP, cc/fc: yaprak ve meyve rengi. Ağaç ömür boyu kalır, meyve çürümez: olgunlaşınca toplanana kadar bekler (nesnede pt: meyvenin başladığı an; toplayınca act pick pt''yi yeniler). Toplam ağaç hakkı = seviye - economy.treeFrom + 1.'::text)
where id = 1;

-- 2) act: toplamda çürüme denetimi yok, tclean kaldırıldı, satın almada toplam ağaç hakkı.
do $mig$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  pairs text[][] := array[
    [$a$      elsif k = 'pick' or k = 'tclean' then$a$, $a$      elsif k = 'pick' then$a$],
    [$a$        if k = 'pick' then
          if nowms - (o->>'pt')::bigint < grow - 3000 then raise exception 'olmadi'; end if;
          if nowms - (o->>'pt')::bigint >= grow + rot + 3000 then raise exception 'curudu'; end if;
          n := coalesce((b->>'fq')::int, 1);
          if public.bv_invtotal(s) + n > coalesce((s->>'cap')::int, 50) then raise exception 'ambar'; end if;
          s := public.bv_give(s, b->>'fruit', n);
          s := public.bv_addxp(s, cfg, coalesce((b->>'fxp')::int, 0));
          nprod := nprod + 1;
        elsif nowms - (o->>'pt')::bigint < grow + rot - 3000 then raise exception 'curumedi';
        end if;$a$,
     $a$        if nowms - (o->>'pt')::bigint < grow - 3000 then raise exception 'olmadi'; end if;
        n := coalesce((b->>'fq')::int, 1);
        if public.bv_invtotal(s) + n > coalesce((s->>'cap')::int, 50) then raise exception 'ambar'; end if;
        s := public.bv_give(s, b->>'fruit', n);
        s := public.bv_addxp(s, cfg, coalesce((b->>'fxp')::int, 0));
        nprod := nprod + 1;$a$],
    [$a$        if n >= lim then raise exception 'sinir'; end if;$a$,
     $a$        if b->>'cat' = 'tree' then
          n := (select count(*) from jsonb_array_elements(s->'objs') e2 where cfg->'buildings'->(e2->>'t')->>'cat' = 'tree');
          lim := greatest(0, (s->>'lv')::int - coalesce((cfg->'economy'->>'treeFrom')::int, 5) + 1);
        end if;
        if n >= lim then raise exception 'sinir'; end if;$a$]];
  k int;
begin
  for k in 1 .. array_length(pairs, 1) loop
    if (length(d) - length(replace(d, pairs[k][1], ''))) / length(pairs[k][1]) <> 1 then
      raise exception 'act yaması % tutmadı', k;
    end if;
    d := replace(d, pairs[k][1], pairs[k][2]);
  end loop;
  execute d;
end $mig$;

-- 3) Canlandırma yalnızca ekinler için (ağaç meyvesi çürümez).
do $mig$
declare d text := pg_get_functiondef('public.revives_guard()'::regprocedure);
  a text := $a$    cr := cfg->'buildings'->(o->>'t');
    if cr->>'fruit' is null then raise exception 'curumemis' using errcode = 'P0001'; end if;
    grow := (cr->>'ft')::bigint * 1000; rot := coalesce((cr->>'fr')::bigint, (cr->>'ft')::bigint) * 1000;$a$;
begin
  if position(a in d) = 0 then raise exception 'revives_guard yaması tutmadı'; end if;
  execute replace(d, a, $a$    raise exception 'curumemis' using errcode = 'P0001';$a$);
end $mig$;

-- 4) Yeni çiftlikte süs ağacı yok.
do $mig$
declare d text := pg_get_functiondef('public.bv_newfarm(jsonb, bigint)'::regprocedure); n text;
begin
  n := regexp_replace(d, $r$,\s*jsonb_build_object\('id', nid \+ 2, 't', 'agac', 'x', 13, 'y', 17\)\);\s*nid := nid \+ 3;$r$, $a$);
  nid := nid + 2;$a$);
  if n = d then raise exception 'bv_newfarm yaması tutmadı'; end if;
  execute n;
end $mig$;

-- 5) Var olan süs ağaçları silinir, her biri için 15 altın iade.
select set_config('bv.rpc', '1', true);
update public.saves s set data = jsonb_set(jsonb_set(s.data,
    '{objs}', coalesce((select jsonb_agg(o order by ord) from jsonb_array_elements(s.data->'objs') with ordinality e(o, ord) where o->>'t' <> 'agac'), '[]')),
    '{coins}', to_jsonb((s.data->>'coins')::bigint + 15 * (select count(*) from jsonb_array_elements(s.data->'objs') o where o->>'t' = 'agac'))),
  updated_at = now()
where exists (select 1 from jsonb_array_elements(s.data->'objs') o where o->>'t' = 'agac');
select set_config('bv.rpc', '', true);
