-- 082: Kümes ve ahır geri geliyor. Tavuk kümeste (en fazla 8), inek ahırda (en fazla 4) yaşar.
-- İçerideki hayvanın x/y'si yoktur, 'in' = evinin id'si (haritada yer tutmaz; oyunda evin çevresinde dolaşır, dokunulmaz).
-- Hayvan yem yemeden ürün vermez: evine yem verilir (her hayvan 1 yem), süre dolunca toplanır (her hayvan 1 ürün).
-- Yem: 1 buğday = 2 tavuk yemi ya da 1 inek yemi; çürümüş ekin = 1 yem (tarla boşalır).
-- Mevcut serbest tavuklar: boş yer bulunursa bedava kümes kurulup içine taşınır; yer yoksa alış fiyatı iade edilir.

-- 1) yapılandırma
update public.game_config set data = jsonb_set(jsonb_set(jsonb_set(jsonb_set(data,
  '{buildings}', (data->'buildings') || jsonb_build_object(
    'kumes', jsonb_build_object('n','Kümes','d','Tavukların evi: en fazla 8 tavuk. Tavuk yemi ver, yumurta topla','cat','bld','w',3,'h',3,'H',26,'R',16,'lv',3,'c',200,'max',2,'house','tavuk','cap',8,'yem','tavukyemi'),
    'ahir', jsonb_build_object('n','Ahır','d','İneklerin evi: en fazla 4 inek. İnek yemi ver, süt topla','cat','bld','w',3,'h',3,'H',30,'R',18,'lv',9,'c',500,'max',2,'house','inek','cap',4,'yem','inekyemi'),
    'tavuk', (data->'buildings'->'tavuk') || jsonb_build_object('home','kumes','max',16,'d','Kümeste yaşar. Tavuk yemi yiyince 2 saatte yumurta verir'),
    'inek', (data->'buildings'->'inek') || jsonb_build_object('home','ahir','max',8,'d','Ahırda yaşar. İnek yemi yiyince 2 saatte süt verir'))),
  '{economy,feedWheat}', '{"tavukyemi":2,"inekyemi":1}'::jsonb),
  '{economy,feedRot}', '1'::jsonb),
  '{order,buildings}', (select jsonb_agg(v) from jsonb_array_elements(data->'order'->'buildings') v where v #>> '{}' not in ('kumes','ahir')) || '["kumes","ahir"]'::jsonb)
  || jsonb_build_object('version', (data->>'version')::int + 1),
  updated_at = now()
where id = 1;

-- 2) act
do $m$
declare src text;
begin
  src := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  if (length(src) - length(replace(src, $q$      elsif k = 'buy' then$q$, ''))) / length($q$      elsif k = 'buy' then$q$) <> 1 then raise exception 'a1'; end if;
  src := replace(src, $q$      elsif k = 'buy' then$q$, $q$      elsif k = 'buy' and coalesce(cfg->'buildings'->(op->>'t')->>'home', '') <> '' then
        -- evde yaşayan hayvan (tavuk, inek): seçilen eve eklenir, haritada yer tutmaz
        b := cfg->'buildings'->(op->>'t');
        if coalesce((b->>'lv')::int, 1) > (s->>'lv')::int then raise exception 'seviye'; end if;
        i := public.bv_obj(s, (op->>'in')::int);
        if i is null or s->'objs'->i->>'t' <> b->>'home' then raise exception 'ev_yok'; end if;
        x := (s->'objs'->i->>'id')::int;
        if (select count(*) from jsonb_array_elements(s->'objs') e2 where e2->>'in' = x::text) >= coalesce((cfg->'buildings'->(b->>'home')->>'cap')::int, 8) then raise exception 'ev_dolu'; end if;
        if (select count(*) from jsonb_array_elements(s->'objs') e2 where e2->>'t' = op->>'t') >= coalesce((b->>'max')::int, 99) then raise exception 'sinir'; end if;
        cost := (b->>'c')::int;
        if (s->>'coins')::bigint < cost then raise exception 'altin'; end if;
        s := jsonb_set(s, '{objs}', (s->'objs') || jsonb_build_array(jsonb_build_object('id', (s->>'nid')::int, 't', op->>'t', 'in', x)));
        s := jsonb_set(s, '{nid}', to_jsonb((s->>'nid')::int + 1));
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint - cost));
        s := public.bv_addxp(s, cfg, coalesce((b->>'xp')::int, 0));

      elsif k = 'feed' then
        i := public.bv_obj(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i; b := cfg->'buildings'->(o->>'t');
        if b->>'house' is null then raise exception 'gecersiz'; end if;
        if o ? 'fd' then raise exception 'dolu'; end if;
        x := (o->>'id')::int;
        n := (select count(*) from jsonb_array_elements(s->'objs') e2 where e2->>'in' = x::text);
        if n = 0 then raise exception 'bos'; end if;
        got := least(n, coalesce((s->'inv'->>(b->>'yem'))::int, 0));
        if got = 0 then raise exception 'yem_yok'; end if;
        s := public.bv_give(s, b->>'yem', -got);
        e := cfg->'buildings'->(b->>'house');
        s := jsonb_set(s, array['objs', i::text], o || jsonb_build_object('fd', jsonb_build_object('q', got, 'end', nowms + (e->>'ft')::bigint * 1000)));

      elsif k = 'hpick' then
        i := public.bv_obj(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i; b := cfg->'buildings'->(o->>'t');
        if b->>'house' is null or not (o ? 'fd') then raise exception 'gecersiz'; end if;
        if (o->'fd'->>'end')::bigint > nowms + 3000 then raise exception 'olmadi'; end if;
        e := cfg->'buildings'->(b->>'house'); n := (o->'fd'->>'q')::int;
        if public.bv_invtotal(s) + n > coalesce((s->>'cap')::int, 50) then raise exception 'ambar'; end if;
        s := public.bv_give(s, e->>'fruit', n);
        s := public.bv_stat(s, 'p_' || (e->>'fruit'), n);
        perform public.tr_add(uid, 'hasat', e->>'fruit', n, n * coalesce((cfg->'items'->(e->>'fruit')->>'p')::numeric, 0));
        x := public.bl_add(uid, e->>'fruit', n);
        if x > 0 then s := public.bv_stat(s, 'birlik_hasat', x); end if;
        s := public.bv_addxp(s, cfg, coalesce((e->>'fxp')::int, 0) * n);
        nprod := nprod + n;
        s := jsonb_set(s, array['objs', i::text], o - 'fd');

      elsif k = 'yemyap' then
        if not exists (select 1 from jsonb_each(cfg->'buildings') h where h.value->>'yem' = op->>'to') then raise exception 'gecersiz'; end if;
        n := greatest(1, least(coalesce((op->>'q')::int, 1), 100));
        if coalesce((s->'inv'->>'bugday')::int, 0) < n then raise exception 'yok'; end if;
        got := n * coalesce((cfg->'economy'->'feedWheat'->>(op->>'to'))::int, 1);
        if public.bv_invtotal(s) - n + got > coalesce((s->>'cap')::int, 50) then raise exception 'ambar'; end if;
        s := public.bv_give(s, 'bugday', -n);
        s := public.bv_give(s, op->>'to', got);

      elsif k = 'rotyem' then
        if not exists (select 1 from jsonb_each(cfg->'buildings') h where h.value->>'yem' = op->>'to') then raise exception 'gecersiz'; end if;
        i := public.bv_field(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i; cr := cfg->'crops'->(o->>'crop');
        if cr is null then raise exception 'bos'; end if;
        grow := (cr->>'t')::bigint * 1000; rot := coalesce((cr->>'rot')::bigint, (cr->>'t')::bigint) * 1000;
        if o->>'rv' is not null or nowms - (o->>'pt')::bigint < grow + rot - 3000 then raise exception 'curumedi'; end if;
        got := coalesce((cfg->'economy'->>'feedRot')::int, 1);
        if public.bv_invtotal(s) + got > coalesce((s->>'cap')::int, 50) then raise exception 'ambar'; end if;
        s := jsonb_set(s, array['objs', i::text], (o - 'pt' - 'b' - 'rv') || jsonb_build_object('crop', null));
        s := public.bv_give(s, op->>'to', got);

      elsif k = 'buy' then$q$);
  -- evdeki hayvan haritaya taşınamaz
  if (length(src) - length(replace(src, $q$        if (cfg->'buildings'->(o->>'t')->>'wild') is not null then raise exception 'gecersiz'; end if;$q$, ''))) / length($q$        if (cfg->'buildings'->(o->>'t')->>'wild') is not null then raise exception 'gecersiz'; end if;$q$) <> 1 then raise exception 'a2'; end if;
  src := replace(src, $q$        if (cfg->'buildings'->(o->>'t')->>'wild') is not null then raise exception 'gecersiz'; end if;$q$, $q$        if (cfg->'buildings'->(o->>'t')->>'wild') is not null or o ? 'in' then raise exception 'gecersiz'; end if;$q$);
  execute src;
end $m$;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;

-- 3) serbest tavukları kümese taşı
do $m$
declare r record; s jsonb; cfg jsonb; chick jsonb; n int; need int; placed int; hx int; hy int; hid int; refund bigint; k int; ids int[];
begin
  select data into cfg from public.game_config where id = 1;
  perform set_config('bv.rpc', '1', true);
  for r in select id, data from public.saves where data->'objs' @? '$[*] ? (@.t == "tavuk" && !exists(@.in))' for update loop
    s := r.data;
    select jsonb_agg(e) into chick from jsonb_array_elements(s->'objs') e where e->>'t' = 'tavuk' and not (e ? 'in');
    n := jsonb_array_length(chick);
    s := jsonb_set(s, '{objs}', coalesce((select jsonb_agg(e) from jsonb_array_elements(s->'objs') e where not (e->>'t' = 'tavuk' and not (e ? 'in'))), '[]'));
    need := least(2, (n + 7) / 8); placed := 0; ids := '{}';
    <<ara>>
    for hy in 0..60 loop
      for hx in 0..60 loop
        exit ara when placed >= need;
        if public.bv_canplace(s, cfg, 'kumes', hx, hy, null, 0) then
          hid := (s->>'nid')::int;
          s := jsonb_set(s, '{objs}', (s->'objs') || jsonb_build_array(jsonb_build_object('id', hid, 't', 'kumes', 'x', hx, 'y', hy)));
          s := jsonb_set(s, '{nid}', to_jsonb(hid + 1));
          ids := ids || hid; placed := placed + 1;
        end if;
      end loop;
    end loop;
    refund := 0;
    for k in 0..n - 1 loop
      if k / 8 < placed then
        s := jsonb_set(s, '{objs}', (s->'objs') || jsonb_build_array(jsonb_build_object('id', (chick->k->>'id')::int, 't', 'tavuk', 'in', ids[k / 8 + 1])));
      else
        refund := refund + (cfg->'buildings'->'tavuk'->>'c')::int;
      end if;
    end loop;
    if refund > 0 then s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + refund)); end if;
    update public.saves set data = s, updated_at = now() where id = r.id;
    raise notice 'oyuncu % : % tavuk, % kümes, iade %', r.id, n, placed, refund;
  end loop;
  perform set_config('bv.rpc', '', true);
end $m$;
