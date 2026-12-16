-- 030: Komşu yardımı "bereket".
-- Ziyaret edilen çiftlikte çürümüş ekin yoksa, ziyaretçi büyümekte olan bir ekine dokunarak bereket katar:
-- tarlada b = 1 işaretlenir (ışıltılı görünür), hasatta economy.boostYield (varsayılan 1) fazla ürün verir.
-- Aynı revives tablosu kullanılır; tetikleyici türü belirler (k: 'r' canlandırma, 'b' bereket).
-- Hasat ve temizlikte işaret silinir. Ziyaretçi ödülü canlandırmayla aynıdır.

alter table public.revives add column if not exists k text not null default 'r';

update public.game_config set data = jsonb_set(data, '{economy,boostYield}', '1'::jsonb) where id = 1 and data->'economy'->'boostYield' is null;

create or replace function public.bv_has_rot(s jsonb, cfg jsonb, nowms bigint) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from jsonb_array_elements(coalesce(s->'objs', '[]')) x
    join lateral (select cfg->'crops'->(x->>'crop') c) c on true
    where x->>'t' = 'field' and c.c is not null and x->>'pt' is not null
      and nowms - (x->>'pt')::bigint >= ((c.c->>'t')::bigint + coalesce((c.c->>'rot')::bigint, (c.c->>'t')::bigint)) * 1000 - 3000)
$$;

create or replace function public.revives_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cfg jsonb; s jsonb; i int; o jsonb; cr jsonb; grow bigint; rot bigint; nowms bigint := public.bv_now_ms(); rs jsonb; boost boolean := false;
begin
  if public.bv_banned(new.from_id) then raise exception 'yasakli' using errcode = 'P0001'; end if;
  if public.idle_day(new.from_id) >= coalesce((select (data->'abuse'->>'banDay')::int from public.game_config where id = 1), 10) then
    raise exception 'canlandirma_kapali' using errcode = 'P0001';
  end if;
  if (select count(*) from public.revives where from_id = new.from_id and t > now() - interval '1 day') >= 200 then
    raise exception 'gunluk_sinir' using errcode = 'P0001';
  end if;
  select data into cfg from public.game_config where id = 1;
  perform 1 from public.saves where id in (new.to_id, new.from_id) order by id for update;
  select data into s from public.saves where id = new.to_id;
  i := public.bv_obj(s, new.field);
  if i is null then raise exception 'curumemis' using errcode = 'P0001'; end if;
  o := s->'objs'->i;
  if o->>'t' = 'field' then
    cr := cfg->'crops'->(o->>'crop');
    if cr is null then raise exception 'curumemis' using errcode = 'P0001'; end if;
    grow := (cr->>'t')::bigint * 1000; rot := coalesce((cr->>'rot')::bigint, (cr->>'t')::bigint) * 1000;
  else
    raise exception 'curumemis' using errcode = 'P0001';
  end if;
  if o->>'pt' is null or (o->>'pt')::bigint <> new.pt then raise exception 'curumemis' using errcode = 'P0001'; end if;
  if nowms - new.pt < grow - 3000 then
    -- büyüyen ekin: bereket
    if o->>'b' is not null then raise exception 'bereketli' using errcode = 'P0001'; end if;
    if public.bv_has_rot(s, cfg, nowms) then raise exception 'curuk_var' using errcode = 'P0001'; end if;
    boost := true;
  elsif nowms - new.pt < grow + rot - 3000 then
    raise exception 'curumemis' using errcode = 'P0001';
  end if;
  perform set_config('bv.rpc', '1', true);
  if boost then
    update public.saves set data = jsonb_set(data, array['objs', i::text], o || jsonb_build_object('b', 1)), updated_at = now() where id = new.to_id;
  else
    update public.saves set data = jsonb_set(data, array['objs', i::text], o || jsonb_build_object('pt', nowms - grow)), updated_at = now() where id = new.to_id;
  end if;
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
  new.k := case when boost then 'b' else 'r' end;
  return new;
end $$;

-- act: hasatta bereket +boostYield, hasat ve temizlikte işaret silinir
do $m$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure); d0 text := d;
begin
  d := replace(d, $a$        n := (cfg->'economy'->>'harvestYield')::int;
        if public.bv_invtotal(s) + n > coalesce((s->>'cap')::int, 50) then raise exception 'ambar'; end if;
        s := public.bv_give(s, o->>'crop', n);$a$,
  $a$        n := (cfg->'economy'->>'harvestYield')::int + case when o->>'b' is not null then coalesce((cfg->'economy'->>'boostYield')::int, 1) else 0 end;
        if public.bv_invtotal(s) + n > coalesce((s->>'cap')::int, 50) then raise exception 'ambar'; end if;
        s := public.bv_give(s, o->>'crop', n);$a$);
  if d = d0 then raise exception 'act hasat yaması tutmadı'; end if;
  d0 := d;
  d := replace(d, $a$(o - 'crop' - 'pt') || jsonb_build_object('crop', null));
        s := public.bv_addxp(s, cfg, (cr->>'xp')::int);$a$, $a$(o - 'crop' - 'pt' - 'b') || jsonb_build_object('crop', null));
        s := public.bv_addxp(s, cfg, (cr->>'xp')::int);$a$);
  if d = d0 then raise exception 'act hasat işaret yaması tutmadı'; end if;
  d0 := d;
  d := replace(d, $a$if nowms - (o->>'pt')::bigint < grow + rot - 3000 then raise exception 'curumedi'; end if;
        s := jsonb_set(s, array['objs', i::text], (o - 'pt') || jsonb_build_object('crop', null));$a$,
  $a$if nowms - (o->>'pt')::bigint < grow + rot - 3000 then raise exception 'curumedi'; end if;
        s := jsonb_set(s, array['objs', i::text], (o - 'pt' - 'b') || jsonb_build_object('crop', null));$a$);
  if d = d0 then raise exception 'act temizlik yaması tutmadı'; end if;
  execute d;
end $m$;
