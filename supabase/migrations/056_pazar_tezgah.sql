-- 056: Pazar tezgâhı seviyeye bağlı. Başlangıçta 1 tezgâh, her 5 seviyede +1 (5. seviyede 2, 10'da 3 …). Bir tezgâha en fazla 10 ürün (maxQ).

update public.game_config set data = jsonb_set(data, '{market}', (data->'market') || '{"slots": 1, "slotEvery": 5, "maxQ": 10}'::jsonb) || jsonb_build_object('version', (data->>'version')::int + 1);

do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a text := $q$>= (mk->>'slots')::int then raise exception 'tezgah_dolu'; end if;$q$;
begin
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'act: tezgah kontrolü bulunamadı'; end if;
  d := replace(d, a, $q$>= coalesce((mk->>'slots')::int, 1) + coalesce((s->>'lv')::int, 1) / greatest(coalesce((mk->>'slotEvery')::int, 5), 1) then raise exception 'tezgah_dolu'; end if;$q$);
  execute d;
end $do$;
revoke all on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
