-- 026: Ödüllü reklam (yalnızca telefon uygulamasında, oyuncu isterse). Reklam izleyen oyuncu çürümüş bir ekini ücretsiz canlandırır.
-- Günde en çok ads.max kez (Türkiye günü). Kayıtta data.ads = {d: 'YYYY-MM-DD', n: o gün izlenen}. Yalnızca act() yazar.
-- Op 'adrev' {id}: brev ile aynı, BV yerine günlük reklam hakkından düşer.

update public.game_config set
  data = data || jsonb_build_object('ads', '{"max": 5}'::jsonb, 'version', coalesce((data->>'version')::int, 0) + 1),
  doc = doc || jsonb_build_object('ads', 'Ödüllü reklam. max: bir oyuncunun günde izleyebileceği en çok reklam (her biri bir çürümüş ekini ücretsiz canlandırır). 0 yazılırsa reklam düğmesi gösterilmez.')
where id = 1;

do $do$
declare d text := pg_get_functiondef('public.saves_guard()'::regprocedure);
  a1 text := $q$'ach', old.data->'ach');$q$;
begin
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'saves_guard beklenen gibi degil'; end if;
  execute replace(d, a1, $q$'ach', old.data->'ach', 'ads', old.data->'ads');$q$);
end $do$;

do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$      elsif k = 'brev' then
$q$;
  a2 text := $q$'ach', coalesce(s->'ach', '{}'), 'rej', rej);$q$;
  a text;
begin
  foreach a in array array[a1, a2] loop
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'act tanimi beklenen gibi degil: %', a; end if;
  end loop;
  d := replace(d, a1, $q$      elsif k = 'adrev' then
        i := public.bv_obj(s, (op->>'id')::int);
        if i is null then raise exception 'gecersiz'; end if;
        o := s->'objs'->i;
        if o->>'t' <> 'field' then raise exception 'gecersiz'; end if;
        cr := cfg->'crops'->(o->>'crop');
        if cr is null or o->>'pt' is null then raise exception 'bos'; end if;
        grow := (cr->>'t')::bigint * 1000; rot := coalesce((cr->>'rot')::bigint, (cr->>'t')::bigint) * 1000;
        if nowms - (o->>'pt')::bigint < grow + rot - 3000 then raise exception 'curumemis'; end if;
        n := case when s->'ads'->>'d' = dd::text then coalesce((s->'ads'->>'n')::int, 0) else 0 end;
        if n >= coalesce((cfg->'ads'->>'max')::int, 5) then raise exception 'sinir'; end if;
        s := jsonb_set(s, '{ads}', jsonb_build_object('d', dd::text, 'n', n + 1));
        s := jsonb_set(s, array['objs', i::text], o || jsonb_build_object('pt', nowms - grow));

$q$ || a1);
  d := replace(d, a2, $q$'ach', coalesce(s->'ach', '{}'), 'ads', coalesce(s->'ads', '{}'), 'rej', rej);$q$);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
