-- 070: Koleksiyon sezonu bitiş tarihi (bitis, 'YYYY-AA-GG', Türkiye günü; boşsa süresiz).
-- Bitişten sonra parça çıkmaz: kol_drop 'kolb' döner. Çikolata koleksiyonu etkinlikle aynı gün biter.
update public.game_config g set data = jsonb_set(g.data, '{kol,liste}', (
    select jsonb_agg(case when e->>'id' = 'cikolata' and not (e ? 'bitis') then e || '{"bitis":"2027-01-15"}' else e end)
    from jsonb_array_elements(g.data->'kol'->'liste') e))
  || jsonb_build_object('version', (g.data->>'version')::int + 1)
where id = 1 and g.data ? 'kol';

do $$ declare d text := pg_get_functiondef('public.kol_drop(jsonb,jsonb,text,numeric)'::regprocedure);
  a text := '  st := public.bv_jobj(public.bv_jobj(s->''kol'')->(C->>''id''));';
begin
  if position('kolb' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'kol_desen'; end if;
  execute replace(d, a, '  if coalesce(C->>''bitis'', '''') <> '''' and public.today_tr() > (C->>''bitis'')::date then
    return jsonb_build_object(''s'', s, ''r'', jsonb_build_object(''k'', ''kolb''));
  end if;
' || a);
end $$;
revoke execute on function public.kol_drop(jsonb, jsonb, text, numeric) from public, anon, authenticated;
