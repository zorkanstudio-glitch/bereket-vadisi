-- 019: Yol seçimi. 10. seviyeye gelen oyuncu iki mimari tarzdan birini seçer: köy (geleneksel) ya da modern.
-- Seçim yalnızca binaların görünüşünü değiştirir; ekonomi, üretim ve süreler aynıdır. Seçim kalıcıdır.
-- Kayıtta data.style = 'koy' | 'modern' (yoksa henüz seçilmedi). Yalnızca act() içindeki style işlemi yazabilir.

update public.game_config set
  data = jsonb_set(jsonb_set(data, '{economy,styleLv}', '10'), '{styles}', $s${
    "koy": {"n": "Köy Birliği", "d": "Taş temeller, ahşap kirişler, kiremit çatılar ve çiçekli pencereler. Vadinin eski usulü."},
    "modern": {"n": "Vadi Tarım A.Ş.", "d": "Çelik, cam ve beton. Düz çatılar, güneş panelleri ve parlak sac duvarlar."}
  }$s$::jsonb),
  doc = doc || jsonb_build_object('styles',
    'Yol seçimi: economy.styleLv seviyesine gelen oyuncu bunlardan birini seçer (n: ad, d: açıklama). Yalnızca binaların görünüşü değişir, seçim kalıcıdır. Kayıtta data.style. Çizim: game.js > STY ve SK.')
where id = 1;

-- saves_guard: style istemciden değiştirilemez
do $do$
declare d text := pg_get_functiondef('public.saves_guard()'::regprocedure);
  a1 text := $q$'orders', coalesce(old.data->'orders', '[]'));$q$;
begin
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'saves_guard beklenen gibi degil'; end if;
  d := replace(d, a1, $q$'orders', coalesce(old.data->'orders', '[]'), 'style', old.data->'style');$q$);
  execute d;
end $do$;

-- act(): yeni işlem style {s}; dönüşte style
do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$      elsif k = 'rot' then
$q$;
  a2 text := $q$'orders', s->'orders', 'rej', rej);$q$;
begin
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1
    or (length(d) - length(replace(d, a2, ''))) / length(a2) <> 1 then raise exception 'act tanimi beklenen gibi degil'; end if;
  d := replace(d, a1, $q$      elsif k = 'style' then
        if coalesce(s->>'style', '') <> '' then raise exception 'secildi'; end if;
        if coalesce((s->>'lv')::int, 1) < coalesce((cfg->'economy'->>'styleLv')::int, 10) then raise exception 'seviye'; end if;
        if cfg->'styles'->(op->>'s') is null then raise exception 'gecersiz'; end if;
        s := jsonb_set(s, '{style}', to_jsonb(op->>'s'));

$q$ || a1);
  d := replace(d, a2, $q$'orders', s->'orders', 'style', s->'style', 'rej', rej);$q$);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
