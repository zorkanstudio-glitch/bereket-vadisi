-- Pazar yeri (oyuncular arası). Ambardan doğrudan satış kalktı: act() artık 'sell' kabul etmez.
-- İlan, satın alma, iptal ve süresi dolan ilanı tüccarın alması hep act() içinde, iki oyuncunun kaydı aynı işlemde güncellenir.

create table public.market_listings (
  id bigint generated always as identity primary key,
  seller uuid not null references auth.users on delete cascade,
  item text not null,
  q int not null check (q between 1 and 100),
  price bigint not null check (price >= 1),
  t timestamptz not null default now(),
  exp timestamptz not null,
  status text not null default 'open' check (status in ('open', 'sold', 'merchant', 'cancelled')),
  buyer uuid references auth.users on delete set null,
  paid bigint,
  done_at timestamptz,
  seen boolean not null default false
);
create index market_open on public.market_listings(status, t desc);
create index market_seller on public.market_listings(seller, t desc);
alter table public.market_listings enable row level security;
create policy market_read on public.market_listings for select to authenticated using (true);   -- yazma yalnızca act() ile

create or replace function public.act(ops jsonb) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); s jsonb; cfg jsonb; op jsonb; k text; i int; o jsonb; cr jsonb;
  nowms bigint := public.bv_now_ms(); rej jsonb := '[]'; n int; nprod int := 0; tmp jsonb; grow bigint; rot bigint; L record; pay bigint; mk jsonb;
begin
  if uid is null then raise exception 'oturum' using errcode = 'P0001'; end if;
  if jsonb_typeof(ops) <> 'array' or jsonb_array_length(ops) > 200 then raise exception 'istek' using errcode = 'P0001'; end if;
  select data into cfg from public.game_config where id = 1;
  select data into s from public.saves where id = uid for update;
  if s is null then raise exception 'kayit_yok' using errcode = 'P0001'; end if;
  mk := cfg->'market';
  perform set_config('bv.rpc', '1', true);

  -- süresi dolan ilanları tüccar alır
  for L in select * from public.market_listings where seller = uid and status = 'open' and exp <= now() for update loop
    -- tüccar: en az taban fiyat ya da değerin %merchantPct'si, ama satıcının istediği fiyattan fazla değil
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
        if nowms - (o->>'pt')::bigint < grow - 3000 then raise exception 'olmadi'; end if;      -- 3 sn saat payı
        if nowms - (o->>'pt')::bigint >= grow + rot + 3000 then raise exception 'curudu'; end if;
        n := (cfg->'economy'->>'harvestYield')::int;
        if public.bv_invtotal(s) + n > coalesce((s->>'cap')::int, 50) then raise exception 'ambar'; end if;
        s := public.bv_give(s, o->>'crop', n);
        s := jsonb_set(s, array['objs', i::text], (o - 'crop' - 'pt') || jsonb_build_object('crop', null));
        s := public.bv_addxp(s, cfg, (cr->>'xp')::int);
        nprod := nprod + 1;

      elsif k = 'list' then
        n := (op->>'q')::int; pay := (op->>'price')::bigint;
        if cfg->'items'->(op->>'item') is null or n is null or n < 1 or n > (mk->>'maxQ')::int then raise exception 'gecersiz'; end if;
        if pay is null or pay < (mk->'floor'->>(op->>'item'))::bigint * n or pay > 100000000 then raise exception 'fiyat'; end if;
        if coalesce((s->'inv'->>(op->>'item'))::int, 0) < n then raise exception 'yok'; end if;
        if (select count(*) from public.market_listings where seller = uid and status = 'open') >= (mk->>'slots')::int then raise exception 'tezgah_dolu'; end if;
        insert into public.market_listings(seller, item, q, price, exp) values (uid, op->>'item', n, pay, now() + make_interval(hours => (mk->>'hours')::int));
        s := public.bv_give(s, op->>'item', -n);
      elsif k = 'buy' then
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
      -- henüz sunucuya taşınmamış işlemler: güvenilir, kayda geçer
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

  select coalesce(jsonb_agg(jsonb_build_object('id', (e->>'id')::int, 'crop', e->'crop', 'pt', e->'pt')), '[]') into tmp
    from jsonb_array_elements(s->'objs') e where e->>'t' = 'field';
  return jsonb_build_object('t', public.bv_now_ms(), 'coins', s->'coins', 'xp', s->'xp', 'lv', s->'lv', 'inv', coalesce(s->'inv', '{}'), 'fields', tmp, 'rej', rej);
end $$;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
