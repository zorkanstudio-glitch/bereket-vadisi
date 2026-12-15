-- 027: Başarım ödülünün tekrar tekrar alınabilmesi hatası.
-- Sebep: saves_guard, kayıtta hiç olmayan 'stats' / 'ach' alanını JSON null olarak yazıyordu; ardından
-- coalesce(s->'ach', '{}') JSON null'u yakalamadığı için 'null' || {...} bir diziye dönüştü ve kademe hep 0 okundu.
-- Düzeltme: nesne beklenen yerlerde bv_jobj (nesne değilse {}), saves_guard eksik alanları {} yazar, bozuk kayıtlar onarılır.

create or replace function public.bv_jobj(j jsonb) returns jsonb language sql immutable set search_path to '' as
$$ select case when jsonb_typeof(j) = 'object' then j else '{}'::jsonb end $$;

create or replace function public.bv_stat(s jsonb, k text, n integer) returns jsonb language sql immutable set search_path to '' as
$$ select jsonb_set(s, '{stats}', public.bv_jobj(s->'stats') || jsonb_build_object(k, coalesce((public.bv_jobj(s->'stats')->>k)::bigint, 0) + n)) $$;

do $do$
declare d text := pg_get_functiondef('public.saves_guard()'::regprocedure);
  a1 text := $q$'stats', old.data->'stats', 'ach', old.data->'ach', 'ads', old.data->'ads');$q$;
begin
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'saves_guard beklenen gibi degil'; end if;
  execute replace(d, a1, $q$'stats', public.bv_jobj(old.data->'stats'), 'ach', public.bv_jobj(old.data->'ach'), 'ads', public.bv_jobj(old.data->'ads'));$q$);
end $do$;

do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$        n := coalesce((s->'ach'->>(op->>'k'))::int, 0);$q$;
  a2 text := $q$s := jsonb_set(tmp->'s', '{ach}', coalesce(s->'ach', '{}') || jsonb_build_object(op->>'k', n + 1));$q$;
  a3 text := $q$'stats', coalesce(s->'stats', '{}'), 'ach', coalesce(s->'ach', '{}'),$q$;
  a text;
begin
  foreach a in array array[a1, a2, a3] loop
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'act tanimi beklenen gibi degil: %', a; end if;
  end loop;
  d := replace(d, a1, $q$        n := coalesce((public.bv_jobj(s->'ach')->>(op->>'k'))::int, 0);$q$);
  d := replace(d, a2, $q$s := jsonb_set(tmp->'s', '{ach}', public.bv_jobj(s->'ach') || jsonb_build_object(op->>'k', n + 1));$q$);
  d := replace(d, a3, $q$'stats', public.bv_jobj(s->'stats'), 'ach', public.bv_jobj(s->'ach'),$q$);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;

-- bozulmuş kayıtları onar: dizi hâline gelmiş ach / stats içindeki her anahtarın en büyük değeri
select set_config('bv.rpc', '1', true);
update public.saves set data = jsonb_set(data, '{ach}', coalesce((
  select jsonb_object_agg(k, m) from (select e.key k, max(e.value::text::int) m from jsonb_array_elements(data->'ach') x, jsonb_each(x) e
    where jsonb_typeof(x) = 'object' group by e.key) q), '{}'))
where jsonb_typeof(data->'ach') = 'array';
update public.saves set data = jsonb_set(data, '{stats}', coalesce((
  select jsonb_object_agg(k, m) from (select e.key k, max(e.value::text::bigint) m from jsonb_array_elements(data->'stats') x, jsonb_each(x) e
    where jsonb_typeof(x) = 'object' group by e.key) q), '{}'))
where jsonb_typeof(data->'stats') = 'array';
update public.saves set data = data || '{"ach": {}}' where data ? 'ach' and jsonb_typeof(data->'ach') <> 'object';
update public.saves set data = data || '{"stats": {}}' where data ? 'stats' and jsonb_typeof(data->'stats') <> 'object';
