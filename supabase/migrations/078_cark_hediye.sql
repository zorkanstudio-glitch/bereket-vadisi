-- Çarka "Hediye paketi" dilimi: arkadaş hediyesiyle aynı paket, gelen hediyelere düşer.
-- Göndereni de alıcısı da oyuncunun kendisidir (from_id = to_id); günlük 10 açma hakkından ve 30 gönderme sınırından düşmez.
do $m$
declare src text;
begin
  src := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  if position($q$(select count(*) from public.gifts where from_id = uid and day = dd) >= coalesce((cfg->'gifts'->>'sendMax')::int, 30)$q$ in src) = 0 then raise exception 'a1'; end if;
  src := replace(src, $q$(select count(*) from public.gifts where from_id = uid and day = dd) >= coalesce((cfg->'gifts'->>'sendMax')::int, 30)$q$,
                      $q$(select count(*) from public.gifts where from_id = uid and to_id <> uid and day = dd) >= coalesce((cfg->'gifts'->>'sendMax')::int, 30)$q$);
  if position($q$if (select count(*) from public.gifts where to_id = uid and opened and (t at time zone 'Europe/Istanbul')::date = dd) >= coalesce((cfg->'gifts'->>'openMax')::int, 10) then raise exception 'sinir'; end if;$q$ in src) = 0 then raise exception 'a2'; end if;
  src := replace(src, $q$if (select count(*) from public.gifts where to_id = uid and opened and (t at time zone 'Europe/Istanbul')::date = dd) >= coalesce((cfg->'gifts'->>'openMax')::int, 10) then raise exception 'sinir'; end if;$q$,
                      $q$if G.from_id <> uid and (select count(*) from public.gifts where to_id = uid and from_id <> uid and opened and (t at time zone 'Europe/Istanbul')::date = dd) >= coalesce((cfg->'gifts'->>'openMax')::int, 10) then raise exception 'sinir'; end if;$q$);
  if position($q$        else s := public.bv_boxadd(s, e->>'t', (e->>'n')::int); end if;
        s := jsonb_set(s, '{wheel}'$q$ in src) = 0 then raise exception 'a3'; end if;
  src := replace(src, $q$        else s := public.bv_boxadd(s, e->>'t', (e->>'n')::int); end if;
        s := jsonb_set(s, '{wheel}'$q$, $q$        elsif e->>'k' = 'gift' then insert into public.gifts(from_id, to_id, day) values (uid, uid, dd) on conflict do nothing;
        else s := public.bv_boxadd(s, e->>'t', (e->>'n')::int); end if;
        s := jsonb_set(s, '{wheel}'$q$);
  execute src;

  src := pg_get_functiondef('public.wheel_segs(uuid,jsonb,jsonb,date)'::regprocedure);
  if position($q$    elsif seg->>'k' = 'bv' then$q$ in src) = 0 then raise exception 'w1'; end if;
  src := replace(src, $q$    elsif seg->>'k' = 'bv' then$q$, $q$    elsif seg->>'k' = 'gift' then
      seg := jsonb_build_object('k', 'gift', 'w', seg->'w', 'n', 1);
    elsif seg->>'k' = 'bv' then$q$);
  execute src;
end $m$;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
