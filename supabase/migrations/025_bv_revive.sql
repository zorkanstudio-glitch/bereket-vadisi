-- 025: Çürümüş ekini BV ile canlandırma. Komşu beklemek zorunda kalmadan oyuncu ya temizler ya da bv.revive BV öder.
-- Op 'brev' {id}: tarla çürümüşse (pt + t + rot geçmiş) bv.revive BV düşer ve ekin yeniden hasada hazır olur (pt = şimdi - t).

update public.game_config set
  data = jsonb_set(data, '{bv}', coalesce(data->'bv', '{}'::jsonb) || '{"revive": 1}'::jsonb)
       || jsonb_build_object('version', coalesce((data->>'version')::int, 0) + 1),
  doc = doc || jsonb_build_object('bv',
    'BV (premium para). lv: her seviye atlamada verilen BV; lv5: 5''in katı seviyelerde (lv yerine) verilen BV; kervan: bütün sandıklar yüklenince verilen BV; rush: hızlandırmada 1 BV''nin karşılığı olan kalan süre (sn); revive: çürümüş bir ekini kendin canlandırmanın BV bedeli. BV ile alınan süslerde buildings > bvc fiyattır (c = 0 olmalı). Kayıtta data.bv.')
where id = 1;

do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$      elsif k = 'rush' then
$q$;
begin
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'act tanimi beklenen gibi degil: %', a1; end if;
  d := replace(d, a1, $q$      elsif k = 'brev' then
        i := public.bv_obj(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i;
        if o->>'t' <> 'field' then raise exception 'gecersiz'; end if;
        cr := cfg->'crops'->(o->>'crop');
        if cr is null or o->>'pt' is null then raise exception 'bos'; end if;
        grow := (cr->>'t')::bigint * 1000; rot := coalesce((cr->>'rot')::bigint, (cr->>'t')::bigint) * 1000;
        if nowms - (o->>'pt')::bigint < grow + rot - 3000 then raise exception 'curumemis'; end if;
        n := greatest(0, coalesce((cfg->'bv'->>'revive')::int, 1));
        if coalesce((s->>'bv')::int, 0) < n then raise exception 'bv'; end if;
        s := jsonb_set(s, '{bv}', to_jsonb(coalesce((s->>'bv')::int, 0) - n));
        s := jsonb_set(s, array['objs', i::text], o || jsonb_build_object('pt', nowms - grow));

$q$ || a1);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
