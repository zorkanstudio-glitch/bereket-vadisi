-- 055: Çark oyuncunun 5. gününde değil 5. seviyesinde açılır.

update public.game_config set data = jsonb_set(data, '{wheel}', ((data->'wheel') - 'day') || '{"lv": 5}'::jsonb) || jsonb_build_object('version', (data->>'version')::int + 1);

create or replace function public.wheel_info() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := auth.uid(); s jsonb; cfg jsonb; dd date := public.today_tr(); need int;
begin
  if me is null then raise exception 'oturum'; end if;
  select data into s from public.saves where id = me;
  select data into cfg from public.game_config where id = 1;
  need := coalesce((cfg->'wheel'->>'lv')::int, 5);
  return jsonb_build_object('lv', need, 'open', coalesce((s->>'lv')::int, 1) >= need,
    'spun', public.bv_jobj(s->'wheel')->>'d' = dd::text, 'last', public.bv_jobj(s->'wheel'),
    'next', (extract(epoch from ((dd + 1)::timestamp at time zone 'Europe/Istanbul')) * 1000)::bigint, 'now', public.bv_now_ms(),
    'segs', public.wheel_segs(me, s, cfg, dd));
end $$;
revoke all on function public.wheel_info() from public, anon;
grant execute on function public.wheel_info() to authenticated;

do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a text := $q$if public.wheel_day(uid) < (cfg->'wheel'->>'day')::int then raise exception 'cark_kapali'; end if;$q$;
begin
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'act: çark kontrolü bulunamadı'; end if;
  d := replace(d, a, $q$if coalesce((s->>'lv')::int, 1) < coalesce((cfg->'wheel'->>'lv')::int, 5) then raise exception 'cark_kapali'; end if;$q$);
  execute d;
end $do$;
revoke all on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
