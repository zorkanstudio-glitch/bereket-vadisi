-- Etkinlik: şans kutusu (arkadaş hediyesi), etkinlik kutusu (kazanılan süs/hayvan), BV paketleri, ilerleme ödülleri.
-- Yeni bina türü cat='ev': satın alınamaz (buy reddeder), silinemez (del reddeder); yalnızca kutudan yerleştirilir, kutuya geri kaldırılır.

update public.game_config set data = jsonb_set(jsonb_set(jsonb_set(jsonb_set(data,
  '{buildings}', data->'buildings' || '{
    "inek_cik": {"n":"Çikolatalı inek","d":"Çok nadir! 4 saatte bir çikolatalı süt verir","cat":"ev","w":1,"h":1,"H":40,"c":0,"xp":0,"fruit":"cikolatalisut","ft":14400,"fq":1,"fxp":3,"pet":1},
    "inek_cil": {"n":"Çilekli inek","d":"Çok nadir! 4 saatte bir çilekli süt verir","cat":"ev","w":1,"h":1,"H":40,"c":0,"xp":0,"fruit":"cileklisut","ft":14400,"fq":1,"fxp":3,"pet":1},
    "cik_selale": {"n":"Çikolata şelalesi","d":"Etkinlik süsü","cat":"ev","w":2,"h":2,"H":50,"c":0,"xp":0},
    "heykel": {"n":"Altın inek heykeli","d":"Etkinlik süsü","cat":"ev","w":1,"h":1,"H":50,"c":0,"xp":0}
  }'::jsonb),
  '{items}', data->'items' || '{"cikolatalisut":{"n":"Çikolatalı süt","p":260},"cileklisut":{"n":"Çilekli süt","p":240}}'::jsonb),
  '{market,floor}', data->'market'->'floor' || '{"cikolatalisut":80,"cileklisut":75}'::jsonb),
  '{event}', '{
    "id":"cikolata-2026","n":"Çikolata Festivali","from":"2026-12-16","to":"2027-01-15",
    "pool":[{"w":835,"k":"std"},{"w":80,"bv":1},{"w":50,"t":"heykel"},{"w":30,"t":"cik_selale"},{"w":3,"t":"inek_cil"},{"w":2,"t":"inek_cik"}],
    "goals":[{"n":10,"t":"heykel"},{"n":30,"t":"cik_selale"},{"n":80,"t":"inek_cil"}],
    "packs":[{"id":"tatli","n":"Tatlı süs paketi","bvc":20,"t":{"heykel":1,"cik_selale":1}},{"id":"cikolata","n":"Çikolata paketi","bvc":60,"t":{"inek_cik":1,"cik_selale":1}}]
  }'::jsonb)
where id = 1;

create or replace function public.bv_boxadd(s jsonb, t text, n int) returns jsonb language sql immutable set search_path to '' as $$
  select jsonb_set(s, '{box}', public.bv_jobj(s->'box') || jsonb_build_object(t, coalesce((public.bv_jobj(s->'box')->>t)::int, 0) + n))
$$;

create or replace function public.bv_evon(cfg jsonb, dd date) returns boolean language sql immutable set search_path to '' as $$
  select cfg->'event' is not null and dd between (cfg->'event'->>'from')::date and (cfg->'event'->>'to')::date
$$;

-- Hediye açılışı: etkinlik varsa havuzdan ağırlıklı kura, yoksa eski rastgele hediye
create or replace function public.bv_evroll(s jsonb, cfg jsonb, dd date) returns jsonb language plpgsql set search_path to '' as $$
declare ev jsonb := cfg->'event'; tot numeric; r numeric; e jsonb; x jsonb; tmp jsonb; got jsonb;
begin
  if not public.bv_evon(cfg, dd) then return public.bv_gift(s, cfg, '{"rnd": true}'); end if;
  if public.bv_jobj(s->'ev')->>'id' is distinct from ev->>'id' then
    s := jsonb_set(s, '{ev}', jsonb_build_object('id', ev->>'id', 'n', 0, 'g', '[]'::jsonb));
  end if;
  s := jsonb_set(s, '{ev,n}', to_jsonb(coalesce((s->'ev'->>'n')::int, 0) + 1));
  select sum((p->>'w')::numeric) into tot from jsonb_array_elements(ev->'pool') p;
  r := random() * tot;
  for x in select * from jsonb_array_elements(ev->'pool') loop
    e := x; r := r - (x->>'w')::numeric;
    exit when r < 0;
  end loop;
  if e ? 't' then
    s := public.bv_boxadd(s, e->>'t', coalesce((e->>'n')::int, 1));
    got := jsonb_build_object('t', e->>'t', 'q', coalesce((e->>'n')::int, 1));
  elsif e->>'k' = 'std' then
    tmp := public.bv_gift(s, cfg, '{"rnd": true}'); s := tmp->'s'; got := tmp->'got';
  else
    tmp := public.bv_gift(s, cfg, e - 'w'); s := tmp->'s'; got := tmp->'got';
  end if;
  return jsonb_build_object('s', s, 'got', got || '{"ev":1}'::jsonb);
end $$;

-- saves_guard: box ve ev de korunur
do $m$
declare f text := pg_get_functiondef('public.saves_guard'::regproc);
begin
  f := replace(f, $a$'ads', public.bv_jobj(old.data->'ads'));$a$, $a$'ads', public.bv_jobj(old.data->'ads'), 'box', public.bv_jobj(old.data->'box'), 'ev', public.bv_jobj(old.data->'ev'));$a$);
  if f not like '%''box'', public.bv_jobj(old.data->''box'')%' then raise exception 'guard yaması tutmadı'; end if;
  execute f;
end $m$;

-- act: gopen etkinlik kurası + yeni işlemler + dönüşte box/ev
do $m$
declare f text := pg_get_functiondef('public.act'::regproc); n0 int;
begin
  n0 := length(f);
  f := replace(f, $a$tmp := public.bv_gift(s, cfg, '{"rnd": true}');
        s := tmp->'s';
        update public.gifts$a$, $a$tmp := public.bv_evroll(s, cfg, dd);
        s := tmp->'s';
        update public.gifts$a$);
  if length(f) = n0 then raise exception 'gopen yaması tutmadı'; end if;
  n0 := length(f);
  f := replace(f, $a$      else
        raise exception 'islem';$a$, $a$      elsif k = 'boxput' then
        b := cfg->'buildings'->(op->>'t'); x := (op->>'x')::int; y := (op->>'y')::int;
        if b is null or x is null or y is null then raise exception 'gecersiz'; end if;
        if coalesce((public.bv_jobj(s->'box')->>(op->>'t'))::int, 0) < 1 then raise exception 'yok'; end if;
        if not public.bv_canplace(s, cfg, op->>'t', x, y, null) then raise exception 'yer'; end if;
        o := jsonb_build_object('id', (s->>'nid')::int, 't', op->>'t', 'x', x, 'y', y);
        if b ? 'R_' then o := o || jsonb_build_object('jobs', '[]'::jsonb, 'done', '[]'::jsonb); end if;
        if b ? 'fruit' then o := o || jsonb_build_object('pt', nowms); end if;
        s := jsonb_set(s, '{objs}', (s->'objs') || jsonb_build_array(o));
        s := jsonb_set(s, '{nid}', to_jsonb((s->>'nid')::int + 1));
        s := public.bv_boxadd(s, op->>'t', -1);
        if (s->'box'->>(op->>'t'))::int <= 0 then s := jsonb_set(s, '{box}', (s->'box') - (op->>'t')); end if;

      elsif k = 'boxback' then
        i := public.bv_obj(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i;
        if cfg->'buildings'->(o->>'t')->>'cat' is distinct from 'ev' then raise exception 'gecersiz'; end if;
        s := jsonb_set(s, '{objs}', (s->'objs') - i);
        s := public.bv_boxadd(s, o->>'t', 1);

      elsif k = 'evpack' then
        if not public.bv_evon(cfg, dd) then raise exception 'bitti'; end if;
        select p.value into e from jsonb_array_elements(cfg->'event'->'packs') p where p.value->>'id' = op->>'id';
        if e is null then raise exception 'gecersiz'; end if;
        if coalesce((s->>'bv')::int, 0) < (e->>'bvc')::int then raise exception 'bv'; end if;
        s := jsonb_set(s, '{bv}', to_jsonb(coalesce((s->>'bv')::int, 0) - (e->>'bvc')::int));
        for L in select key, value from jsonb_each(e->'t') loop
          s := public.bv_boxadd(s, L.key, (L.value #>> '{}')::int);
        end loop;
        gres := gres || jsonb_build_array(jsonb_build_object('k', 'pack', 'id', e->>'id'));

      elsif k = 'evgoal' then
        if not public.bv_evon(cfg, dd) then raise exception 'bitti'; end if;
        n := (op->>'i')::int; e := cfg->'event'->'goals'->n;
        if e is null or public.bv_jobj(s->'ev')->>'id' is distinct from cfg->'event'->>'id' then raise exception 'gecersiz'; end if;
        if coalesce((s->'ev'->>'n')::int, 0) < (e->>'n')::int then raise exception 'eksik'; end if;
        if coalesce(s->'ev'->'g', '[]') @> to_jsonb(n) then raise exception 'tamam'; end if;
        s := public.bv_boxadd(s, e->>'t', coalesce((e->>'q')::int, 1));
        s := jsonb_set(s, '{ev,g}', coalesce(s->'ev'->'g', '[]') || to_jsonb(n));
        gres := gres || jsonb_build_array(jsonb_build_object('k', 'goal', 't', e->>'t'));

      else
        raise exception 'islem';$a$);
  if length(f) = n0 then raise exception 'islem yaması tutmadı'; end if;
  n0 := length(f);
  f := replace(f, $a$'ads', coalesce(s->'ads', '{}'), 'rej', rej);$a$, $a$'ads', coalesce(s->'ads', '{}'), 'box', public.bv_jobj(s->'box'), 'ev', public.bv_jobj(s->'ev'), 'rej', rej);$a$);
  if length(f) = n0 then raise exception 'dönüş yaması tutmadı'; end if;
  execute f;
end $m$;
