-- 009: Ekonomi 4., 5. ve 6. parça. Artık oyunun bütün kararları veritabanında.
-- 4) Siparişler sunucuda üretilir; teslim ve değiştirme act() ile.
-- 5) Arkadaş canlandırması revives tablosuna yazılınca sunucu ekini doğrular, tarlayı tazeler, canlandırana ödülü verir.
-- 6) Güvenilen işlemler (coins, xp, give, field) kapandı. Üretim sayacı yalnızca sunucuda artar (report_prod kapandı).
--    Oyuncunun kaydettiği veride siparişler de değiştirilemez.

-- oyundaki newOrder ile aynı kural: yapılabilen ürünlerden 1-3 kalem
create or replace function public.bv_neworder(s jsonb, cfg jsonb) returns jsonb language plpgsql volatile set search_path = '' as $$
declare lv int := coalesce((s->>'lv')::int, 1); pool text[]; n int; i jsonb := '{}'; val numeric := 0; k int; it text; p numeric; q int;
begin
  select array_agg(x order by random()) into pool from (
    select key as x from jsonb_each(cfg->'crops') where (value->>'lv')::int <= lv
    union
    select r->>'o' from jsonb_array_elements(coalesce(s->'objs', '[]')) o, jsonb_array_elements(coalesce(cfg->'buildings'->(o->>'t')->'R_', '[]')) r
      where (r->>'lv')::int <= lv) t;
  n := greatest(1, least(coalesce(array_length(pool, 1), 0), 1 + floor(random() * least(3, 1 + lv / 3.0))::int));
  for k in 1 .. n loop
    it := pool[k]; p := (cfg->'items'->it->>'p')::numeric;
    q := 1 + floor(random() * greatest(1, least(6, 40 / p)))::int;
    i := i || jsonb_build_object(it, q); val := val + q * p;
  end loop;
  return jsonb_build_object('i', i, 'c', round(val * (cfg->'economy'->>'orderCoin')::numeric)::int,
                            'xp', greatest(2, round(val / (cfg->'economy'->>'orderXpDiv')::numeric)::int));
end $$;

-- kayıt koruması: siparişler de yalnızca sunucudan; yeni çiftlik 3 siparişle başlar
create or replace function public.saves_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare cfg jsonb; f jsonb;
begin
  if current_setting('bv.rpc', true) = '1' then return new; end if;
  select data into cfg from public.game_config where id = 1;
  if tg_op = 'INSERT' then
    f := public.bv_newfarm(cfg, public.bv_now_ms());
    f := f || jsonb_build_object('orders', jsonb_build_array(public.bv_neworder(f, cfg), public.bv_neworder(f, cfg), public.bv_neworder(f, cfg)));
    new.data := coalesce(new.data, '{}') || f;
    return new;
  end if;
  new.data := new.data || jsonb_build_object('coins', old.data->'coins', 'xp', old.data->'xp', 'lv', old.data->'lv',
    'inv', coalesce(old.data->'inv', '{}'), 'objs', coalesce(old.data->'objs', '[]'), 'fences', coalesce(old.data->'fences', '[]'),
    'size', old.data->'size', 'cap', old.data->'cap', 'ups', coalesce(old.data->'ups', '0'), 'nid', old.data->'nid',
    'orders', coalesce(old.data->'orders', '[]'));
  return new;
end $$;

-- canlandırma: sunucu doğrular, tarlayı tazeler, ödülü verir
create or replace function public.revives_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare cfg jsonb; s jsonb; i int; o jsonb; cr jsonb; grow bigint; rot bigint; nowms bigint := public.bv_now_ms(); rs jsonb;
begin
  if public.idle_day(new.from_id) >= coalesce((select (data->'abuse'->>'banDay')::int from public.game_config where id = 1), 10) then
    raise exception 'canlandirma_kapali' using errcode = 'P0001';
  end if;
  if (select count(*) from public.revives where from_id = new.from_id and t > now() - interval '1 day') >= 200 then
    raise exception 'gunluk_sinir' using errcode = 'P0001';
  end if;
  select data into cfg from public.game_config where id = 1;
  -- iki kaydı hep aynı sırayla kilitle (karşılıklı canlandırmada kilitlenme olmasın)
  perform 1 from public.saves where id in (new.to_id, new.from_id) order by id for update;
  select data into s from public.saves where id = new.to_id;
  i := public.bv_field(s, new.field);
  if i is null then raise exception 'curumemis' using errcode = 'P0001'; end if;
  o := s->'objs'->i; cr := cfg->'crops'->(o->>'crop');
  if cr is null or (o->>'pt')::bigint <> new.pt then raise exception 'curumemis' using errcode = 'P0001'; end if;
  grow := (cr->>'t')::bigint * 1000; rot := coalesce((cr->>'rot')::bigint, (cr->>'t')::bigint) * 1000;
  if nowms - new.pt < grow + rot - 3000 then raise exception 'curumemis' using errcode = 'P0001'; end if;
  perform set_config('bv.rpc', '1', true);
  -- ekin yeniden olgun hâle gelir
  update public.saves set data = jsonb_set(data, array['objs', i::text], o || jsonb_build_object('pt', nowms - grow)), updated_at = now() where id = new.to_id;
  -- canlandırana ödül (üretmeden yalnızca canlandırma yapıyorsa yok)
  if public.idle_day(new.from_id) < coalesce((cfg->'abuse'->>'noRewardDay')::int, 8) then
    select data into rs from public.saves where id = new.from_id;
    if rs is not null then
      rs := jsonb_set(rs, '{coins}', to_jsonb((rs->>'coins')::bigint + (cfg->'economy'->>'reviveCoins')::int));
      rs := public.bv_addxp(rs, cfg, (cfg->'economy'->>'reviveXp')::int);
      update public.saves set data = rs, updated_at = now() where id = new.from_id;
    end if;
  end if;
  perform set_config('bv.rpc', '', true);
  insert into public.player_days(id, day, rev) values (new.from_id, public.today_tr(), 1)
    on conflict (id, day) do update set rev = public.player_days.rev + 1;
  new.t := now();
  return new;
end $$;

-- üretim sayacı artık yalnızca sunucuda artar
revoke execute on function public.report_prod(int) from public, anon, authenticated;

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

revoke execute on function public.bv_neworder(jsonb,jsonb) from public, anon, authenticated;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
