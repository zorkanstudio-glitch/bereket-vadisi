-- 021: BV, premium para. Kayıtta data.bv (tam sayı). Yalnızca act() / bv_addxp yazar (saves_guard korur).
-- Kazanım: seviye atlayınca (5'in katı seviyelerde lv5, diğerlerinde lv), kervanın bütün sandıkları yüklenince kervan.
-- Harcama: rush işlemi (ekin, ağaç ya da bir binanın bütün üretim sırası hemen biter; kalan her rush saniyesi 1 BV, en az 1)
--           ve yalnızca BV ile alınan süsler (buildings > bvc; c = 0). Süs kaldırılınca bvc'nin yarısı BV olarak geri döner.
-- Gerçek parayla satış yok (Play ödeme sistemi bağlanınca ayrıca eklenir).

update public.game_config set
  data = jsonb_set(
    data || jsonb_build_object('bv', '{"lv": 1, "lv5": 5, "kervan": 3, "rush": 7200}'::jsonb),
    '{buildings}', (data->'buildings') || $b${
      "fener": {"n": "Bahçe feneri", "c": 0, "bvc": 4, "w": 1, "h": 1, "H": 46, "lv": 1, "xp": 2, "cat": "dec", "d": "Yalnızca BV ile alınır"},
      "cesme": {"n": "Süs çeşmesi", "c": 0, "bvc": 12, "w": 1, "h": 1, "H": 40, "lv": 1, "xp": 5, "cat": "dec", "d": "Yalnızca BV ile alınır"}
    }$b$::jsonb),
  doc = doc || jsonb_build_object('bv',
    'BV (premium para). lv: her seviye atlamada verilen BV; lv5: 5''in katı seviyelerde (lv yerine) verilen BV; kervan: bütün sandıklar yüklenince verilen BV; rush: hızlandırmada 1 BV''nin karşılığı olan kalan süre (sn). BV ile alınan süslerde buildings > bvc fiyattır (c = 0 olmalı). Kayıtta data.bv.')
where id = 1;

-- seviye atlama: altınla birlikte BV
create or replace function public.bv_addxp(s jsonb, cfg jsonb, n integer) returns jsonb
  language plpgsql immutable set search_path = '' as $$
declare xp int := coalesce((s->>'xp')::int, 0) + greatest(n, 0); lv int := coalesce((s->>'lv')::int, 1); c bigint := coalesce((s->>'coins')::bigint, 0);
  bv int := coalesce((s->>'bv')::int, 0);
begin
  while xp >= public.bv_need(cfg, lv) loop
    xp := xp - public.bv_need(cfg, lv); lv := lv + 1; c := c + public.bv_lvcoins(cfg, lv);
    bv := bv + case when lv % 5 = 0 then coalesce((cfg->'bv'->>'lv5')::int, 5) else coalesce((cfg->'bv'->>'lv')::int, 1) end;
  end loop;
  return s || jsonb_build_object('xp', xp, 'lv', lv, 'coins', c, 'bv', bv);
end $$;

-- saves_guard: bv istemciden değiştirilemez
do $do$
declare d text := pg_get_functiondef('public.saves_guard()'::regprocedure);
  a1 text := $q$'kervan', old.data->'kervan');$q$;
begin
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'saves_guard beklenen gibi degil'; end if;
  d := replace(d, a1, $q$'kervan', old.data->'kervan', 'bv', coalesce(old.data->'bv', '0'));$q$);
  execute d;
end $do$;

-- act(): rush işlemi, BV'li süs alma / kaldırma, kervan BV ödülü, dönüşte bv
do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$      elsif k = 'style' then
$q$;
  a2 text := $q$'kervan', s->'kervan', 'rej', rej);$q$;
  a3 text := $q$        if not public.bv_canplace(s, cfg, op->>'t', x, y, null) then raise exception 'yer'; end if;
$q$;
  a4 text := $q$          s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + floor((b->>'c')::int / 2.0)::int));
$q$;
  a5 text := $q$'done', true));
$q$;
  a text;
begin
  foreach a in array array[a1, a2, a3, a4, a5] loop
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'act tanimi beklenen gibi degil: %', a; end if;
  end loop;
  d := replace(d, a1, $q$      elsif k = 'rush' then
        i := public.bv_obj(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i; b := cfg->'buildings'->(o->>'t');
        if o->>'t' = 'field' then
          cr := cfg->'crops'->(o->>'crop');
          if cr is null then raise exception 'bos'; end if;
          grow := (cr->>'t')::bigint * 1000; st := grow - (nowms - (o->>'pt')::bigint);
          if st <= 3000 then raise exception 'oldu'; end if;
          o := o || jsonb_build_object('pt', nowms - grow);
        elsif b->>'fruit' is not null and o->>'pt' is not null then
          grow := (b->>'ft')::bigint * 1000; st := grow - (nowms - (o->>'pt')::bigint);
          if st <= 3000 then raise exception 'oldu'; end if;
          o := o || jsonb_build_object('pt', nowms - grow);
        elsif b ? 'R_' then
          o := public.bv_tick(o, nowms);
          if jsonb_array_length(o->'jobs') = 0 then raise exception 'oldu'; end if;
          st := (o->'jobs'->(-1)->>'end')::bigint - nowms;
          o := public.bv_tick(jsonb_set(o, '{jobs}', (select jsonb_agg(j || jsonb_build_object('end', nowms)) from jsonb_array_elements(o->'jobs') j)), nowms);
        else raise exception 'gecersiz'; end if;
        n := greatest(1, ceil(st / 1000.0 / coalesce((cfg->'bv'->>'rush')::numeric, 7200))::int);
        if coalesce((s->>'bv')::int, 0) < n then raise exception 'bv'; end if;
        s := jsonb_set(s, '{bv}', to_jsonb(coalesce((s->>'bv')::int, 0) - n));
        s := jsonb_set(s, array['objs', i::text], o);

$q$ || a1);
  d := replace(d, a2, $q$'kervan', s->'kervan', 'bv', coalesce(s->'bv', '0'), 'rej', rej);$q$);
  d := replace(d, a3, a3 || $q$        if b ? 'bvc' then
          if coalesce((s->>'bv')::int, 0) < (b->>'bvc')::int then raise exception 'bv'; end if;
          s := jsonb_set(s, '{bv}', to_jsonb(coalesce((s->>'bv')::int, 0) - (b->>'bvc')::int));
        end if;
$q$);
  d := replace(d, a4, a4 || $q$          if b ? 'bvc' then s := jsonb_set(s, '{bv}', to_jsonb(coalesce((s->>'bv')::int, 0) + floor((b->>'bvc')::int / 2.0)::int)); end if;
$q$);
  d := replace(d, a5, a5 || $q$          s := jsonb_set(s, '{bv}', to_jsonb(coalesce((s->>'bv')::int, 0) + coalesce((cfg->'bv'->>'kervan')::int, 3)));
$q$);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;

-- mevcut oyunculara geçmiş seviyelerinin BV'si (2..lv arası her seviye 1, 5'in katları 5)
select set_config('bv.rpc', '1', true);
update public.saves set data = data || jsonb_build_object('bv',
  greatest(0, coalesce((data->>'lv')::int, 1) - 1) + 4 * (coalesce((data->>'lv')::int, 1) / 5))
where data->'bv' is null;
