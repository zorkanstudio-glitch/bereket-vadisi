-- Parça 1: ekonomi sunucuda. Altın, XP, seviye, ambar ve tarlalardaki ekinler artık yalnızca sunucu fonksiyonu act() ile değişir.
-- İstemcinin tam kayıt yazması (saves) bu alanlara dokunamaz: tetikleyici eski değerleri geri koyar.
-- Henüz sunucuya taşınmamış işlemler (market alımı, binalar, siparişler...) "güvenilen" işlem olarak gelir ve trust_log'a yazılır;
-- sonraki parçalar bunları tek tek denetlenen işlemlerle değiştirecek.

create table public.game_config (
  id int primary key default 1 check (id = 1),
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.game_config enable row level security;
create policy config_read on public.game_config for select to authenticated using (true);

create table public.trust_log (
  id bigint generated always as identity primary key,
  uid uuid not null references auth.users on delete cascade,
  op jsonb not null,
  t timestamptz not null default now()
);
create index trust_log_uid on public.trust_log(uid, t desc);
alter table public.trust_log enable row level security;   -- yalnızca sunucu

create or replace function public.bv_now_ms() returns bigint language sql stable set search_path = '' as
  $$ select (extract(epoch from clock_timestamp()) * 1000)::bigint $$;

-- seviye için gereken XP (istemcideki need() ile aynı)
create or replace function public.bv_need(cfg jsonb, l int) returns int language sql immutable set search_path = '' as $$
  select case when l <= jsonb_array_length(cfg->'levels') then (cfg->'levels'->(l-1)->>'xp')::int
              else (round(25 * power(l, 1.85) / 5) * 5)::int end $$;
create or replace function public.bv_lvcoins(cfg jsonb, l int) returns int language sql immutable set search_path = '' as $$
  select coalesce((cfg->'levels'->(greatest(1, least(l, jsonb_array_length(cfg->'levels'))) - 1)->>'coins')::int, 0) $$;

-- XP ekle, seviye atlat, seviye ödülünü ver
create or replace function public.bv_addxp(s jsonb, cfg jsonb, n int) returns jsonb language plpgsql immutable set search_path = '' as $$
declare xp int := coalesce((s->>'xp')::int, 0) + greatest(n, 0); lv int := coalesce((s->>'lv')::int, 1); c bigint := coalesce((s->>'coins')::bigint, 0);
begin
  while xp >= public.bv_need(cfg, lv) loop
    xp := xp - public.bv_need(cfg, lv); lv := lv + 1; c := c + public.bv_lvcoins(cfg, lv);
  end loop;
  return s || jsonb_build_object('xp', xp, 'lv', lv, 'coins', c);
end $$;

create or replace function public.bv_invtotal(s jsonb) returns int language sql immutable set search_path = '' as
  $$ select coalesce(sum(value::int), 0)::int from jsonb_each_text(coalesce(s->'inv', '{}')) $$;
create or replace function public.bv_give(s jsonb, i text, n int) returns jsonb language plpgsql immutable set search_path = '' as $$
declare v int := coalesce((s->'inv'->>i)::int, 0) + n;
begin
  if v <= 0 then return jsonb_set(s, '{inv}', coalesce(s->'inv', '{}') - i);
  else return jsonb_set(s, '{inv}', coalesce(s->'inv', '{}') || jsonb_build_object(i, v)); end if;
end $$;
-- objs dizisinde tarlanın sırası (yoksa null)
create or replace function public.bv_field(s jsonb, fid int) returns int language sql immutable set search_path = '' as $$
  select (ord - 1)::int from jsonb_array_elements(coalesce(s->'objs', '[]')) with ordinality e(o, ord)
  where (o->>'id')::int = fid and o->>'t' = 'field' limit 1 $$;

create or replace function public.act(ops jsonb) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); s jsonb; cfg jsonb; op jsonb; k text; i int; o jsonb; cr jsonb;
  nowms bigint := public.bv_now_ms(); rej jsonb := '[]'; n int; nprod int := 0; tmp jsonb; grow bigint; rot bigint;
begin
  if uid is null then raise exception 'oturum' using errcode = 'P0001'; end if;
  if jsonb_typeof(ops) <> 'array' or jsonb_array_length(ops) > 200 then raise exception 'istek' using errcode = 'P0001'; end if;
  select data into cfg from public.game_config where id = 1;
  select data into s from public.saves where id = uid for update;
  if s is null then raise exception 'kayit_yok' using errcode = 'P0001'; end if;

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

      elsif k = 'sell' then
        n := (op->>'n')::int;
        if n is null or n < 1 or cfg->'items'->(op->>'item') is null then raise exception 'gecersiz'; end if;
        if coalesce((s->'inv'->>(op->>'item'))::int, 0) < n then raise exception 'yok'; end if;
        s := public.bv_give(s, op->>'item', -n);
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + n * (cfg->'items'->(op->>'item')->>'p')::int));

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

  perform set_config('bv.rpc', '1', true);
  update public.saves set data = s, updated_at = now() where id = uid;
  if nprod > 0 then
    insert into public.player_days(id, day, prod) values (uid, public.today_tr(), nprod)
      on conflict (id, day) do update set prod = public.player_days.prod + excluded.prod;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', (e->>'id')::int, 'crop', e->'crop', 'pt', e->'pt')), '[]') into tmp
    from jsonb_array_elements(s->'objs') e where e->>'t' = 'field';
  return jsonb_build_object('t', public.bv_now_ms(), 'coins', s->'coins', 'xp', s->'xp', 'lv', s->'lv', 'inv', coalesce(s->'inv', '{}'), 'fields', tmp, 'rej', rej);
end $$;

-- İstemcinin tam kayıt yazması ekonomik alanları değiştiremez.
create or replace function public.saves_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare cfg jsonb; objs jsonb; old_f jsonb;
begin
  if current_setting('bv.rpc', true) = '1' then return new; end if;
  if tg_op = 'INSERT' then
    select data into cfg from public.game_config where id = 1;
    -- yeni çiftlik: başlangıç değerleri sunucudan; başlangıç tarlalarında yalnızca buğday olabilir
    new.data := new.data || jsonb_build_object('coins', (cfg->'economy'->>'startCoins')::int, 'xp', 0, 'lv', 1,
      'inv', jsonb_build_object('bugday', 4), 'cap', (cfg->'economy'->>'startCap')::int, 'ups', 0, 'size', 20);
    select coalesce(jsonb_agg(case when e->>'t' = 'field' and e->>'crop' is not null and e->>'crop' <> 'bugday'
                                   then (e - 'pt') || jsonb_build_object('crop', null) else e end), '[]')
      into objs from jsonb_array_elements(coalesce(new.data->'objs', '[]')) e;
    new.data := jsonb_set(new.data, '{objs}', objs);
    return new;
  end if;
  -- UPDATE: altın, XP, seviye, ambar eski değerinde kalır
  new.data := new.data || jsonb_build_object('coins', old.data->'coins', 'xp', old.data->'xp', 'lv', old.data->'lv', 'inv', coalesce(old.data->'inv', '{}'));
  -- tarlalardaki ekin ve ekim zamanı: eski kayıttaki aynı tarladan; yeni tarla boş başlar
  select coalesce(jsonb_agg(case when e->>'t' = 'field' then
           (e - 'crop' - 'pt') || coalesce((select jsonb_strip_nulls(jsonb_build_object('crop', f->'crop', 'pt', f->'pt'))
                                            from jsonb_array_elements(old.data->'objs') f
                                            where f->>'t' = 'field' and (f->>'id') = (e->>'id') limit 1), '{}')
         else e end), '[]')
    into objs from jsonb_array_elements(coalesce(new.data->'objs', '[]')) e;
  new.data := jsonb_set(new.data, '{objs}', objs);
  return new;
end $$;
create trigger saves_guard before insert or update on public.saves for each row execute function public.saves_guard();

revoke execute on function public.saves_guard(), public.bv_addxp(jsonb,jsonb,int), public.bv_give(jsonb,text,int), public.bv_field(jsonb,int),
  public.bv_need(jsonb,int), public.bv_lvcoins(jsonb,int), public.bv_invtotal(jsonb), public.bv_now_ms() from public, anon, authenticated;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
