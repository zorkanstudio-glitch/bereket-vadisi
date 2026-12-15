-- Meyve ağaçları: 5. seviyeden başlayarak her 5 seviyede bir yeni ağaç (5, 10, ... 40).
-- Ağaç markette satılır (Ağaçlar), belirli aralıkla 1 meyve verir; meyve ambar, pazar ve siparişlerde kullanılır.
-- Çürüyen meyveyi arkadaşlar canlandırabilir (ekinlerle aynı kural).

-- 1) Oyun verisi
update public.game_config set data =
  jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(data,
    '{items}', data->'items' || '{"elma": {"n": "Elma", "p": 45}, "armut": {"n": "Armut", "p": 80}, "kiraz": {"n": "Kiraz", "p": 130}, "seftali": {"n": "Şeftali", "p": 180}, "erik": {"n": "Erik", "p": 230}, "portakal": {"n": "Portakal", "p": 290}, "nar": {"n": "Nar", "p": 380}, "zeytin": {"n": "Zeytin", "p": 470}}'::jsonb),
    '{buildings}', data->'buildings' || '{"ag_elma": {"n": "Elma ağacı", "w": 1, "h": 1, "lv": 5, "c": 250, "xp": 5, "max": 4, "cat": "tree", "H": 58, "fruit": "elma", "ft": 10800, "fxp": 1, "cc": "#3f8f34", "fc": "#e2412f", "d": "3 saatte bir elma verir"}, "ag_armut": {"n": "Armut ağacı", "w": 1, "h": 1, "lv": 10, "c": 600, "xp": 8, "max": 4, "cat": "tree", "H": 58, "fruit": "armut", "ft": 14400, "fxp": 2, "cc": "#4a9a3a", "fc": "#c9d24a", "d": "4 saatte bir armut verir"}, "ag_kiraz": {"n": "Kiraz ağacı", "w": 1, "h": 1, "lv": 15, "c": 1200, "xp": 12, "max": 4, "cat": "tree", "H": 58, "fruit": "kiraz", "ft": 21600, "fxp": 2, "cc": "#3d8a34", "fc": "#b8162c", "d": "6 saatte bir kiraz verir"}, "ag_seftali": {"n": "Şeftali ağacı", "w": 1, "h": 1, "lv": 20, "c": 2000, "xp": 16, "max": 4, "cat": "tree", "H": 58, "fruit": "seftali", "ft": 28800, "fxp": 3, "cc": "#4f9a3a", "fc": "#f5a05a", "d": "8 saatte bir şeftali verir"}, "ag_erik": {"n": "Erik ağacı", "w": 1, "h": 1, "lv": 25, "c": 3000, "xp": 20, "max": 4, "cat": "tree", "H": 58, "fruit": "erik", "ft": 36000, "fxp": 3, "cc": "#3f8a3a", "fc": "#6a3d8f", "d": "10 saatte bir erik verir"}, "ag_portakal": {"n": "Portakal ağacı", "w": 1, "h": 1, "lv": 30, "c": 4500, "xp": 25, "max": 4, "cat": "tree", "H": 58, "fruit": "portakal", "ft": 43200, "fxp": 4, "cc": "#2f7a34", "fc": "#f39a1e", "d": "12 saatte bir portakal verir"}, "ag_nar": {"n": "Nar ağacı", "w": 1, "h": 1, "lv": 35, "c": 6500, "xp": 30, "max": 4, "cat": "tree", "H": 58, "fruit": "nar", "ft": 57600, "fxp": 4, "cc": "#3a8434", "fc": "#c0272d", "d": "16 saatte bir nar verir"}, "ag_zeytin": {"n": "Zeytin ağacı", "w": 1, "h": 1, "lv": 40, "c": 9000, "xp": 35, "max": 4, "cat": "tree", "H": 58, "fruit": "zeytin", "ft": 72000, "fxp": 5, "cc": "#7f9a5e", "fc": "#3d4a2a", "d": "20 saatte bir zeytin verir"}}'::jsonb),
    '{buildings,agac,n}', '"Süs ağacı"'),
    '{market,floor}', data->'market'->'floor' || '{"elma": 14, "armut": 24, "kiraz": 39, "seftali": 54, "erik": 69, "portakal": 87, "nar": 114, "zeytin": 141}'::jsonb),
    '{order,items}', (data->'order'->'items') || '["elma", "armut", "kiraz", "seftali", "erik", "portakal", "nar", "zeytin"]'::jsonb),
    '{order,buildings}', (data->'order'->'buildings') || '["ag_elma", "ag_armut", "ag_kiraz", "ag_seftali", "ag_erik", "ag_portakal", "ag_nar", "ag_zeytin"]'::jsonb),
  doc = doc || jsonb_build_object('agaclar', 'Meyve ağaçları (cat tree): fruit: verdiği meyve (items), ft: meyve süresi (sn), fr: meyve çürümeden kaç sn taze kalır (yoksa ft), fxp: toplama XP, xp: satın alma XP, max: en fazla adet, cc/fc: yaprak ve meyve rengi (çizim). Nesnede pt: meyvenin başladığı an. Toplayınca (act pick) ya da çürüğü temizleyince (act tclean) pt yeniden başlar. Arkadaş çürümüş meyveyi canlandırır (revives, field = ağacın id''si).'::text)
where id = 1 and not (data->'buildings' ? 'ag_elma');

-- 2) act: ağaç satın alma (pt), meyve toplama (pick), çürüğü temizleme (tclean), ağacı kaldırma (yarı iade).
--    Var olan act gövdesi metin olarak yamalanır; her yamanın tam bir kez tuttuğu denetlenir.
do $mig$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  pairs text[][] := array[
    [$a$coalesce(b->>'cat', '') not in ('farm', 'bld', 'dec')$a$, $a$coalesce(b->>'cat', '') not in ('farm', 'bld', 'dec', 'tree')$a$],
    [$a$if op->>'t' = 'field' then o := o || jsonb_build_object('crop', null); end if;$a$,
     $a$if op->>'t' = 'field' then o := o || jsonb_build_object('crop', null); end if;
        if b->>'cat' = 'tree' then o := o || jsonb_build_object('pt', nowms); end if;$a$],
    [$a$elsif b->>'cat' = 'dec' then$a$, $a$elsif b->>'cat' in ('dec', 'tree') then$a$],
    [$a$      else
        raise exception 'islem';$a$,
     $a$      elsif k = 'pick' or k = 'tclean' then
        i := public.bv_obj(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i; b := cfg->'buildings'->(o->>'t');
        if b->>'fruit' is null or o->>'pt' is null then raise exception 'gecersiz'; end if;
        grow := (b->>'ft')::bigint * 1000; rot := coalesce((b->>'fr')::bigint, (b->>'ft')::bigint) * 1000;
        if k = 'pick' then
          if nowms - (o->>'pt')::bigint < grow - 3000 then raise exception 'olmadi'; end if;
          if nowms - (o->>'pt')::bigint >= grow + rot + 3000 then raise exception 'curudu'; end if;
          n := coalesce((b->>'fq')::int, 1);
          if public.bv_invtotal(s) + n > coalesce((s->>'cap')::int, 50) then raise exception 'ambar'; end if;
          s := public.bv_give(s, b->>'fruit', n);
          s := public.bv_addxp(s, cfg, coalesce((b->>'fxp')::int, 0));
          nprod := nprod + 1;
        elsif nowms - (o->>'pt')::bigint < grow + rot - 3000 then raise exception 'curumedi';
        end if;
        s := jsonb_set(s, array['objs', i::text], o || jsonb_build_object('pt', nowms));

      else
        raise exception 'islem';$a$]];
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

-- 3) Siparişler: sahip olunan ağaçların meyveleri de istenebilir.
create or replace function public.bv_neworder(s jsonb, cfg jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare lv int := coalesce((s->>'lv')::int, 1); pool text[]; n int; i jsonb := '{}'; val numeric := 0; k int; it text; p numeric; q int;
begin
  select array_agg(x order by random()) into pool from (
    select key as x from jsonb_each(cfg->'crops') where (value->>'lv')::int <= lv
    union
    select r->>'o' from jsonb_array_elements(coalesce(s->'objs', '[]')) o, jsonb_array_elements(coalesce(cfg->'buildings'->(o->>'t')->'R_', '[]')) r
      where (r->>'lv')::int <= lv
    union
    select cfg->'buildings'->(o->>'t')->>'fruit' from jsonb_array_elements(coalesce(s->'objs', '[]')) o
      where cfg->'buildings'->(o->>'t')->>'fruit' is not null) t;
  n := greatest(1, least(coalesce(array_length(pool, 1), 0), 1 + floor(random() * least(3, 1 + lv / 3.0))::int));
  for k in 1 .. n loop
    it := pool[k]; p := (cfg->'items'->it->>'p')::numeric;
    q := 1 + floor(random() * greatest(1, least(6, 40 / p)))::int;
    i := i || jsonb_build_object(it, q); val := val + q * p;
  end loop;
  return jsonb_build_object('i', i, 'c', round(val * (cfg->'economy'->>'orderCoin')::numeric)::int,
                            'xp', greatest(2, round(val / (cfg->'economy'->>'orderXpDiv')::numeric)::int));
end $$;

-- 4) Canlandırma: çürümüş ekin ya da çürümüş meyveli ağaç (revives.field = nesne id'si).
create or replace function public.revives_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare cfg jsonb; s jsonb; i int; o jsonb; cr jsonb; grow bigint; rot bigint; nowms bigint := public.bv_now_ms(); rs jsonb;
begin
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
    cr := cfg->'buildings'->(o->>'t');
    if cr->>'fruit' is null then raise exception 'curumemis' using errcode = 'P0001'; end if;
    grow := (cr->>'ft')::bigint * 1000; rot := coalesce((cr->>'fr')::bigint, (cr->>'ft')::bigint) * 1000;
  end if;
  if o->>'pt' is null or (o->>'pt')::bigint <> new.pt then raise exception 'curumemis' using errcode = 'P0001'; end if;
  if nowms - new.pt < grow + rot - 3000 then raise exception 'curumemis' using errcode = 'P0001'; end if;
  perform set_config('bv.rpc', '1', true);
  update public.saves set data = jsonb_set(data, array['objs', i::text], o || jsonb_build_object('pt', nowms - grow)), updated_at = now() where id = new.to_id;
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
