-- 023: Başarımlar. game_config > ach (liste) ve achR (kademe ödülleri).
-- Her başarımın 5 kademesi var (t: hedefler). İlerleme kayıttaki data.stats sayaçlarından okunur:
--   harvest: tarladan hasat edilen ürün adedi; tree: dikilen ağaç sayısı (toplam, kaldırılanlar dahil);
--   p_<ürün>: üretim binasından toplanan ürün adedi (p_sut: ahırdan süt, p_yumurta: kümesten yumurta).
-- Kademe ödülü elle alınır: act > ach {k}. Alınan kademe sayısı data.ach[k]. Ödül achR[kademe-1]: c altın, xp, bv.
-- Sayaçları ve ödülleri yalnızca act yazar (saves_guard korur). Sayaçlar bu sürümden itibaren sayılır; ağaç sayacı
-- mevcut oyuncularda çiftlikteki ağaç sayısıyla başlar.

update public.game_config set
  data = data || jsonb_build_object(
    'ach', $a$[
      {"k": "harvest", "n": "Hasat", "d": "Tarlalarından ürün hasat et", "s": "harvest", "ic": "bugday", "t": [10, 100, 200, 500, 1000]},
      {"k": "tree", "n": "Ağaç dikimi", "d": "Meyve ağacı dik", "s": "tree", "ic": "elma", "t": [1, 10, 20, 30, 50]},
      {"k": "sut", "n": "Süt üretimi", "d": "Ahırdan süt topla", "s": "p_sut", "ic": "sut", "t": [5, 10, 20, 40, 100]},
      {"k": "yumurta", "n": "Yumurta toplama", "d": "Kümesten yumurta topla", "s": "p_yumurta", "ic": "yumurta", "t": [5, 10, 20, 40, 100]}
    ]$a$::jsonb,
    'achR', $r$[{"c": 50, "xp": 10}, {"c": 100, "xp": 20, "bv": 1}, {"c": 200, "xp": 40, "bv": 2}, {"c": 400, "xp": 80, "bv": 3}, {"c": 800, "xp": 150, "bv": 5}]$r$::jsonb),
  doc = doc || jsonb_build_object('ach',
    'Başarımlar. k: anahtar; n: ad; d: açıklama; s: sayaç (harvest, tree ya da p_<ürün>); ic: ikon; t: 5 kademe hedefi. achR: kademe ödülleri (c altın, xp, bv), sırayla 1..5. kademe. Yeni başarım eklemek için listeye satır eklemek yeter (sayaç varsa).')
where id = 1;

create or replace function public.bv_stat(s jsonb, k text, n int) returns jsonb
  language sql immutable set search_path = '' as $$
  select jsonb_set(s, '{stats}', coalesce(s->'stats', '{}') || jsonb_build_object(k, coalesce((s->'stats'->>k)::bigint, 0) + n));
$$;
revoke execute on function public.bv_stat(jsonb, text, int) from public, anon, authenticated;

do $do$
declare d text := pg_get_functiondef('public.saves_guard()'::regprocedure);
  a1 text := $q$'daily', old.data->'daily');$q$;
begin
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'saves_guard beklenen gibi degil'; end if;
  d := replace(d, a1, $q$'daily', old.data->'daily', 'stats', old.data->'stats', 'ach', old.data->'ach');$q$);
  execute d;
end $do$;

do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$      elsif k = 'style' then
$q$;
  a2 text := $q$'daily', s->'daily', 'gres', gres, 'rej', rej);$q$;
  a3 text := $q$        s := public.bv_give(s, o->>'crop', n);
$q$;
  a4 text := $q$        if b->>'cat' = 'tree' then o := o || jsonb_build_object('pt', nowms); end if;
$q$;
  a5 text := $q$          s := public.bv_give(s, e->>'i', (e->>'q')::int);
$q$;
  a text;
begin
  foreach a in array array[a1, a2, a3, a4, a5] loop
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'act tanimi beklenen gibi degil: %', a; end if;
  end loop;
  d := replace(d, a1, $q$      elsif k = 'ach' then
        select x.value into e from jsonb_array_elements(cfg->'ach') x where x.value->>'k' = op->>'k';
        if e is null then raise exception 'gecersiz'; end if;
        n := coalesce((s->'ach'->>(op->>'k'))::int, 0);
        if n >= jsonb_array_length(e->'t') then raise exception 'tamam'; end if;
        if coalesce((s->'stats'->>(e->>'s'))::bigint, 0) < (e->'t'->>n)::bigint then raise exception 'eksik'; end if;
        tmp := public.bv_gift(s, cfg, coalesce(cfg->'achR'->n, '{}'));
        s := jsonb_set(tmp->'s', '{ach}', coalesce(s->'ach', '{}') || jsonb_build_object(op->>'k', n + 1));
        gres := gres || jsonb_build_array((tmp->'got') || jsonb_build_object('k', 'ach', 'a', op->>'k', 'n', n + 1));

$q$ || a1);
  d := replace(d, a2, $q$'daily', s->'daily', 'gres', gres, 'stats', coalesce(s->'stats', '{}'), 'ach', coalesce(s->'ach', '{}'), 'rej', rej);$q$);
  d := replace(d, a3, a3 || $q$        s := public.bv_stat(s, 'harvest', n);
$q$);
  d := replace(d, a4, a4 || $q$        if b->>'cat' = 'tree' then s := public.bv_stat(s, 'tree', 1); end if;
$q$);
  d := replace(d, a5, a5 || $q$          s := public.bv_stat(s, 'p_' || (e->>'i'), (e->>'q')::int);
$q$);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;

-- mevcut oyuncular: ağaç sayacı çiftlikteki ağaç sayısıyla başlar
select set_config('bv.rpc', '1', true);
update public.saves s set data = s.data || jsonb_build_object('stats', jsonb_build_object('tree',
  (select count(*) from jsonb_array_elements(coalesce(s.data->'objs', '[]')) o, public.game_config c
    where c.id = 1 and c.data->'buildings'->(o->>'t')->>'cat' = 'tree')))
where s.data->'stats' is null;
