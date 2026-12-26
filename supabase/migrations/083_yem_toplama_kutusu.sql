-- 083: Yem kutusu ve toplama kutusu. Her hayvanın bir gözü var: yem tek tek konur (afeed), ürün tek tek alınır (apick).
-- Hayvanın 'fe' alanı = yemi bitirip ürün vereceği an. fe yoksa aç; fe geçtiyse ürünü toplama kutusunda bekler, alınana kadar yeniden yem yemez.
-- Yem üretimi binada: kümes buğdaydan tavuk yemi, ahır inek yemi üretir (fırın gibi 3 sıra; make/collect).
-- Eski toplu işlemler (feed, yemyap) kapandı.

update public.game_config set data = jsonb_set(jsonb_set(data,
  '{buildings,kumes}', (data->'buildings'->'kumes') || jsonb_build_object('d','Tavukların evi: en fazla 8 tavuk. Buğdaydan tavuk yemi üretir','R_','[{"o":"tavukyemi","q":2,"i":{"bugday":1},"t":120,"lv":3,"xp":1}]'::jsonb)),
  '{buildings,ahir}', (data->'buildings'->'ahir') || jsonb_build_object('d','İneklerin evi: en fazla 4 inek. Buğdaydan inek yemi üretir','R_','[{"o":"inekyemi","q":1,"i":{"bugday":1},"t":180,"lv":9,"xp":1}]'::jsonb))
  || jsonb_build_object('version', (data->>'version')::int + 1),
  updated_at = now()
where id = 1;

do $m$
declare src text;
begin
  src := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  if (length(src) - length(replace(src, $q$      elsif k = 'feed' then$q$, ''))) / length($q$      elsif k = 'feed' then$q$) <> 1 then raise exception 'b1'; end if;
  if (length(src) - length(replace(src, $q$      elsif k = 'yemyap' then$q$, ''))) / length($q$      elsif k = 'yemyap' then$q$) <> 1 then raise exception 'b2'; end if;
  src := replace(src, $q$      elsif k = 'yemyap' then$q$, $q$      elsif k = 'yemyap_kapali' then$q$);
  src := replace(src, $q$      elsif k = 'feed' then$q$, $q$      elsif k = 'afeed' then
        i := public.bv_obj(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i; b := cfg->'buildings'->(o->>'t');
        if o->>'in' is null or b->>'home' is null then raise exception 'gecersiz'; end if;
        if o ? 'fe' then raise exception 'dolu'; end if;
        e := cfg->'buildings'->(b->>'home');
        if coalesce((s->'inv'->>(e->>'yem'))::int, 0) < 1 then raise exception 'yem_yok'; end if;
        s := public.bv_give(s, e->>'yem', -1);
        s := jsonb_set(s, array['objs', i::text], o || jsonb_build_object('fe', nowms + (b->>'ft')::bigint * 1000));

      elsif k = 'apick' then
        i := public.bv_obj(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i; b := cfg->'buildings'->(o->>'t');
        if o->>'in' is null or b->>'home' is null or not (o ? 'fe') then raise exception 'gecersiz'; end if;
        if (o->>'fe')::bigint > nowms + 3000 then raise exception 'olmadi'; end if;
        n := coalesce((b->>'fq')::int, 1);
        if public.bv_invtotal(s) + n > coalesce((s->>'cap')::int, 50) then raise exception 'ambar'; end if;
        s := public.bv_give(s, b->>'fruit', n);
        s := public.bv_stat(s, 'p_' || (b->>'fruit'), n);
        perform public.tr_add(uid, 'hasat', b->>'fruit', n, n * coalesce((cfg->'items'->(b->>'fruit')->>'p')::numeric, 0));
        x := public.bl_add(uid, b->>'fruit', n);
        if x > 0 then s := public.bv_stat(s, 'birlik_hasat', x); end if;
        s := public.bv_addxp(s, cfg, coalesce((b->>'fxp')::int, 0));
        nprod := nprod + n;
        s := jsonb_set(s, array['objs', i::text], o - 'fe');

      elsif k = 'feed_kapali' then$q$);
  execute src;
end $m$;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;

-- mevcut kümes/ahırlara üretim sırası
do $m$
declare r record;
begin
  perform set_config('bv.rpc', '1', true);
  for r in select id, data from public.saves where data->'objs' @? '$[*] ? (@.t == "kumes" || @.t == "ahir")' for update loop
    update public.saves set data = jsonb_set(r.data, '{objs}', (select jsonb_agg(case when e->>'t' in ('kumes','ahir') then (e - 'fd') || jsonb_build_object('jobs', coalesce(e->'jobs','[]'::jsonb), 'done', coalesce(e->'done','[]'::jsonb)) else e end) from jsonb_array_elements(r.data->'objs') e)), updated_at = now()
    where id = r.id;
  end loop;
  perform set_config('bv.rpc', '', true);
end $m$;
