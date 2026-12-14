-- 011: Döndürme. Nesnede r = 1 ise ekranda aynalanır, eni ile boyu yer değiştirir.
-- act() içinde yeni işlem: rot {id}. Taşıma, döndürülmüş boyutla denetlenir.

-- nesnenin kapladığı en ve boy (döndürülmüşse yer değiştirir)
create or replace function public.bv_w(cfg jsonb, e jsonb) returns int language sql immutable set search_path = '' as $$
  select coalesce((cfg->'buildings'->(e->>'t')->>(case when e->>'r' = '1' then 'h' else 'w' end))::int, 1) $$;
create or replace function public.bv_h(cfg jsonb, e jsonb) returns int language sql immutable set search_path = '' as $$
  select coalesce((cfg->'buildings'->(e->>'t')->>(case when e->>'r' = '1' then 'w' else 'h' end))::int, 1) $$;

create or replace function public.bv_occ(s jsonb, cfg jsonb, x int, y int, ignore int) returns int language sql immutable set search_path = '' as $$
  select (e->>'id')::int from jsonb_array_elements(coalesce(s->'objs', '[]')) e
  where coalesce((e->>'id')::int, -1) <> coalesce(ignore, -2)
    and x >= (e->>'x')::int and x < (e->>'x')::int + public.bv_w(cfg, e)
    and y >= (e->>'y')::int and y < (e->>'y')::int + public.bv_h(cfg, e)
  limit 1 $$;

drop function if exists public.bv_canplace(jsonb, jsonb, text, int, int, int);
create or replace function public.bv_canplace(s jsonb, cfg jsonb, t text, x int, y int, ignore int, r int default 0) returns boolean
  language plpgsql immutable set search_path = '' as $$
declare b jsonb := cfg->'buildings'->t; i int; j int; f jsonb := coalesce(s->'fences', '[]'); bw int; bh int;
begin
  if b is null then return false; end if;
  if b->>'mini' is not null then
    if not public.bv_owned(s, x, y) then return false; end if;
    if exists (select 1 from jsonb_array_elements(coalesce(s->'objs', '[]')) e
      where coalesce((e->>'id')::int, -1) <> coalesce(ignore, -2)
        and cfg->'buildings'->(e->>'t')->>'mini' is null
        and x >= (e->>'x')::int and x < (e->>'x')::int + public.bv_w(cfg, e)
        and y >= (e->>'y')::int and y < (e->>'y')::int + public.bv_h(cfg, e)) then return false; end if;
    return public.bv_slot(s, cfg, x, y, ignore) is not null;
  end if;
  bw := coalesce((b->>'w')::int, 1); bh := coalesce((b->>'h')::int, 1);
  if coalesce(r, 0) = 1 then i := bw; bw := bh; bh := i; end if;
  for j in 0 .. bh - 1 loop
    for i in 0 .. bw - 1 loop
      if not public.bv_owned(s, x + i, y + j) then return false; end if;
      if public.bv_occ(s, cfg, x + i, y + j, ignore) is not null then return false; end if;
      if i > 0 and f ? ('b:' || (x + i) || ':' || (y + j)) then return false; end if;
      if j > 0 and f ? ('a:' || (x + i) || ':' || (y + j)) then return false; end if;
    end loop;
  end loop;
  return true;
end $$;

revoke execute on function public.bv_w(jsonb, jsonb), public.bv_h(jsonb, jsonb),
  public.bv_canplace(jsonb, jsonb, text, int, int, int, int), public.bv_occ(jsonb, jsonb, int, int, int) from public, anon, authenticated;

-- act(): taşımada döndürme hesaba katılır; yeni işlem rot
do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$if not public.bv_canplace(s, cfg, o->>'t', x, y, (o->>'id')::int) then raise exception 'yer'; end if;$q$;
  a2 text := $q$      elsif k = 'del' then
$q$;
begin
  if position(a1 in d) = 0 or position(a2 in d) = 0 then raise exception 'act tanimi beklenen gibi degil'; end if;
  d := replace(d, a1, $q$if not public.bv_canplace(s, cfg, o->>'t', x, y, (o->>'id')::int, coalesce((o->>'r')::int, 0)) then raise exception 'yer'; end if;$q$);
  d := replace(d, a2, $q$      elsif k = 'rot' then
        i := public.bv_obj(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i; b := cfg->'buildings'->(o->>'t');
        if b is null or b->>'wild' is not null or o->>'t' = 'field' then raise exception 'gecersiz'; end if;
        n := 1 - coalesce((o->>'r')::int, 0);
        if not public.bv_canplace(s, cfg, o->>'t', (o->>'x')::int, (o->>'y')::int, (o->>'id')::int, n) then raise exception 'yer'; end if;
        s := jsonb_set(s, array['objs', i::text], case when n = 1 then o || '{"r":1}'::jsonb else o - 'r' end);

$q$ || a2);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
