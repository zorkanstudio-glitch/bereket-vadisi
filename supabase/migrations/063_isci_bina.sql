-- 063: Traktör (Modern) / Köylü kulübesi (Köy) çiftliğe yerleştirilen 2×1 yapı oldu (döndürülünce 1×2).
-- Seviye 15, en fazla 1 tane. 2×2 blok hasat/ekim yalnızca çiftlikte bu yapı varken çalışır.
update public.game_config set data = jsonb_set(data, '{buildings,isci}', jsonb_build_object(
    'n', 'Traktör / Köylü kulübesi', 'cat', 'bld', 'w', 2, 'h', 1, 'c', 500, 'lv', 15, 'max', 1, 'xp', 10, 'H', 30))
  || jsonb_build_object('path', (data->'path') - '15')
  || jsonb_build_object('version', (data->>'version')::int + 1);

do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$        if (s->>'lv')::int < coalesce((cfg->'blok'->>'lv')::int, 15) then raise exception 'seviye'; end if;
$q$;
begin
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'act tanimi beklenen gibi degil'; end if;
  d := replace(d, a1, a1 || $q$        if not exists (select 1 from jsonb_array_elements(s->'objs') e2 where e2->>'t' = 'isci') then raise exception 'isci_yok'; end if;
$q$);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
