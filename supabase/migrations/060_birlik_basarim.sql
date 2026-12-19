-- 060: Birlik başarımları (seviye 40): Birlik ruhu (başarılan görev), Birlik emekçisi (getirilen ürün),
-- Görevin yıldızı (bir görevde en çok ürünü getiren), Kalabalık ocak (birliğin ulaştığı üye sayısı; en yüksek değer saklanır).
-- 'birlik_mvp' ve 'birlik_uye' ödül alınırken (act > blclaim) yazılır.

create or replace function public.bl_reward(who uuid, gid bigint) returns jsonb language plpgsql set search_path to '' as $$
declare G record; r jsonb; mine int; top int; nm int;
begin
  select * into G from public.birlik_gorev where id = gid;
  if G.id is null then raise exception 'gecersiz'; end if;
  if G.done_at is null and G.ends > now() then raise exception 'suruyor'; end if;
  perform 1 from public.birlik_katki where gorev = gid and uid = who and not claimed for update;
  if not found then raise exception 'alindi'; end if;
  r := public.bl_calc(gid, who);
  update public.birlik_katki set claimed = true where gorev = gid and uid = who;
  select max((select coalesce(sum(value::int), 0) from jsonb_each_text(prog))) into top from public.birlik_katki where gorev = gid;
  mine := (r->>'n')::int;
  select count(*) into nm from public.birlik_uyeler where birlik = G.birlik;
  return r || jsonb_build_object('mvp', (r->>'ok')::boolean and mine > 0 and mine >= top, 'uye', nm);
end $$;
revoke all on function public.bl_reward(uuid, bigint) from public, anon, authenticated;

do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a text := $q$        if (tmp->>'ok')::boolean then s := public.bv_stat(s, 'birlik', 1); end if;
$q$;
begin
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'act tanimi beklenen gibi degil'; end if;
  d := replace(d, a, a || $q$        if (tmp->>'mvp')::boolean then s := public.bv_stat(s, 'birlik_mvp', 1); end if;
        if (tmp->>'ok')::boolean and (tmp->>'uye')::int > coalesce((s->'stats'->>'birlik_uye')::int, 0) then
          s := jsonb_set(s, '{stats}', public.bv_jobj(s->'stats') || jsonb_build_object('birlik_uye', (tmp->>'uye')::int));
        end if;
$q$);
  execute d;
end $do$;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;

update public.game_config set data = jsonb_set(data, '{ach}', (data->'ach') || $j$[
  {"k": "birlik", "n": "Birlik ruhu", "d": "Birlik görevini başarıyla bitir", "s": "birlik", "ic": "box", "lv": 40, "t": [1, 5, 15, 30, 60]},
  {"k": "birlik_hasat", "n": "Birlik emekçisi", "d": "Birlik görevine ürün getir", "s": "birlik_hasat", "ic": "seftali", "lv": 40, "t": [50, 250, 750, 2000, 5000]},
  {"k": "birlik_mvp", "n": "Görevin yıldızı", "d": "Başarılan bir birlik görevinde en çok ürünü sen getir", "s": "birlik_mvp", "ic": "bal", "lv": 40, "t": [1, 3, 10, 25, 50]},
  {"k": "birlik_uye", "n": "Kalabalık ocak", "d": "Birliğin üye sayısını büyüt (görev ödülü alınırken sayılır)", "s": "birlik_uye", "ic": "alpakayunu", "lv": 40, "t": [10, 15, 20, 25, 30]}
]$j$::jsonb) || jsonb_build_object('version', (data->>'version')::int + 1);
