-- 010: Küçük nesneler (saman balyası). Bir karede 4 tane durur, her biri bir çeyrekte (s: 0-3).
-- Çeyreği sunucu seçer: karedeki ilk boş çeyrek. Küçük nesneler yalnızca birbirleriyle aynı kareyi paylaşır.

update public.game_config set data = jsonb_set(data, '{buildings}', (
  select jsonb_object_agg(key, case when key like 'balya\_%' then value || '{"mini":1}' else value end)
  from jsonb_each(data->'buildings'))), updated_at = now() where id = 1;

-- karedeki ilk boş çeyrek; yer yoksa null
create or replace function public.bv_slot(s jsonb, cfg jsonb, x int, y int, ignore int) returns int language sql immutable set search_path = '' as $$
  select k from generate_series(0, 3) k
  where not exists (select 1 from jsonb_array_elements(coalesce(s->'objs', '[]')) e
    where coalesce((e->>'id')::int, -1) <> coalesce(ignore, -2) and cfg->'buildings'->(e->>'t')->>'mini' is not null
      and (e->>'x')::int = x and (e->>'y')::int = y and coalesce((e->>'s')::int, 0) = k)
  order by k limit 1 $$;

create or replace function public.bv_canplace(s jsonb, cfg jsonb, t text, x int, y int, ignore int) returns boolean
  language plpgsql immutable set search_path = '' as $$
declare b jsonb := cfg->'buildings'->t; i int; j int; f jsonb := coalesce(s->'fences', '[]');
begin
  if b is null then return false; end if;
  if b->>'mini' is not null then
    if not public.bv_owned(s, x, y) then return false; end if;
    -- karede küçük olmayan bir nesne varsa olmaz
    if exists (select 1 from jsonb_array_elements(coalesce(s->'objs', '[]')) e
      where coalesce((e->>'id')::int, -1) <> coalesce(ignore, -2)
        and cfg->'buildings'->(e->>'t')->>'mini' is null
        and x >= (e->>'x')::int and x < (e->>'x')::int + coalesce((cfg->'buildings'->(e->>'t')->>'w')::int, 1)
        and y >= (e->>'y')::int and y < (e->>'y')::int + coalesce((cfg->'buildings'->(e->>'t')->>'h')::int, 1)) then return false; end if;
    return public.bv_slot(s, cfg, x, y, ignore) is not null;
  end if;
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

revoke execute on function public.bv_slot(jsonb, jsonb, int, int, int) from public, anon, authenticated;

-- act: marketten alınan ya da taşınan küçük nesneye çeyreğini yazar (geri kalanı 009 ile aynı)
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
  if jsonb_typeof(s->'orders') is distinct from 'array' or jsonb_array_length(s->'orders') < 3 then
    s := jsonb_set(s, '{orders}', jsonb_build_array(public.bv_neworder(s, cfg), public.bv_neworder(s, cfg), public.bv_neworder(s, cfg)));
  end if;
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
        if b->>'mini' is not null then o := o || jsonb_build_object('s', public.bv_slot(s, cfg, x, y, null)); end if;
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
        if (cfg->'buildings'->(o->>'t')->>'mini') is not null then o := o || jsonb_build_object('s', public.bv_slot(s, cfg, x, y, (o->>'id')::int)); end if;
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

      -- ---------- 4. parça: siparişler ----------
      elsif k = 'deliver' then
        n := (op->>'k')::int; e := s->'orders'->n;
        if n is null or n < 0 or e is null then raise exception 'gecersiz'; end if;
        for tmp in select jsonb_build_object('k', key, 'n', value) from jsonb_each_text(e->'i') loop
          if coalesce((s->'inv'->>(tmp->>'k'))::int, 0) < (tmp->>'n')::int then raise exception 'yok'; end if;
        end loop;
        for tmp in select jsonb_build_object('k', key, 'n', value) from jsonb_each_text(e->'i') loop
          s := public.bv_give(s, tmp->>'k', -(tmp->>'n')::int);
        end loop;
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + (e->>'c')::int));
        s := public.bv_addxp(s, cfg, (e->>'xp')::int);
        s := jsonb_set(s, array['orders', n::text], public.bv_neworder(s, cfg));
        nprod := nprod + 1;
      elsif k = 'trash' then
        n := (op->>'k')::int;
        if n is null or n < 0 or s->'orders'->n is null then raise exception 'gecersiz'; end if;
        s := jsonb_set(s, array['orders', n::text], public.bv_neworder(s, cfg));

      -- çürümüş ekini temizle (ekin gider, tarla boşalır)
      elsif k = 'clean' then
        i := public.bv_field(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i; cr := cfg->'crops'->(o->>'crop');
        if cr is null then raise exception 'bos'; end if;
        grow := (cr->>'t')::bigint * 1000; rot := coalesce((cr->>'rot')::bigint, (cr->>'t')::bigint) * 1000;
        if nowms - (o->>'pt')::bigint < grow + rot - 3000 then raise exception 'curumedi'; end if;
        s := jsonb_set(s, array['objs', i::text], (o - 'pt') || jsonb_build_object('crop', null));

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
    'objs', s->'objs', 'fences', coalesce(s->'fences', '[]'), 'size', s->'size', 'cap', s->'cap', 'ups', s->'ups', 'nid', s->'nid', 'orders', s->'orders', 'rej', rej);
end $$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
