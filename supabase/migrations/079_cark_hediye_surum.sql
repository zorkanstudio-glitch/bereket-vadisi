-- Hediye paketi dilimi yalnızca onu tanıyan oyun sürümüne gösterilir (eski sürüm çarkı eskisi gibi görür ve çevirir).
-- Yeni sürüm wheel_info(v => 1) çağırır ve act > wheel işlemine "v":1 ekler.
do $m$
declare src text;
begin
  src := pg_get_functiondef('public.wheel_segs(uuid,jsonb,jsonb,date)'::regprocedure);
  if position($q$  for seg in select value from jsonb_array_elements(cfg->'wheel'->'segs') loop$q$ in src) = 0 then raise exception 'w1'; end if;
  src := replace(src, $q$  for seg in select value from jsonb_array_elements(cfg->'wheel'->'segs') loop$q$,
    $q$  for seg in select value from jsonb_array_elements(cfg->'wheel'->'segs') where value->>'k' <> 'gift' or coalesce(current_setting('bv.whv', true), '') = '1' loop$q$);
  execute src;

  src := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  if (length(src) - length(replace(src, $q$        tmp := public.wheel_segs(uid, s, cfg, dd);$q$, ''))) / length($q$        tmp := public.wheel_segs(uid, s, cfg, dd);$q$) <> 1 then raise exception 'a1'; end if;
  src := replace(src, $q$        tmp := public.wheel_segs(uid, s, cfg, dd);$q$,
    $q$        perform set_config('bv.whv', case when op->>'v' = '1' then '1' else '' end, true);
        tmp := public.wheel_segs(uid, s, cfg, dd);$q$);
  execute src;
end $m$;

create or replace function public.wheel_info(v int)
returns jsonb language plpgsql security definer set search_path to '' as $f$
begin
  perform set_config('bv.whv', case when v >= 1 then '1' else '' end, true);
  return public.wheel_info();
end $f$;
revoke execute on function public.wheel_info(int) from public, anon;
grant execute on function public.wheel_info(int) to authenticated;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
