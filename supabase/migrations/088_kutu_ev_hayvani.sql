-- 088: Kutudan (çark, hediye, etkinlik) gelen ev hayvanı (tavuk, inek) haritaya konamaz; boş yeri olan kümese/ahıra girer.
-- Evsiz (haritada duran) ev hayvanı ürün vermez. Haritada kalmış olanlar boş eve taşınır, yer yoksa kutuya döner.
do $$
declare d text; a text; b text;
begin
  d := pg_get_functiondef('public.act(jsonb)'::regprocedure);

  a := $a$      elsif k = 'boxput' then
        b := cfg->'buildings'->(op->>'t'); x := (op->>'x')::int; y := (op->>'y')::int;
        if b is null or x is null or y is null then raise exception 'gecersiz'; end if;$a$;
  b := $b$      elsif k = 'boxput' and coalesce(cfg->'buildings'->(op->>'t')->>'home', '') <> '' then
        -- ev hayvanı kutudan seçilen eve girer
        b := cfg->'buildings'->(op->>'t');
        if coalesce((public.bv_jobj(s->'box')->>(op->>'t'))::int, 0) < 1 then raise exception 'yok'; end if;
        i := public.bv_obj(s, (op->>'in')::int);
        if i is null or s->'objs'->i->>'t' <> b->>'home' then raise exception 'ev_yok'; end if;
        x := (s->'objs'->i->>'id')::int;
        if (select count(*) from jsonb_array_elements(s->'objs') e2 where e2->>'in' = x::text) >= coalesce((cfg->'buildings'->(b->>'home')->>'cap')::int, 8) then raise exception 'ev_dolu'; end if;
        s := jsonb_set(s, '{objs}', (s->'objs') || jsonb_build_array(jsonb_build_object('id', (s->>'nid')::int, 't', op->>'t', 'in', x)));
        s := jsonb_set(s, '{nid}', to_jsonb((s->>'nid')::int + 1));
        s := public.bv_boxadd(s, op->>'t', -1);
        if (s->'box'->>(op->>'t'))::int <= 0 then s := jsonb_set(s, '{box}', (s->'box') - (op->>'t')); end if;

$b$ || a;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'boxput bulunamadi'; end if;
  d := replace(d, a, b);

  a := $a$        if b->>'fruit' is null or o->>'pt' is null then raise exception 'gecersiz'; end if;
        grow := (b->>'ft')::bigint * 1000;$a$;
  b := $b$        if b->>'fruit' is null or o->>'pt' is null or b ? 'home' then raise exception 'gecersiz'; end if;
        grow := (b->>'ft')::bigint * 1000;$b$;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'pick bulunamadi'; end if;
  d := replace(d, a, b);
  execute d;
end $$;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;

-- Haritada duran ev hayvanlarını taşı
alter table public.saves disable trigger user;
do $$
declare r record; s jsonb; cfg jsonb; o jsonb; i int; hid int; cap int;
begin
  select data into cfg from public.game_config where id = 1;
  for r in select id, data from public.saves where exists (select 1 from jsonb_array_elements(data->'objs') q
      where coalesce(cfg->'buildings'->(q->>'t')->>'home', '') <> '' and not (q ? 'in')) loop
    s := r.data;
    for i in reverse jsonb_array_length(s->'objs') - 1 .. 0 loop
      o := s->'objs'->i;
      if coalesce(cfg->'buildings'->(o->>'t')->>'home', '') = '' or o ? 'in' then continue; end if;
      hid := null;
      cap := coalesce((cfg->'buildings'->(cfg->'buildings'->(o->>'t')->>'home')->>'cap')::int, 8);
      select (e->>'id')::int into hid from jsonb_array_elements(s->'objs') e
        where e->>'t' = cfg->'buildings'->(o->>'t')->>'home'
          and (select count(*) from jsonb_array_elements(s->'objs') e2 where e2->>'in' = e->>'id') < cap
        order by (e->>'id')::int limit 1;
      if hid is not null then
        s := jsonb_set(s, array['objs', i::text], jsonb_build_object('id', o->'id', 't', o->'t', 'in', hid));
      else
        s := jsonb_set(s, '{objs}', (s->'objs') - i);
        s := public.bv_boxadd(s, o->>'t', 1);
      end if;
    end loop;
    update public.saves set data = s where id = r.id;
  end loop;
end $$;
alter table public.saves enable trigger user;
