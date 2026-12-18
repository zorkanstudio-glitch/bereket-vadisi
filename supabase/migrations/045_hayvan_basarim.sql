-- 045: Kümes/ahır kalkınca yumurta ve süt doğrudan hayvandan toplanıyor ama 'pick' başarım sayacını artırmıyordu.
-- pick artık p_<ürün> sayacını artırır. Yumurta/süt başarım hedefleri büyütüldü, açıklamalar düzeltildi.
do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$        s := public.bv_give(s, b->>'fruit', n);
$q$;
begin
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'act tanimi beklenen gibi degil'; end if;
  d := replace(d, a1, a1 || $q$        s := public.bv_stat(s, 'p_' || (b->>'fruit'), n);
$q$);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;

update public.game_config set data = jsonb_set(data, '{ach}', (
  select jsonb_agg(case e->>'k'
    when 'yumurta' then e || '{"d": "Tavuklarından yumurta topla", "t": [20, 100, 250, 500, 1000]}'::jsonb
    when 'sut' then e || '{"d": "İneklerinden süt topla", "t": [10, 50, 150, 300, 600]}'::jsonb
    else e end order by o)
  from jsonb_array_elements(data->'ach') with ordinality x(e, o))) || jsonb_build_object('version', (data->>'version')::int + 1);
