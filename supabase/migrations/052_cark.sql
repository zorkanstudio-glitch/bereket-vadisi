-- 052: Şans çarkı. Oyuncunun 5. gününden itibaren günde bir kez (Türkiye saatiyle 00:00'da yenilenir) çevrilir.
-- 8 dilim, şansa göre ağırlıklı: altın (2), tohum (2), süs, ağaç, hayvan, BV. Süs/ağaç/hayvan o an açık olanlardan seçilir
-- (50 altından ucuz süsler ve çit hariç; iki tohum dilimi farklı ekin; oyuncu ve gün başına sabit; gün içinde çark değişmez). Sonucu sunucu seçer (act > wheel).
-- Süs/ağaç/hayvan kutuya (box) girer; tohumlar 'seeds' sayacına girer ve ekimde altından önce harcanır.

update public.game_config set data = data || jsonb_build_object('wheel', jsonb_build_object('day', 5, 'segs', $j$[
  {"k": "coin", "w": 24, "base": 50, "perLv": 10},
  {"k": "seed", "w": 18, "n": 5},
  {"k": "coin", "w": 14, "base": 100, "perLv": 25},
  {"k": "dec", "w": 12},
  {"k": "seed", "w": 10, "n": 10},
  {"k": "tree", "w": 8},
  {"k": "animal", "w": 8},
  {"k": "bv", "w": 6, "n": 2}
]$j$::jsonb), 'version', (data->>'version')::int + 1);

-- Oyuncunun kaçıncı günü (1 = kayıt günü), Türkiye saatine göre
create or replace function public.wheel_day(who uuid) returns int language sql stable security definer set search_path to '' as $$
  select coalesce(public.today_tr() - (u.created_at at time zone 'Europe/Istanbul')::date + 1, 1) from auth.users u where u.id = who $$;

-- Bugünün çarkı (oyuncuya ve güne göre sabit)
create or replace function public.wheel_segs(who uuid, s jsonb, cfg jsonb, dd date) returns jsonb language plpgsql stable set search_path to '' as $$
declare lv int := coalesce((s->>'lv')::int, 1); seg jsonb; res jsonb := '[]'; i int := 0; pool text[]; np int; pick text; h int; used text[] := '{}';
begin
  for seg in select value from jsonb_array_elements(cfg->'wheel'->'segs') loop
    h := abs(hashtext(who::text || ':' || dd::text || ':' || i));
    if seg->>'k' = 'seed' then
      select array_agg(k order by k) into pool from jsonb_each(cfg->'crops') e(k, v) where (v->>'lv')::int <= lv and not k = any(used);
      if pool is null then select array_agg(k order by k) into pool from jsonb_each(cfg->'crops') e(k, v) where (v->>'lv')::int <= lv; end if;
    elsif seg->>'k' in ('dec', 'tree', 'animal') then
      select array_agg(k order by k) into pool from jsonb_each(cfg->'buildings') e(k, v)
        where v->>'cat' = seg->>'k' and v ? 'w' and k <> 'cit' and (v->>'cat' <> 'dec' or coalesce((v->>'c')::int, 0) >= 50)
          and coalesce((v->>'lv')::int, 1) <= lv and v->>'bvc' is null and v->>'wild' is null;
    else pool := null; end if;
    np := coalesce(array_length(pool, 1), 0);
    if seg->>'k' in ('seed', 'dec', 'tree', 'animal') and np = 0 then
      seg := jsonb_build_object('k', 'coin', 'w', seg->'w', 'n', 50 + lv * 10);
    elsif seg->>'k' = 'coin' then
      seg := jsonb_build_object('k', 'coin', 'w', seg->'w', 'n', (seg->>'base')::int + lv * (seg->>'perLv')::int);
    elsif seg->>'k' = 'bv' then
      seg := jsonb_build_object('k', 'bv', 'w', seg->'w', 'n', (seg->>'n')::int);
    else
      pick := pool[1 + h % np]; used := used || pick;
      seg := jsonb_build_object('k', seg->>'k', 'w', seg->'w', 't', pick, 'n', coalesce((seg->>'n')::int, 1));
    end if;
    res := res || jsonb_build_array(seg); i := i + 1;
  end loop;
  return res;
end $$;

-- Çark bilgisi: açık mı, bugün çevrildi mi, dilimler
create or replace function public.wheel_info() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := auth.uid(); s jsonb; cfg jsonb; dd date := public.today_tr(); n int;
begin
  if me is null then raise exception 'oturum'; end if;
  select data into s from public.saves where id = me;
  select data into cfg from public.game_config where id = 1;
  n := public.wheel_day(me);
  return jsonb_build_object('day', n, 'from', (cfg->'wheel'->>'day')::int, 'open', n >= (cfg->'wheel'->>'day')::int,
    'spun', public.bv_jobj(s->'wheel')->>'d' = dd::text, 'last', public.bv_jobj(s->'wheel'),
    'next', (extract(epoch from ((dd + 1)::timestamp at time zone 'Europe/Istanbul')) * 1000)::bigint, 'now', public.bv_now_ms(),
    'segs', public.wheel_segs(me, s, cfg, dd));
end $$;

revoke all on function public.wheel_day(uuid), public.wheel_segs(uuid, jsonb, jsonb, date) from public, anon, authenticated;
revoke all on function public.wheel_info() from public, anon;
grant execute on function public.wheel_info() to authenticated;

-- saves_guard: çark ve tohumlar yalnızca sunucuda değişir
do $do$
declare d text := pg_get_functiondef('public.saves_guard()'::regprocedure);
  a1 text := $q$'ev', public.bv_jobj(old.data->'ev'));$q$;
begin
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'saves_guard beklenen gibi degil'; end if;
  execute replace(d, a1, $q$'ev', public.bv_jobj(old.data->'ev'), 'wheel', public.bv_jobj(old.data->'wheel'), 'seeds', public.bv_jobj(old.data->'seeds'));$q$);
end $do$;

-- act: wheel işlemi, tohumla ekim, dönüşte wheel/seeds
do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$        if (s->>'coins')::bigint < (cr->>'c')::int then raise exception 'altin'; end if;
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint - (cr->>'c')::int));
        s := jsonb_set(s, array['objs', i::text], o || jsonb_build_object('crop', op->>'crop', 'pt', nowms));
$q$;
  a2 text := $q$      elsif k = 'share' then
$q$;
  a3 text := $q$'ev', public.bv_jobj(s->'ev'), 'rej', rej);$q$;
  a text;
begin
  foreach a in array array[a1, a2, a3] loop
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'act tanimi beklenen gibi degil: %', a; end if;
  end loop;
  d := replace(d, a1, $q$        if coalesce((public.bv_jobj(s->'seeds')->>(op->>'crop'))::int, 0) > 0 then
          s := jsonb_set(s, '{seeds}', public.bv_jobj(s->'seeds') || jsonb_build_object(op->>'crop', (s->'seeds'->>(op->>'crop'))::int - 1));
          if (s->'seeds'->>(op->>'crop'))::int <= 0 then s := jsonb_set(s, '{seeds}', (s->'seeds') - (op->>'crop')); end if;
        else
          if (s->>'coins')::bigint < (cr->>'c')::int then raise exception 'altin'; end if;
          s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint - (cr->>'c')::int));
        end if;
        s := jsonb_set(s, array['objs', i::text], o || jsonb_build_object('crop', op->>'crop', 'pt', nowms));
$q$);
  d := replace(d, a2, $q$      elsif k = 'wheel' then
        if public.wheel_day(uid) < (cfg->'wheel'->>'day')::int then raise exception 'cark_kapali'; end if;
        if public.bv_jobj(s->'wheel')->>'d' = dd::text then raise exception 'cark_cevrildi'; end if;
        tmp := public.wheel_segs(uid, s, cfg, dd);
        select coalesce(sum((v->>'w')::int), 0) into n from jsonb_array_elements(tmp) v;
        x := floor(random() * n)::int; i := 0;
        while x >= (tmp->i->>'w')::int loop x := x - (tmp->i->>'w')::int; i := i + 1; end loop;
        e := tmp->i;
        if e->>'k' = 'coin' then s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + (e->>'n')::int));
        elsif e->>'k' = 'bv' then s := jsonb_set(s, '{bv}', to_jsonb(coalesce((s->>'bv')::int, 0) + (e->>'n')::int));
        elsif e->>'k' = 'seed' then s := jsonb_set(s, '{seeds}', public.bv_jobj(s->'seeds') || jsonb_build_object(e->>'t', coalesce((public.bv_jobj(s->'seeds')->>(e->>'t'))::int, 0) + (e->>'n')::int));
        else s := public.bv_boxadd(s, e->>'t', (e->>'n')::int); end if;
        s := jsonb_set(s, '{wheel}', jsonb_build_object('d', dd::text, 'i', i));
        gres := gres || jsonb_build_array(jsonb_build_object('k', 'wheel', 'i', i, 'r', e));

$q$ || a2);
  d := replace(d, a3, $q$'ev', public.bv_jobj(s->'ev'), 'wheel', public.bv_jobj(s->'wheel'), 'seeds', public.bv_jobj(s->'seeds'), 'rej', rej);$q$);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
