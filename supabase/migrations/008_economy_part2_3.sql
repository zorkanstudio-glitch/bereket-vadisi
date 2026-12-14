-- 008: Ekonomi 2. ve 3. parça. Çiftliğin yerleşimi de artık yalnızca veritabanında değişir.
-- Market alımları (tarla, bina, süs, çit), taşıma, silme iadeleri, arazi genişletme, ambar büyütme,
-- ağaç/kaya/çalı temizleme, bina üretim kuyruğu ve ürün toplama act() içinde hesaplanır.
-- Yeni çiftliği de sunucu kurar. Oyuncunun kaydettiği veride objs, fences, size, cap, ups, nid değiştirilemez.

-- ---------- yardımcılar ----------
create or replace function public.bv_owned(s jsonb, x int, y int) returns boolean language sql immutable set search_path = '' as $$
  select x >= (36 - (s->>'size')::int) / 2 and y >= (36 - (s->>'size')::int) / 2
     and x < (36 - (s->>'size')::int) / 2 + (s->>'size')::int and y < (36 - (s->>'size')::int) / 2 + (s->>'size')::int $$;

-- (x, y) karesini kaplayan nesnenin id'si (ignore hariç), yoksa null
create or replace function public.bv_occ(s jsonb, cfg jsonb, x int, y int, ignore int) returns int language sql immutable set search_path = '' as $$
  select (e->>'id')::int from jsonb_array_elements(coalesce(s->'objs', '[]')) e
  where coalesce((e->>'id')::int, -1) <> coalesce(ignore, -2)
    and x >= (e->>'x')::int and x < (e->>'x')::int + coalesce((cfg->'buildings'->(e->>'t')->>'w')::int, 1)
    and y >= (e->>'y')::int and y < (e->>'y')::int + coalesce((cfg->'buildings'->(e->>'t')->>'h')::int, 1)
  limit 1 $$;

-- oyundaki canPlace ile aynı: her kare arazide, boş, binanın içinden çit geçmiyor
create or replace function public.bv_canplace(s jsonb, cfg jsonb, t text, x int, y int, ignore int) returns boolean
  language plpgsql immutable set search_path = '' as $$
declare b jsonb := cfg->'buildings'->t; i int; j int; f jsonb := coalesce(s->'fences', '[]');
begin
  if b is null then return false; end if;
  for j in 0 .. coalesce((b->>'h')::int, 1) - 1 loop
    for i in 0 .. coalesce((b->>'w')::int, 1) - 1 loop
      if not public.bv_owned(s, x + i, y + j) then return false; end if;
      if public.bv_occ(s, cfg, x + i, y + j, ignore) is not null then return false; end if;
      if i > 0 and f ? ('b:' || (x + i) || ':' || (y + j)) then return false; end if;
      if j > 0 and f ? ('a:' || (x + i) || ':' || (y + j)) then return false; end if;
    end loop;
  end loop;
  return true;
end $$;

-- oyundaki edgeOK ile aynı: kenarın en az bir yanı arazide, iki yanı aynı nesne değil, orada çit yok
create or replace function public.bv_edgeok(s jsonb, cfg jsonb, k text) returns boolean language plpgsql immutable set search_path = '' as $$
declare p text[] := string_to_array(k, ':'); x int; y int; x1 int; y1 int; o1 int; o2 int;
begin
  if array_length(p, 1) <> 3 or p[1] not in ('a', 'b') or p[2] !~ '^-?[0-9]{1,3}$' or p[3] !~ '^-?[0-9]{1,3}$' then return false; end if;
  x := p[2]::int; y := p[3]::int;
  if p[1] = 'a' then x1 := x; y1 := y - 1; else x1 := x - 1; y1 := y; end if;
  if not (public.bv_owned(s, x1, y1) or public.bv_owned(s, x, y)) then return false; end if;
  o1 := public.bv_occ(s, cfg, x1, y1, null); o2 := public.bv_occ(s, cfg, x, y, null);
  if o1 is not null and o1 = o2 then return false; end if;
  return not (coalesce(s->'fences', '[]') ? k);
end $$;

create or replace function public.bv_obj(s jsonb, id int) returns int language sql immutable set search_path = '' as $$
  select (ord - 1)::int from jsonb_array_elements(coalesce(s->'objs', '[]')) with ordinality e(o, ord) where (o->>'id')::int = id limit 1 $$;

-- biten işleri "hazır" listesine taşır
create or replace function public.bv_tick(o jsonb, nowms bigint) returns jsonb language plpgsql immutable set search_path = '' as $$
declare jobs jsonb := coalesce(o->'jobs', '[]'); done jsonb := coalesce(o->'done', '[]'); j jsonb;
begin
  while jsonb_array_length(jobs) > 0 and (jobs->0->>'end')::bigint <= nowms loop
    j := jobs->0; jobs := jobs - 0;
    done := done || jsonb_build_array(jsonb_build_object('i', j->'o', 'q', j->'q', 'xp', j->'xp'));
  end loop;
  return o || jsonb_build_object('jobs', jobs, 'done', done);
end $$;

-- yeni çiftlik: oyundaki fresh() ile aynı yerleşim (sabit tohumlu rastgele sayı üreticisi)
create or replace function public.bv_newfarm(cfg jsonb, nowms bigint) returns jsonb language plpgsql immutable set search_path = '' as $$
declare s jsonb; objs jsonb := '[]'; nid int := 1; r bigint := 7; k int; i int; x int; y int; own boolean; v float8; t text;
begin
  objs := objs || jsonb_build_array(jsonb_build_object('id', 1, 't', 'ev', 'x', 14, 'y', 13), jsonb_build_object('id', 2, 't', 'ambar', 'x', 18, 'y', 13),
                                     jsonb_build_object('id', 3, 't', 'pano', 'x', 21, 'y', 14));
  nid := 4;
  for i in 0 .. 5 loop
    objs := objs || jsonb_build_array(jsonb_build_object('id', nid, 't', 'field', 'x', 14 + i % 3, 'y', 18 + i / 3, 'crop', 'bugday',
              'pt', nowms - (cfg->'crops'->'bugday'->>'t')::bigint * 1000 - (8 + i) * 1000));
    nid := nid + 1;
  end loop;
  objs := objs || jsonb_build_array(jsonb_build_object('id', nid, 't', 'cicek', 'x', 17, 'y', 17), jsonb_build_object('id', nid + 1, 't', 'cicek', 'x', 17, 'y', 16),
                                     jsonb_build_object('id', nid + 2, 't', 'agac', 'x', 13, 'y', 17));
  nid := nid + 3;
  s := jsonb_build_object('objs', objs, 'size', 20, 'fences', '[]'::jsonb);
  for k in 0 .. 259 loop
    r := (r * 16807) % 2147483647; x := floor((r::float8 / 2147483647) * 36)::int;
    r := (r * 16807) % 2147483647; y := floor((r::float8 / 2147483647) * 36)::int;
    if public.bv_occ(s, cfg, x, y, null) is not null then continue; end if;
    own := public.bv_owned(s, x, y);
    if own and not (x < 12 or x > 25 or y < 11 or y > 22) then continue; end if;
    if own then r := (r * 16807) % 2147483647; if r::float8 / 2147483647 < .7 then continue; end if; end if;
    r := (r * 16807) % 2147483647; v := r::float8 / 2147483647;
    t := case when v < .5 then 'wtree' when v < .75 then 'cali' else 'kaya' end;
    s := jsonb_set(s, '{objs}', (s->'objs') || jsonb_build_array(jsonb_build_object('id', nid, 't', t, 'x', x, 'y', y)));
    nid := nid + 1;
  end loop;
  return jsonb_build_object('objs', s->'objs', 'fences', '[]'::jsonb, 'nid', nid, 'size', 20,
    'cap', (cfg->'economy'->>'startCap')::int, 'ups', 0, 'coins', (cfg->'economy'->>'startCoins')::int, 'xp', 0, 'lv', 1,
    'inv', jsonb_build_object('bugday', 4));
end $$;

-- ---------- kayıt koruması: yerleşim ve ekonomi alanları yalnızca act() ile değişir ----------
create or replace function public.saves_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare cfg jsonb;
begin
  if current_setting('bv.rpc', true) = '1' then return new; end if;
  if tg_op = 'INSERT' then
    select data into cfg from public.game_config where id = 1;
    new.data := coalesce(new.data, '{}') || public.bv_newfarm(cfg, public.bv_now_ms());
    return new;
  end if;
  new.data := new.data || jsonb_build_object('coins', old.data->'coins', 'xp', old.data->'xp', 'lv', old.data->'lv',
    'inv', coalesce(old.data->'inv', '{}'), 'objs', coalesce(old.data->'objs', '[]'), 'fences', coalesce(old.data->'fences', '[]'),
    'size', old.data->'size', 'cap', old.data->'cap', 'ups', coalesce(old.data->'ups', '0'), 'nid', old.data->'nid');
  return new;
end $$;

-- ---------- act ----------
create or replace function public.act(ops jsonb) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); s jsonb; cfg jsonb; op jsonb; k text; i int; o jsonb; cr jsonb; b jsonb; rc jsonb; e jsonb;
  nowms bigint := public.bv_now_ms(); rej jsonb := '[]'; n int; nprod int := 0; tmp jsonb; grow bigint; rot bigint; L record; pay bigint; mk jsonb;
  cost bigint; lim int; x int; y int; st bigint; got int;
begin
  if uid is null then raise exception 'oturum' using errcode = 'P0001'; end if;
  if jsonb_typeof(ops) <> 'array' or jsonb_array_length(ops) > 200 then raise exception 'istek' using errcode = 'P0001'; end if;
  select data into cfg from public.game_config where id = 1;
  select data into s from public.saves where id = uid for update;
  if s is null then raise exception 'kayit_yok' using errcode = 'P0001'; end if;
  mk := cfg->'market';
  perform set_config('bv.rpc', '1', true);
  if s->'nid' is null then
    s := jsonb_set(s, '{nid}', to_jsonb(coalesce((select max((e2->>'id')::int) from jsonb_array_elements(s->'objs') e2), 0) + 1));
  end if;

  -- süresi dolan pazar ilanlarını tüccar alır (ilan fiyatından fazla ödemez)
  for L in select * from public.market_listings where seller = uid and status = 'open' and exp <= now() for update loop
    pay := least(L.price, greatest((mk->'floor'->>L.item)::bigint * L.q, round((cfg->'items'->L.item->>'p')::numeric * L.q * (mk->>'merchantPct')::int / 100)::bigint));
    s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + pay));
    update public.market_listings set status = 'merchant', paid = pay, done_at = now() where id = L.id;
  end loop;

  for op in select * from jsonb_array_elements(ops) loop
    k := op->>'op';
    begin
      if k = 'plant' then
        i := public.bv_field(s, (op->>'id')::int); cr := cfg->'crops'->(op->>'crop');
        if i is null or cr is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i;
        if o->>'crop' is not null then raise exception 'dolu'; end if;
        if (cr->>'lv')::int > (s->>'lv')::int then raise exception 'seviye'; end if;
        if (s->>'coins')::bigint < (cr->>'c')::int then raise exception 'altin'; end if;
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint - (cr->>'c')::int));
        s := jsonb_set(s, array['objs', i::text], o || jsonb_build_object('crop', op->>'crop', 'pt', nowms));

      elsif k = 'harvest' then
        i := public.bv_field(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i; cr := cfg->'crops'->(o->>'crop');
        if cr is null then raise exception 'bos'; end if;
        grow := (cr->>'t')::bigint * 1000; rot := coalesce((cr->>'rot')::bigint, (cr->>'t')::bigint) * 1000;
        if nowms - (o->>'pt')::bigint < grow - 3000 then raise exception 'olmadi'; end if;
        if nowms - (o->>'pt')::bigint >= grow + rot + 3000 then raise exception 'curudu'; end if;
        n := (cfg->'economy'->>'harvestYield')::int;
        if public.bv_invtotal(s) + n > coalesce((s->>'cap')::int, 50) then raise exception 'ambar'; end if;
        s := public.bv_give(s, o->>'crop', n);
        s := jsonb_set(s, array['objs', i::text], (o - 'crop' - 'pt') || jsonb_build_object('crop', null));
        s := public.bv_addxp(s, cfg, (cr->>'xp')::int);
        nprod := nprod + 1;

      -- ---------- 2. parça: market, arazi, yerleşim ----------
      elsif k = 'buy' then
        b := cfg->'buildings'->(op->>'t'); x := (op->>'x')::int; y := (op->>'y')::int;
        if b is null or coalesce(b->>'cat', '') not in ('farm', 'bld', 'dec') or op->>'t' = 'cit' or x is null or y is null then raise exception 'gecersiz'; end if;
        if coalesce((b->>'lv')::int, 1) > (s->>'lv')::int then raise exception 'seviye'; end if;
        n := (select count(*) from jsonb_array_elements(s->'objs') e2 where e2->>'t' = op->>'t');
        if op->>'t' = 'field' then
          cost := (cfg->'economy'->>'fieldBase')::int + n * (cfg->'economy'->>'fieldStep')::int;
          lim := (cfg->'levels'->(greatest(1, least((s->>'lv')::int, jsonb_array_length(cfg->'levels'))) - 1)->>'fields')::int;
        else cost := (b->>'c')::int; lim := coalesce((b->>'max')::int, 99); end if;
        if n >= lim then raise exception 'sinir'; end if;
        if (s->>'coins')::bigint < cost then raise exception 'altin'; end if;
        if not public.bv_canplace(s, cfg, op->>'t', x, y, null) then raise exception 'yer'; end if;
        o := jsonb_build_object('id', (s->>'nid')::int, 't', op->>'t', 'x', x, 'y', y);
        if b ? 'R_' then o := o || jsonb_build_object('jobs', '[]'::jsonb, 'done', '[]'::jsonb); end if;
        if op->>'t' = 'field' then o := o || jsonb_build_object('crop', null); end if;
        s := jsonb_set(s, '{objs}', (s->'objs') || jsonb_build_array(o));
        s := jsonb_set(s, '{nid}', to_jsonb((s->>'nid')::int + 1));
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint - cost));
        s := public.bv_addxp(s, cfg, coalesce((b->>'xp')::int, 0));

      elsif k = 'move' then
        i := public.bv_obj(s, (op->>'id')::int); x := (op->>'x')::int; y := (op->>'y')::int;
        if i is null or x is null or y is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i;
        if (cfg->'buildings'->(o->>'t')->>'wild') is not null then raise exception 'gecersiz'; end if;
        if not public.bv_canplace(s, cfg, o->>'t', x, y, (o->>'id')::int) then raise exception 'yer'; end if;
        s := jsonb_set(s, array['objs', i::text], o || jsonb_build_object('x', x, 'y', y));

      elsif k = 'del' then
        i := public.bv_obj(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i; b := cfg->'buildings'->(o->>'t');
        if o->>'t' = 'field' then
          if o->>'crop' is not null then raise exception 'dolu'; end if;
        elsif b->>'cat' = 'dec' then
          s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + floor((b->>'c')::int / 2.0)::int));
        else raise exception 'gecersiz'; end if;
        s := jsonb_set(s, '{objs}', (s->'objs') - i);

      elsif k = 'clear' then
        i := public.bv_obj(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i; b := cfg->'buildings'->(o->>'t');
        if b->>'wild' is null then raise exception 'gecersiz'; end if;
        if not public.bv_owned(s, (o->>'x')::int, (o->>'y')::int) then raise exception 'arazi'; end if;
        if (s->>'coins')::bigint < (b->>'clr')::int then raise exception 'altin'; end if;
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint - (b->>'clr')::int));
        s := jsonb_set(s, '{objs}', (s->'objs') - i);
        s := public.bv_addxp(s, cfg, coalesce((b->>'xp')::int, 0));

      elsif k = 'fence' then
        cost := (cfg->'buildings'->'cit'->>'c')::int;
        if not public.bv_edgeok(s, cfg, op->>'k') then raise exception 'yer'; end if;
        if (s->>'coins')::bigint < cost then raise exception 'altin'; end if;
        s := jsonb_set(s, '{fences}', coalesce(s->'fences', '[]') || jsonb_build_array(op->>'k'));
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint - cost));

      elsif k = 'unfence' then
        if not (coalesce(s->'fences', '[]') ? (op->>'k')) then raise exception 'yok'; end if;
        s := jsonb_set(s, '{fences}', (s->'fences') - (op->>'k'));
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + 2));

      elsif k = 'fmove' then
        if not (coalesce(s->'fences', '[]') ? (op->>'k')) then raise exception 'yok'; end if;
        s := jsonb_set(s, '{fences}', (s->'fences') - (op->>'k'));
        if not public.bv_edgeok(s, cfg, op->>'to') then raise exception 'yer'; end if;
        s := jsonb_set(s, '{fences}', (s->'fences') || jsonb_build_array(op->>'to'));

      elsif k = 'expand' then
        select x2.value into e from jsonb_array_elements(cfg->'expansions') x2 where (x2.value->>'s')::int > (s->>'size')::int order by (x2.value->>'s')::int limit 1;
        if e is null then raise exception 'gecersiz'; end if;
        if (e->>'lv')::int > (s->>'lv')::int then raise exception 'seviye'; end if;
        if (s->>'coins')::bigint < (e->>'c')::int then raise exception 'altin'; end if;
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint - (e->>'c')::int));
        s := jsonb_set(s, '{size}', e->'s');
        s := public.bv_addxp(s, cfg, (cfg->'economy'->>'expandXp')::int);

      elsif k = 'upst' then
        cost := (cfg->'economy'->>'storeBase')::int + coalesce((s->>'ups')::int, 0) * (cfg->'economy'->>'storeStep')::int;
        if (s->>'coins')::bigint < cost then raise exception 'altin'; end if;
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint - cost));
        s := jsonb_set(s, '{ups}', to_jsonb(coalesce((s->>'ups')::int, 0) + 1));
        s := jsonb_set(s, '{cap}', to_jsonb(coalesce((s->>'cap')::int, 50) + (cfg->'economy'->>'capStep')::int));

      -- ---------- 3. parça: binalar ----------
      elsif k = 'make' then
        i := public.bv_obj(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := public.bv_tick(s->'objs'->i, nowms);
        rc := cfg->'buildings'->(o->>'t')->'R_'->((op->>'r')::int);
        if rc is null then raise exception 'gecersiz'; end if;
        if (rc->>'lv')::int > (s->>'lv')::int then raise exception 'seviye'; end if;
        if jsonb_array_length(o->'jobs') + jsonb_array_length(o->'done') >= 3 then raise exception 'sira'; end if;
        for e in select jsonb_build_object('k', key, 'n', value) from jsonb_each_text(rc->'i') loop
          if coalesce((s->'inv'->>(e->>'k'))::int, 0) < (e->>'n')::int then raise exception 'yok'; end if;
        end loop;
        for e in select jsonb_build_object('k', key, 'n', value) from jsonb_each_text(rc->'i') loop
          s := public.bv_give(s, e->>'k', -(e->>'n')::int);
        end loop;
        st := greatest(nowms, coalesce((o->'jobs'->(-1)->>'end')::bigint, nowms));
        o := jsonb_set(o, '{jobs}', (o->'jobs') || jsonb_build_array(jsonb_build_object('o', rc->'o', 'q', rc->'q', 'xp', rc->'xp', 'st', st, 'end', st + (rc->>'t')::bigint * 1000)));
        s := jsonb_set(s, array['objs', i::text], o);

      elsif k = 'collect' then
        i := public.bv_obj(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := public.bv_tick(s->'objs'->i, nowms); got := 0;
        while jsonb_array_length(o->'done') > 0 loop
          e := o->'done'->0;
          exit when public.bv_invtotal(s) + (e->>'q')::int > coalesce((s->>'cap')::int, 50);
          s := public.bv_give(s, e->>'i', (e->>'q')::int);
          s := public.bv_addxp(s, cfg, coalesce((e->>'xp')::int, 0));
          o := jsonb_set(o, '{done}', (o->'done') - 0); got := got + 1;
        end loop;
        s := jsonb_set(s, array['objs', i::text], o);
        if got = 0 then raise exception 'ambar'; end if;
        nprod := nprod + got;

      -- ---------- pazar ----------
      elsif k = 'list' then
        n := (op->>'q')::int; pay := (op->>'price')::bigint;
        if cfg->'items'->(op->>'item') is null or n is null or n < 1 or n > (mk->>'maxQ')::int then raise exception 'gecersiz'; end if;
        if pay is null or pay < (mk->'floor'->>(op->>'item'))::bigint * n or pay > 100000000 then raise exception 'fiyat'; end if;
        if coalesce((s->'inv'->>(op->>'item'))::int, 0) < n then raise exception 'yok'; end if;
        if (select count(*) from public.market_listings where seller = uid and status = 'open') >= (mk->>'slots')::int then raise exception 'tezgah_dolu'; end if;
        insert into public.market_listings(seller, item, q, price, exp) values (uid, op->>'item', n, pay, now() + make_interval(hours => (mk->>'hours')::int));
        s := public.bv_give(s, op->>'item', -n);
      elsif k = 'mkbuy' then   -- pazardan alım (eski adı 'buy'; 'buy' artık marketten alım)
        select * into L from public.market_listings where id = (op->>'id')::bigint for update;
        if not found or L.status <> 'open' or L.exp <= now() then raise exception 'satildi'; end if;
        if L.seller = uid then raise exception 'kendi'; end if;
        if (s->>'coins')::bigint < L.price then raise exception 'altin'; end if;
        if public.bv_invtotal(s) + L.q > coalesce((s->>'cap')::int, 50) then raise exception 'ambar'; end if;
        update public.market_listings set status = 'sold', buyer = uid, paid = L.price, done_at = now() where id = L.id;
        update public.saves set data = jsonb_set(data, '{coins}', to_jsonb((data->>'coins')::bigint + L.price)), updated_at = now() where id = L.seller;
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint - L.price));
        s := public.bv_give(s, L.item, L.q);
      elsif k = 'cancel' then
        select * into L from public.market_listings where id = (op->>'id')::bigint and seller = uid for update;
        if not found or L.status <> 'open' then raise exception 'satildi'; end if;
        if public.bv_invtotal(s) + L.q > coalesce((s->>'cap')::int, 50) then raise exception 'ambar'; end if;
        update public.market_listings set status = 'cancelled', done_at = now() where id = L.id;
        s := public.bv_give(s, L.item, L.q);
      elsif k = 'ack' then
        update public.market_listings set seen = true where id = (op->>'id')::bigint and seller = uid;

      -- ---------- henüz taşınmamış işlemler (siparişler, canlandırma): güvenilir, kayda geçer ----------
      elsif k = 'coins' then
        n := (op->>'d')::int;
        if n is null or abs(n) > 100000 or (s->>'coins')::bigint + n < 0 then raise exception 'gecersiz'; end if;
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + n));
        insert into public.trust_log(uid, op) values (uid, op);
      elsif k = 'xp' then
        n := (op->>'n')::int;
        if n is null or n < 0 or n > 5000 then raise exception 'gecersiz'; end if;
        s := public.bv_addxp(s, cfg, n);
        insert into public.trust_log(uid, op) values (uid, op);
      elsif k = 'give' then
        n := (op->>'n')::int;
        if n is null or cfg->'items'->(op->>'i') is null or coalesce((s->'inv'->>(op->>'i'))::int, 0) + n < 0 then raise exception 'gecersiz'; end if;
        s := public.bv_give(s, op->>'i', n);
        insert into public.trust_log(uid, op) values (uid, op);
      elsif k = 'field' then
        i := public.bv_field(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        if op->>'crop' is null then
          s := jsonb_set(s, array['objs', i::text], ((s->'objs'->i) - 'pt') || jsonb_build_object('crop', null));
        else
          if cfg->'crops'->(op->>'crop') is null then raise exception 'gecersiz'; end if;
          s := jsonb_set(s, array['objs', i::text], (s->'objs'->i) || jsonb_build_object('crop', op->>'crop', 'pt', least((op->>'pt')::bigint, nowms)));
        end if;
        insert into public.trust_log(uid, op) values (uid, op);
      else
        raise exception 'islem';
      end if;
    exception when others then
      rej := rej || jsonb_build_object('op', op, 'why', sqlerrm);
    end;
  end loop;

  update public.saves set data = s, updated_at = now() where id = uid;
  if nprod > 0 then
    insert into public.player_days(id, day, prod) values (uid, public.today_tr(), nprod)
      on conflict (id, day) do update set prod = public.player_days.prod + excluded.prod;
  end if;

  return jsonb_build_object('t', public.bv_now_ms(), 'coins', s->'coins', 'xp', s->'xp', 'lv', s->'lv', 'inv', coalesce(s->'inv', '{}'),
    'objs', s->'objs', 'fences', coalesce(s->'fences', '[]'), 'size', s->'size', 'cap', s->'cap', 'ups', s->'ups', 'nid', s->'nid', 'rej', rej);
end $$;

revoke execute on function public.bv_owned(jsonb,int,int), public.bv_occ(jsonb,jsonb,int,int,int), public.bv_canplace(jsonb,jsonb,text,int,int,int),
  public.bv_edgeok(jsonb,jsonb,text), public.bv_obj(jsonb,int), public.bv_tick(jsonb,bigint), public.bv_newfarm(jsonb,bigint) from public, anon, authenticated;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
