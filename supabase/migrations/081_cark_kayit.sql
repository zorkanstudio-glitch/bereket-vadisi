-- Çark sonuçlarının kaydı: wheel.log içinde son 14 çevirme {t: zaman (ms), r: çıkan dilim}. Kayıtlar › Hediyeler'de gösterilir.
do $m$
declare src text;
begin
  src := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  if position($q$s := jsonb_set(s, '{wheel}', jsonb_build_object('d', dd::text, 'i', i));$q$ in src) = 0 then raise exception 'a1'; end if;
  src := replace(src, $q$s := jsonb_set(s, '{wheel}', jsonb_build_object('d', dd::text, 'i', i));$q$,
    $q$s := jsonb_set(s, '{wheel}', jsonb_build_object('d', dd::text, 'i', i, 'log',
          coalesce((select jsonb_agg(x.v order by x.n) from jsonb_array_elements(coalesce(public.bv_jobj(s->'wheel')->'log', '[]'::jsonb)) with ordinality x(v, n)
                    where x.n > jsonb_array_length(coalesce(public.bv_jobj(s->'wheel')->'log', '[]'::jsonb)) - 13), '[]'::jsonb)
          || jsonb_build_array(jsonb_build_object('t', nowms, 'r', e))));$q$);
  execute src;
end $m$;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
