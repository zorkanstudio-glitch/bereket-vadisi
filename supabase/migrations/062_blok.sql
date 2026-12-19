-- 062: Seviye 15 otomasyonu. Modern yol: traktör, Köy yolu: köylü işçi. İşlev aynı:
-- 2×2 tarlayı tek işte (1 sn) hasat eder ya da eker. Kare başı ücret (benzin / yevmiye gibi gösterilir).
-- Hasat ve ekim yine 'harvest' / 'plant' işlemleriyle gelir; ücret ayrı 'isci' işlemiyle düşülür.
update public.game_config set data = data
  || jsonb_build_object('blok', jsonb_build_object('lv', 15, 'ucret', 5, 'n', 2))
  || jsonb_build_object('path', coalesce(data->'path', '{}') || jsonb_build_object('15',
       jsonb_build_object('n', 'Traktör / Köylü işçi', 'd', '2×2 tarlayı tek dokunuşta hasat et ya da ek', 'ic', 'blok')))
  || jsonb_build_object('version', (data->>'version')::int + 1);

do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$      elsif k = 'trclaim' then
$q$;
begin
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'act tanimi beklenen gibi degil'; end if;
  d := replace(d, a1, $q$      elsif k = 'isci' then
        n := (op->>'n')::int;
        if (s->>'lv')::int < coalesce((cfg->'blok'->>'lv')::int, 15) then raise exception 'seviye'; end if;
        x := greatest(coalesce((cfg->'blok'->>'n')::int, 2), 1);
        if n is null or n < 1 or n > x * x then raise exception 'gecersiz'; end if;
        cost := n * coalesce((cfg->'blok'->>'ucret')::bigint, 5);
        if (s->>'coins')::bigint < cost then raise exception 'altin'; end if;
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint - cost));
        s := public.bv_stat(s, 'blok', n);
$q$ || a1);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
