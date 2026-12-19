-- 061: Birlik turnuvaları. Her Pazar 20:00 (TR) başlar, Cuma 20:00'de biter.
-- Lider hafta içinde birliğini kaydeder; başlangıçta kayıtlı birlikler üye sayısına göre (en fazla ±2 fark) 2–5'li gruplara eşleşir.
-- Her grupta 5 görev: 2 hasat (ekin/hayvan/ağaç), 2 üretim (atölye ürünü), 1 kervan sandığı ya da sipariş teslimi (haftaya göre).
-- Bir görevi ilk bitiren birlik, gruptaki birlik sayısı kadar puan alır; sonraki bitiren bir eksik … Puanı en yüksek birlik kazanır
-- (eşitlikte getirilen ürün bedeli). İlk 3 birlik getirdiği ürünlerin bedelinin %100 / %70 / %40'ını alır; her üye kendi katkısı kadar.
-- Zamanlayıcı yok: Pazar 20:00'den sonraki ilk oyun işlemi eşleştirmeyi yapar (tr_tick).

update public.game_config set data = data || jsonb_build_object(
  'turnuva', jsonb_build_object('basH', 164, 'sureH', 120, 'minB', 2, 'maxB', 5, 'fark', 2, 'oran', jsonb_build_array(1, 0.7, 0.4),
    'perVal', 2500, 'kvPer', 6, 'spPer', 8, 'hMax', 43200),
  'version', (data->>'version')::int + 1);

create table public.tr_hafta (hafta timestamptz primary key, at timestamptz not null default now());
create table public.tr_kayit (
  hafta timestamptz not null,
  birlik bigint not null references public.birlikler on delete cascade,
  at timestamptz not null default now(),
  durum text,
  primary key (hafta, birlik)
);
create table public.turnuvalar (
  id bigserial primary key,
  hafta timestamptz not null,
  starts timestamptz not null,
  ends timestamptz not null,
  gorevler jsonb not null,
  n int not null
);
create index turnuvalar_hafta on public.turnuvalar(hafta);
create table public.tr_birlik (
  turnuva bigint not null references public.turnuvalar on delete cascade,
  birlik bigint not null references public.birlikler on delete cascade,
  uye int not null,
  primary key (turnuva, birlik)
);
create index tr_birlik_b on public.tr_birlik(birlik);
create table public.tr_bitis (
  turnuva bigint not null references public.turnuvalar on delete cascade,
  idx int not null,
  birlik bigint not null references public.birlikler on delete cascade,
  at timestamptz not null default now(),
  puan int not null,
  primary key (turnuva, idx, birlik)
);
create table public.tr_katki (
  turnuva bigint not null references public.turnuvalar on delete cascade,
  birlik bigint not null,
  uid uuid not null references auth.users on delete cascade,
  prog jsonb not null default '{}',
  deger numeric not null default 0,
  claimed boolean not null default false,
  primary key (turnuva, birlik, uid)
);
create index tr_katki_uid on public.tr_katki(uid);
alter table public.tr_hafta enable row level security;
alter table public.tr_kayit enable row level security;
alter table public.turnuvalar enable row level security;
alter table public.tr_birlik enable row level security;
alter table public.tr_bitis enable row level security;
alter table public.tr_katki enable row level security;

-- En son turnuva başlangıcı (Pazartesi 00:00 TR + basH saat), şu andan önce
create or replace function public.tr_start(t timestamptz) returns timestamptz language plpgsql stable set search_path to '' as $$
declare l timestamp := t at time zone 'Europe/Istanbul'; s timestamp; h int;
begin
  select coalesce((data->'turnuva'->>'basH')::int, 164) into h from public.game_config where id = 1;
  s := date_trunc('week', l) + make_interval(hours => h);
  if s > l then s := s - interval '7 days'; end if;
  return s at time zone 'Europe/Istanbul';
end $$;

-- Görevler (grup tohumuna göre sabit). avgu: gruptaki ortalama üye sayısı; tek: kervan haftası mı
create or replace function public.tr_gorevler(seed text, avgu int, tek boolean) returns jsonb language plpgsql stable set search_path to '' as $$
declare cfg jsonb; tc jsonb; lv int; ph text[]; pu text[]; res jsonb := '[]'; pick text; used text[] := '{}'; i int; j int; p numeric; q int; tv numeric; pool text[]; kind text;
begin
  select data into cfg from public.game_config where id = 1; tc := cfg->'turnuva'; lv := coalesce((cfg->'birlik'->>'lv')::int, 40);
  select array_agg(k order by k) into ph from (
    select k from jsonb_each(cfg->'crops') e(k, v) where (v->>'lv')::int <= lv and (v->>'t')::int <= (tc->>'hMax')::int
    union
    select distinct v->>'fruit' from jsonb_each(cfg->'buildings') e(k, v)
      where v->>'cat' in ('animal', 'tree') and v ? 'fruit' and coalesce((v->>'lv')::int, 1) <= lv and coalesce((v->>'ft')::int, 0) <= (tc->>'hMax')::int
        and v->>'bvc' is null and v->>'wild' is null
  ) x(k) where coalesce((cfg->'items'->k->>'p')::numeric, 0) > 0;
  select array_agg(distinct r->>'o' order by r->>'o') into pu from jsonb_each(cfg->'buildings') e(k, v), jsonb_array_elements(coalesce(v->'R_', '[]')) r
    where coalesce((v->>'lv')::int, 1) <= lv and coalesce((r->>'lv')::int, 1) <= lv and coalesce((cfg->'items'->(r->>'o')->>'p')::numeric, 0) > 0;
  for i in 0..3 loop
    if i < 2 then pool := ph; kind := 'hasat'; else pool := pu; kind := 'uretim'; end if;
    j := 0; pick := null;
    while j < 60 loop
      pick := pool[1 + abs(hashtext(seed || ':' || i || ':' || j)) % array_length(pool, 1)];
      exit when not pick = any(used);
      j := j + 1;
    end loop;
    used := used || pick;
    p := (cfg->'items'->pick->>'p')::numeric; tv := (tc->>'perVal')::numeric / p;
    q := greatest(3, case when tv < 20 then ceil(tv) else ceil(tv / 5) * 5 end::int) * greatest(avgu, 1);
    res := res || jsonb_build_array(jsonb_build_object('t', kind, 'i', pick, 'n', q));
  end loop;
  if tek then res := res || jsonb_build_array(jsonb_build_object('t', 'kervan', 'n', (tc->>'kvPer')::int * greatest(avgu, 1)));
  else res := res || jsonb_build_array(jsonb_build_object('t', 'siparis', 'n', (tc->>'spPer')::int * greatest(avgu, 1))); end if;
  return res;
end $$;

-- Eşleştirme: üye sayısına göre sırala, en fazla ±fark ve maxB'lik gruplar; tek kalanı komşu gruba al ya da bir üye ödünç ver
create or replace function public.tr_eslestir(S timestamptz) returns void language plpgsql set search_path to '' as $$
declare tc jsonb; b bigint[]; u int[]; grp int[]; cnt int; i int; gc int := 1; fst int := 1; sz int; maxb int; fark int; pv int; nx int; szp int; fstp int; szn int; lastn int;
  gg int; tid bigint; avgu int; wk int;
begin
  select data->'turnuva' into tc from public.game_config where id = 1; maxb := (tc->>'maxB')::int; fark := (tc->>'fark')::int;
  select array_agg(x.birlik order by x.u, hashtext(x.birlik::text || S::text)), array_agg(x.u order by x.u, hashtext(x.birlik::text || S::text)) into b, u
    from (select k.birlik, (select count(*)::int from public.birlik_uyeler m where m.birlik = k.birlik) u from public.tr_kayit k where k.hafta = S) x where x.u > 0;
  cnt := coalesce(array_length(b, 1), 0);
  if cnt = 0 then return; end if;
  grp := array_fill(0, array[cnt]); grp[1] := 1; sz := 1;
  for i in 2..cnt loop
    if sz >= maxb or u[i] - u[fst] > fark then gc := gc + 1; fst := i; sz := 1; else sz := sz + 1; end if;
    grp[i] := gc;
  end loop;
  -- tek kalan gruplar
  for i in 1..cnt loop
    gg := grp[i];
    if gg = 0 or (select count(*) from unnest(grp) z where z = gg) <> 1 then continue; end if;
    pv := case when i > 1 then grp[i - 1] else 0 end;
    nx := case when i < cnt then grp[i + 1] else 0 end;
    if pv > 0 then
      szp := (select count(*) from unnest(grp) z where z = pv);
      fstp := (select min(o) from unnest(grp) with ordinality t(z, o) where z = pv);
    end if;
    if nx > 0 then
      szn := (select count(*) from unnest(grp) z where z = nx);
      lastn := (select max(o) from unnest(grp) with ordinality t(z, o) where z = nx);
    end if;
    if pv > 0 and szp >= 3 and u[i] - u[i - 1] <= fark then grp[i - 1] := gg;
    elsif pv > 0 and szp < maxb and u[i] - u[fstp] <= fark then grp[i] := pv;
    elsif nx > 0 and szn < maxb and u[lastn] - u[i] <= fark then grp[i] := nx;
    else grp[i] := 0; end if;
  end loop;
  wk := (extract(epoch from S) / 604800)::int;
  for gg in select distinct z from unnest(grp) z where z > 0 order by 1 loop
    if (select count(*) from unnest(grp) z where z = gg) < (tc->>'minB')::int then
      for i in 1..cnt loop if grp[i] = gg then grp[i] := 0; end if; end loop;
      continue;
    end if;
    select round(avg(u[o]))::int into avgu from unnest(grp) with ordinality t(z, o) where z = gg;
    insert into public.turnuvalar(hafta, starts, ends, gorevler, n)
      values (S, S, S + make_interval(hours => (tc->>'sureH')::int), public.tr_gorevler(S::text || ':' || gg, avgu, wk % 2 = 0),
              (select count(*) from unnest(grp) z where z = gg))
      returning id into tid;
    for i in 1..cnt loop
      if grp[i] = gg then insert into public.tr_birlik(turnuva, birlik, uye) values (tid, b[i], u[i]); end if;
    end loop;
  end loop;
  for i in 1..cnt loop
    update public.tr_kayit set durum = case when grp[i] = 0 then 'yok' else 'var' end where hafta = S and birlik = b[i];
  end loop;
end $$;

create or replace function public.tr_tick() returns void language plpgsql set search_path to '' as $$
declare S timestamptz := public.tr_start(now());
begin
  if exists(select 1 from public.tr_hafta where hafta = S) then return; end if;
  perform pg_advisory_xact_lock(hashtext('tr_tick'));
  if exists(select 1 from public.tr_hafta where hafta = S) then return; end if;
  insert into public.tr_hafta(hafta) values (S);
  perform public.tr_eslestir(S);
end $$;

-- Sayım (act içinden). kind: hasat | uretim | kervan | siparis. val: getirilen ürünlerin bedeli (cnt adedin toplamı).
create or replace function public.tr_add(who uuid, kind text, item text, cnt int, val numeric) returns void language plpgsql set search_path to '' as $$
declare bid bigint; T record; i int; tk jsonb; need int; have numeric; inc int; f int;
begin
  if cnt is null or cnt <= 0 then return; end if;
  perform public.tr_tick();
  bid := public.bl_of(who);
  if bid is null then return; end if;
  select tu.* into T from public.turnuvalar tu join public.tr_birlik tb on tb.turnuva = tu.id
    where tb.birlik = bid and tu.starts <= now() and tu.ends > now() order by tu.id desc limit 1;
  if T.id is null then return; end if;
  for i in 0..jsonb_array_length(T.gorevler) - 1 loop
    tk := T.gorevler->i;
    if tk->>'t' <> kind or (tk ? 'i' and tk->>'i' is distinct from item) then continue; end if;
    perform 1 from public.tr_birlik where turnuva = T.id and birlik = bid for update;
    if exists(select 1 from public.tr_bitis where turnuva = T.id and idx = i and birlik = bid) then continue; end if;
    need := (tk->>'n')::int;
    select coalesce(sum((prog->>i::text)::numeric), 0) into have from public.tr_katki where turnuva = T.id and birlik = bid;
    inc := least(cnt, greatest(0, need - have)::int);
    if inc <= 0 then continue; end if;
    insert into public.tr_katki(turnuva, birlik, uid, prog, deger) values (T.id, bid, who, jsonb_build_object(i::text, inc), coalesce(val, 0) * inc / cnt)
      on conflict (turnuva, birlik, uid) do update set
        prog = public.tr_katki.prog || jsonb_build_object(i::text, coalesce((public.tr_katki.prog->>i::text)::int, 0) + inc),
        deger = public.tr_katki.deger + coalesce(val, 0) * inc / cnt;
    if have + inc >= need then
      perform 1 from public.turnuvalar where id = T.id for update;
      select count(*) into f from public.tr_bitis where turnuva = T.id and idx = i;
      insert into public.tr_bitis(turnuva, idx, birlik, puan) values (T.id, i, bid, greatest(T.n - f, 1));
    end if;
  end loop;
end $$;

-- Sıralama: puan, sonra ürün bedeli
create or replace function public.tr_sira(tid bigint) returns table(birlik bigint, puan int, deger numeric, sira int) language sql stable set search_path to '' as $$
  select b.birlik, coalesce(p.puan, 0)::int, coalesce(d.deger, 0),
    (row_number() over (order by coalesce(p.puan, 0) desc, coalesce(d.deger, 0) desc, b.birlik))::int
  from public.tr_birlik b
  left join (select x.birlik, sum(x.puan) puan from public.tr_bitis x where x.turnuva = tid group by x.birlik) p on p.birlik = b.birlik
  left join (select y.birlik, sum(y.deger) deger from public.tr_katki y where y.turnuva = tid group by y.birlik) d on d.birlik = b.birlik
  where b.turnuva = tid $$;

create or replace function public.tr_pay(tid bigint, who uuid) returns jsonb language plpgsql stable set search_path to '' as $$
declare K record; rk record; orn numeric := 0; tc jsonb;
begin
  select data->'turnuva' into tc from public.game_config where id = 1;
  select * into K from public.tr_katki where turnuva = tid and uid = who order by deger desc limit 1;
  if K.turnuva is null then return null; end if;
  select * into rk from public.tr_sira(tid) s where s.birlik = K.birlik;
  if rk.sira <= 3 then orn := (tc->'oran'->>(rk.sira - 1))::numeric; end if;
  return jsonb_build_object('sira', rk.sira, 'oran', orn, 'deger', round(K.deger)::int, 'c', round(K.deger * orn)::int, 'claimed', K.claimed);
end $$;

-- Ödül (act > trclaim içinden)
create or replace function public.tr_reward(who uuid, tid bigint) returns jsonb language plpgsql set search_path to '' as $$
declare T record; r jsonb;
begin
  select * into T from public.turnuvalar where id = tid;
  if T.id is null then raise exception 'gecersiz'; end if;
  if T.ends > now() then raise exception 'suruyor'; end if;
  perform 1 from public.tr_katki where turnuva = tid and uid = who and not claimed for update;
  if not found then raise exception 'alindi'; end if;
  r := public.tr_pay(tid, who);
  update public.tr_katki set claimed = true where turnuva = tid and uid = who;
  return r;
end $$;

create or replace function public.tr_view(tid bigint, who uuid) returns jsonb language plpgsql stable set search_path to '' as $$
declare T record; bl jsonb; mine jsonb;
begin
  select * into T from public.turnuvalar where id = tid;
  if T.id is null then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', s.birlik, 'name', x.name, 'uye', tb.uye, 'puan', s.puan, 'deger', round(s.deger)::int, 'sira', s.sira,
      'prog', (select coalesce(jsonb_object_agg(k, v), '{}') from (select k, sum((c.prog->>k)::int) v from public.tr_katki c, jsonb_object_keys(c.prog) k
                where c.turnuva = tid and c.birlik = s.birlik group by k) z),
      'bitis', (select coalesce(jsonb_object_agg(f.idx::text, f.puan), '{}') from public.tr_bitis f where f.turnuva = tid and f.birlik = s.birlik)) order by s.sira), '[]')
    into bl from public.tr_sira(tid) s join public.birlikler x on x.id = s.birlik join public.tr_birlik tb on tb.turnuva = tid and tb.birlik = s.birlik;
  select jsonb_build_object('birlik', c.birlik, 'prog', c.prog, 'deger', round(c.deger)::int) into mine from public.tr_katki c where c.turnuva = tid and c.uid = who limit 1;
  return jsonb_build_object('id', T.id, 'starts', (extract(epoch from T.starts) * 1000)::bigint, 'ends', (extract(epoch from T.ends) * 1000)::bigint,
    'done', T.ends <= now(), 'g', T.gorevler, 'n', T.n, 'b', bl, 'mine', mine, 'pay', case when T.ends <= now() then public.tr_pay(tid, who) end);
end $$;

-- Turnuva bilgisi (Birlik ekranı)
create or replace function public.tr_info() returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); bid bigint; S timestamptz; nxt timestamptz; cur jsonb; claims jsonb; tid bigint; tc jsonb; lead boolean := false; son text;
begin
  if me is null then raise exception 'oturum'; end if;
  perform public.tr_tick();
  select data->'turnuva' into tc from public.game_config where id = 1;
  S := public.tr_start(now()); nxt := S + interval '7 days';
  bid := public.bl_of(me);
  if bid is not null then
    lead := (select leader from public.birlikler where id = bid) = me;
    select t.id into tid from public.tr_birlik b join public.turnuvalar t on t.id = b.turnuva where b.birlik = bid order by t.id desc limit 1;
    select durum into son from public.tr_kayit where hafta = S and birlik = bid;
  end if;
  if tid is not null then cur := public.tr_view(tid, me); end if;
  select coalesce(jsonb_agg(public.tr_view(c.turnuva, me) order by c.turnuva), '[]') into claims
    from public.tr_katki c join public.turnuvalar t on t.id = c.turnuva where c.uid = me and not c.claimed and t.ends <= now();
  return jsonb_build_object('now', public.bv_now_ms(), 'cfg', tc, 'start', (extract(epoch from S) * 1000)::bigint, 'next', (extract(epoch from nxt) * 1000)::bigint,
    'lider', lead, 'kayit', bid is not null and exists(select 1 from public.tr_kayit where hafta = nxt and birlik = bid),
    'son', son, 'cur', cur, 'claims', claims);
end $$;

-- Lider: sonraki turnuvaya kaydol / kaydı geri al
create or replace function public.tr_kaydol(on_ boolean) returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); bid bigint; nxt timestamptz;
begin
  if me is null then raise exception 'oturum'; end if;
  bid := public.bl_of(me);
  if bid is null or (select leader from public.birlikler where id = bid) <> me then raise exception 'lider_degil'; end if;
  nxt := public.tr_start(now()) + interval '7 days';
  if on_ then insert into public.tr_kayit(hafta, birlik) values (nxt, bid) on conflict do nothing;
  else delete from public.tr_kayit where hafta = nxt and birlik = bid; end if;
end $$;

revoke all on function public.tr_start(timestamptz), public.tr_gorevler(text, int, boolean), public.tr_eslestir(timestamptz), public.tr_tick(),
  public.tr_add(uuid, text, text, int, numeric), public.tr_sira(bigint), public.tr_pay(bigint, uuid), public.tr_reward(uuid, bigint), public.tr_view(bigint, uuid)
  from public, anon, authenticated;
revoke all on function public.tr_info(), public.tr_kaydol(boolean) from public, anon;
grant execute on function public.tr_info(), public.tr_kaydol(boolean) to authenticated;

-- act: hasat, hayvan/ağaç ürünü, atölye ürünü, kervan sandığı ve sipariş teslimi turnuvaya sayılır; trclaim ödülü verir
do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$        x := public.bl_add(uid, o->>'crop', n);
$q$;
  a2 text := $q$        x := public.bl_add(uid, b->>'fruit', n);
$q$;
  a3 text := $q$          s := public.bv_stat(s, 'mk_' || (o->>'t'), (e->>'q')::int);
$q$;
  a4 text := $q$        s := jsonb_set(s, array['kervan', 'cr', n::text, 'd'], '1');
$q$;
  a5 text := $q$        s := public.bv_stat(s, 'order', 1);
$q$;
  a6 text := $q$      elsif k = 'blclaim' then
$q$;
  a text;
begin
  foreach a in array array[a1, a2, a3, a4, a5, a6] loop
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'act tanimi beklenen gibi degil: %', a; end if;
  end loop;
  d := replace(d, a1, $q$        perform public.tr_add(uid, 'hasat', o->>'crop', n, n * coalesce((cfg->'items'->(o->>'crop')->>'p')::numeric, 0));
$q$ || a1);
  d := replace(d, a2, $q$        perform public.tr_add(uid, 'hasat', b->>'fruit', n, n * coalesce((cfg->'items'->(b->>'fruit')->>'p')::numeric, 0));
$q$ || a2);
  d := replace(d, a3, a3 || $q$          perform public.tr_add(uid, 'uretim', e->>'i', (e->>'q')::int, (e->>'q')::int * coalesce((cfg->'items'->(e->>'i')->>'p')::numeric, 0));
$q$);
  d := replace(d, a4, a4 || $q$        perform public.tr_add(uid, 'kervan', e->>'i', 1, (e->>'q')::int * coalesce((cfg->'items'->(e->>'i')->>'p')::numeric, 0));
$q$);
  d := replace(d, a5, a5 || $q$        perform public.tr_add(uid, 'siparis', null, 1, (select coalesce(sum(value::int * coalesce((cfg->'items'->key->>'p')::numeric, 0)), 0) from jsonb_each_text(e->'i')));
$q$);
  d := replace(d, a6, $q$      elsif k = 'trclaim' then
        tmp := public.tr_reward(uid, (op->>'id')::bigint);
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + (tmp->>'c')::int));
        if (tmp->>'sira')::int = 1 then s := public.bv_stat(s, 'turnuva_1', 1); end if;
        gres := gres || jsonb_build_array(jsonb_build_object('k', 'turnuva', 'r', tmp));
$q$ || a6);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
