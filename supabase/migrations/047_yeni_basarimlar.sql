-- 047: Yeni başarımlar. Sayaçlar: mk_<makine> (makineden toplanan ürün), order (teslim edilen sipariş).
-- lv: başarım o seviyeden önce listede görünmez.
do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$          s := public.bv_stat(s, 'p_' || (e->>'i'), (e->>'q')::int);
$q$;
  a2 text := $q$        s := jsonb_set(s, array['orders', n::text], public.bv_orderwait(e, cfg, nowms));
        nprod := nprod + 1;
$q$;
  a text;
begin
  foreach a in array array[a1, a2] loop
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'act tanimi beklenen gibi degil: %', a; end if;
  end loop;
  d := replace(d, a1, a1 || $q$          s := public.bv_stat(s, 'mk_' || (o->>'t'), (e->>'q')::int);
$q$);
  d := replace(d, a2, a2 || $q$        s := public.bv_stat(s, 'order', 1);
$q$);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;

update public.game_config set data = jsonb_set(data, '{ach}', (data->'ach') || $j$[
  {"k": "order", "n": "Sipariş ustası", "d": "Panodaki siparişleri teslim et", "s": "order", "ic": "coin", "t": [5, 25, 75, 200, 500]},
  {"k": "firin", "n": "Fırıncı", "d": "Fırından ürün al", "s": "mk_firin", "ic": "ekmek", "lv": 6, "t": [5, 25, 100, 250, 500]},
  {"k": "mandira", "n": "Peynirci", "d": "Mandıradan ürün al", "s": "mk_mandira", "ic": "peynir", "lv": 12, "t": [5, 25, 100, 250, 500]},
  {"k": "yun", "n": "Çoban", "d": "Koyunlarından yün kırk", "s": "p_yun", "ic": "yun", "lv": 15, "t": [5, 25, 75, 150, 300]},
  {"k": "dokuma", "n": "Dokumacı", "d": "Dokuma tezgâhından ürün al", "s": "mk_dokuma", "ic": "kazak", "lv": 18, "t": [5, 25, 100, 250, 500]},
  {"k": "bal", "n": "Arıcı", "d": "Arı kovanlarından bal topla", "s": "p_bal", "ic": "bal", "lv": 21, "t": [5, 25, 75, 150, 300]},
  {"k": "recel", "n": "Reçelci", "d": "Reçel evinden ürün al", "s": "mk_recel", "ic": "cilekreceli", "lv": 24, "t": [5, 25, 100, 250, 500]},
  {"k": "kecisutu", "n": "Keçi sütü", "d": "Keçilerinden süt topla", "s": "p_kecisutu", "ic": "kecisutu", "lv": 27, "t": [10, 50, 150, 300, 600]},
  {"k": "sikma", "n": "Meyve suyu ustası", "d": "Meyve sıkma evinden ürün al", "s": "mk_sikma", "ic": "elmasuyu", "lv": 30, "t": [5, 25, 100, 250, 500]},
  {"k": "ordekyumurtasi", "n": "Ördek yumurtası", "d": "Ördeklerinden yumurta topla", "s": "p_ordekyumurtasi", "ic": "ordekyumurtasi", "lv": 33, "t": [20, 100, 250, 500, 1000]},
  {"k": "salca", "n": "Salçacı", "d": "Salça evinden ürün al", "s": "mk_salca", "ic": "domatessalcasi", "lv": 36, "t": [5, 25, 100, 250, 500]},
  {"k": "alpakayunu", "n": "Alpaka yünü", "d": "Alpakalarından yün topla", "s": "p_alpakayunu", "ic": "alpakayunu", "lv": 39, "t": [5, 25, 75, 150, 300]}
]$j$::jsonb) || jsonb_build_object('version', (data->>'version')::int + 1);
