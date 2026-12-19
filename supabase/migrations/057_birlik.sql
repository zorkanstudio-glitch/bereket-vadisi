-- 057: Birlikler (seviye 40). Lider birliği kurar; kapasite 5 ile başlar, başarılan her birlik görevi +1 (en fazla 30).
-- Katılım: başvuru + lider onayı; lider isterse birliği 'herkese açık' yapar (boş yer varsa onaysız katılım).
-- Birlik görevi: lider 3 seçenekten birini başlatır; 24 saat içinde üyeler kendi çiftliklerinde toplam hedefi toplar
-- (ekin hasadı act > harvest, hayvan/ağaç ürünü act > pick). Hedef, başlangıçtaki üye sayısıyla ölçeklenir.
-- Başarılırsa kapasite +1 ve katkı verenler katkılarının değerine göre altın + XP alır (act > blclaim). Aynı anda 1 görev.

update public.game_config set data = data || jsonb_build_object(
  'birlik', jsonb_build_object('lv', 40, 'cap0', 5, 'capMax', 30, 'hours', 24, 'perVal', 1200, 'rewardPct', 30, 'xpDiv', 8,
    'maxApps', 3, 'appH', 72),
  'path', jsonb_set(data->'path', '{40}', jsonb_build_object('n', 'Birlikler', 'd', 'Birlik kur ya da birine katıl, birlikçe görev yap', 'ic', 'birlik')),
  'version', (data->>'version')::int + 1);

create table public.birlikler (
  id bigserial primary key,
  name text not null,
  leader uuid not null references auth.users on delete cascade,
  cap int not null default 5,
  acik boolean not null default false,
  done int not null default 0,
  created timestamptz not null default now()
);
create unique index birlikler_name on public.birlikler(lower(name));
create table public.birlik_uyeler (
  birlik bigint not null references public.birlikler on delete cascade,
  uid uuid primary key references auth.users on delete cascade,
  joined timestamptz not null default now()
);
create index birlik_uyeler_b on public.birlik_uyeler(birlik);
create table public.birlik_basvuru (
  birlik bigint not null references public.birlikler on delete cascade,
  uid uuid not null references auth.users on delete cascade,
  at timestamptz not null default now(),
  primary key (birlik, uid)
);
create index birlik_basvuru_uid on public.birlik_basvuru(uid);
create table public.birlik_gorev (
  id bigserial primary key,
  birlik bigint not null references public.birlikler on delete cascade,
  quest jsonb not null,
  started timestamptz not null default now(),
  ends timestamptz not null,
  done_at timestamptz
);
create index birlik_gorev_b on public.birlik_gorev(birlik, started desc);
create table public.birlik_katki (
  gorev bigint not null references public.birlik_gorev on delete cascade,
  uid uuid not null references auth.users on delete cascade,
  prog jsonb not null default '{}',
  claimed boolean not null default false,
  primary key (gorev, uid)
);
create index birlik_katki_uid on public.birlik_katki(uid);
alter table public.birlikler enable row level security;
alter table public.birlik_uyeler enable row level security;
alter table public.birlik_basvuru enable row level security;
alter table public.birlik_gorev enable row level security;
alter table public.birlik_katki enable row level security;
-- Doğrudan erişim yok: her şey aşağıdaki fonksiyonlarla.

create or replace function public.bl_of(who uuid) returns bigint language sql stable set search_path to '' as $$
  select birlik from public.birlik_uyeler where uid = who $$;

create or replace function public.bl_active(bid bigint) returns bigint language sql stable set search_path to '' as $$
  select id from public.birlik_gorev where birlik = bid and done_at is null and ends > now() order by id desc limit 1 $$;

-- Görev seçenekleri (birliğe ve kaçıncı görev olduğuna göre sabit): 1, 2 ve 3 kalemli; miktar üye sayısıyla ölçeklenir
create or replace function public.bl_board(bid bigint, seq int, nmem int) returns jsonb language plpgsql stable set search_path to '' as $$
declare cfg jsonb; bc jsonb; pool text[]; np int; res jsonb := '[]'; q int; nc int; j int; pick text; picks text[]; items jsonb; tv numeric; tot numeric; p numeric; qty int; lv int;
begin
  select data into cfg from public.game_config where id = 1; bc := cfg->'birlik'; lv := (bc->>'lv')::int;
  select array_agg(k order by k) into pool from (
    select k from jsonb_each(cfg->'crops') e(k, v) where (v->>'lv')::int <= lv and (v->>'t')::int <= (bc->>'hours')::int * 1800
    union
    select distinct v->>'fruit' from jsonb_each(cfg->'buildings') e(k, v)
      where v->>'cat' in ('animal', 'tree') and v ? 'fruit' and coalesce((v->>'lv')::int, 1) <= lv and coalesce((v->>'ft')::int, 0) <= (bc->>'hours')::int * 1800 and v->>'bvc' is null and v->>'wild' is null
  ) x(k) where cfg->'items' ? k and coalesce((cfg->'items'->k->>'p')::numeric, 0) > 0;
  np := coalesce(array_length(pool, 1), 0);
  if np = 0 then return res; end if;
  for q in 0..2 loop
    nc := least(np, q + 1); picks := '{}'; j := 0;
    while coalesce(array_length(picks, 1), 0) < nc and j < 50 loop
      pick := pool[1 + abs(hashtext(bid::text || ':' || seq || ':' || q || ':' || j)) % np];
      if not pick = any(picks) then picks := picks || pick; end if;
      j := j + 1;
    end loop;
    items := '{}'; tot := 0;
    foreach pick in array picks loop
      p := (cfg->'items'->pick->>'p')::numeric;
      tv := (bc->>'perVal')::numeric / nc / p;
      qty := greatest(2, case when tv < 20 then ceil(tv) else ceil(tv / 5) * 5 end::int) * greatest(nmem, 1);
      items := items || jsonb_build_object(pick, qty); tot := tot + qty * p;
    end loop;
    res := res || jsonb_build_array(jsonb_build_object('idx', q, 'i', items, 'd', (bc->>'hours')::int * 3600,
      'c', round(tot * (bc->>'rewardPct')::numeric / 100)::int, 'xp', round(tot / (bc->>'xpDiv')::numeric)::int));
  end loop;
  return res;
end $$;

-- Bir üyenin bir görevden payı: katkısının değeri üzerinden altın ve XP (yalnızca başarılı görevde)
create or replace function public.bl_calc(gid bigint, who uuid) returns jsonb language plpgsql stable set search_path to '' as $$
declare cfg jsonb; bc jsonb; G record; pr jsonb; k text; v numeric := 0; n int := 0;
begin
  select data into cfg from public.game_config where id = 1; bc := cfg->'birlik';
  select * into G from public.birlik_gorev where id = gid;
  select prog into pr from public.birlik_katki where gorev = gid and uid = who;
  for k in select jsonb_object_keys(coalesce(pr, '{}')) loop
    n := n + (pr->>k)::int; v := v + (pr->>k)::int * coalesce((cfg->'items'->k->>'p')::numeric, 0);
  end loop;
  if G.done_at is null then return jsonb_build_object('ok', false, 'n', n, 'c', 0, 'xp', 0); end if;
  return jsonb_build_object('ok', true, 'n', n, 'c', round(v * (bc->>'rewardPct')::numeric / 100)::int, 'xp', round(v / (bc->>'xpDiv')::numeric)::int);
end $$;

-- Sayım (act > harvest / pick içinden). Hedefi dolan kalem artık sayılmaz. Hepsi dolunca görev biter, kapasite +1.
create or replace function public.bl_add(who uuid, item text, n int) returns int language plpgsql set search_path to '' as $$
declare bid bigint; gid bigint; Q jsonb; need int; have numeric; inc int; k text; v int; fin boolean := true; cm int;
begin
  bid := public.bl_of(who);
  if bid is null then return 0; end if;
  select id, quest into gid, Q from public.birlik_gorev where birlik = bid and done_at is null and ends > now() order by id desc limit 1 for update;
  if gid is null or not (Q->'i' ? item) then return 0; end if;
  need := (Q->'i'->>item)::int;
  select coalesce(sum((prog->>item)::numeric), 0) into have from public.birlik_katki where gorev = gid;
  inc := least(n, greatest(0, need - have)::int);
  if inc <= 0 then return 0; end if;
  insert into public.birlik_katki(gorev, uid, prog) values (gid, who, jsonb_build_object(item, inc))
    on conflict (gorev, uid) do update set prog = public.birlik_katki.prog || jsonb_build_object(item, coalesce((public.birlik_katki.prog->>item)::int, 0) + inc);
  for k, v in select key, value::int from jsonb_each_text(Q->'i') loop
    select coalesce(sum((prog->>k)::numeric), 0) into have from public.birlik_katki where gorev = gid;
    if have < v then fin := false; end if;
  end loop;
  if fin then
    select (data->'birlik'->>'capMax')::int into cm from public.game_config where id = 1;
    update public.birlik_gorev set done_at = now() where id = gid;
    update public.birlikler set cap = least(cm, cap + 1), done = done + 1 where id = bid;
  end if;
  return inc;
end $$;

-- Ödül (act > blclaim içinden): {c, xp}
create or replace function public.bl_reward(who uuid, gid bigint) returns jsonb language plpgsql set search_path to '' as $$
declare G record; r jsonb;
begin
  select * into G from public.birlik_gorev where id = gid;
  if G.id is null then raise exception 'gecersiz'; end if;
  if G.done_at is null and G.ends > now() then raise exception 'suruyor'; end if;
  perform 1 from public.birlik_katki where gorev = gid and uid = who and not claimed for update;
  if not found then raise exception 'alindi'; end if;
  r := public.bl_calc(gid, who);
  update public.birlik_katki set claimed = true where gorev = gid and uid = who;
  return r;
end $$;

create or replace function public.bl_gview(gid bigint, who uuid) returns jsonb language plpgsql stable set search_path to '' as $$
declare G record; tot jsonb; mem jsonb;
begin
  select * into G from public.birlik_gorev where id = gid;
  if G.id is null then return null; end if;
  select coalesce(jsonb_object_agg(k, s), '{}') into tot from (
    select k, sum((prog->>k)::int) s from public.birlik_katki, jsonb_object_keys(prog) k where gorev = gid group by k) x;
  select coalesce(jsonb_agg(jsonb_build_object('u', c.uid, 'n', (select coalesce(sum(value::int), 0) from jsonb_each_text(c.prog))) order by c.uid), '[]')
    into mem from public.birlik_katki c where c.gorev = gid;
  return jsonb_build_object('id', G.id, 'q', G.quest, 'ends', (extract(epoch from G.ends) * 1000)::bigint,
    'done', G.done_at is not null or G.ends <= now(), 'ok', G.done_at is not null, 'tot', tot, 'by', mem,
    'res', case when exists(select 1 from public.birlik_katki where gorev = gid and uid = who) then public.bl_calc(gid, who) end,
    'claimed', coalesce((select claimed from public.birlik_katki where gorev = gid and uid = who), true));
end $$;

-- Birlik sekmesi
create or replace function public.bl_info(ara text default null) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := auth.uid(); bc jsonb; lv int; bid bigint; Bl record; mem jsonb; apps jsonb; gid bigint; lastg bigint; claims jsonb; list jsonb; mine jsonb; n int;
begin
  if me is null then raise exception 'oturum'; end if;
  select data->'birlik' into bc from public.game_config where id = 1;
  lv := public.coop_lv(me); bid := public.bl_of(me);
  select coalesce(jsonb_agg(public.bl_gview(c.gorev, me) order by c.gorev), '[]') into claims
    from public.birlik_katki c join public.birlik_gorev g on g.id = c.gorev
    where c.uid = me and not c.claimed and g.done_at is not null;
  if bid is null then
    select coalesce(jsonb_agg(jsonb_build_object('id', b.birlik, 'name', x.name)), '[]') into apps
      from public.birlik_basvuru b join public.birlikler x on x.id = b.birlik where b.uid = me and b.at > now() - make_interval(hours => (bc->>'appH')::int);
    select coalesce(jsonb_agg(r order by (r->>'done')::int desc, (r->>'n')::int desc), '[]') into list from (
      select jsonb_build_object('id', b.id, 'name', b.name, 'cap', b.cap, 'acik', b.acik, 'done', b.done,
        'n', (select count(*) from public.birlik_uyeler u where u.birlik = b.id),
        'lider', coalesce((select coalesce(p.name, p.farm) from public.players p where p.id = b.leader), '')) r
      from public.birlikler b
      where (ara is null or ara = '' or b.name ilike '%' || replace(replace(ara, '%', ''), '_', '') || '%')
        and not exists(select 1 from public.blocks k where k.blocker = me and k.blocked = b.leader)
      order by (select count(*) from public.birlik_uyeler u where u.birlik = b.id) < b.cap desc, b.done desc, b.id desc limit 40) y;
    return jsonb_build_object('lv', lv, 'need', (bc->>'lv')::int, 'cfg', bc, 'now', public.bv_now_ms(), 'me', null,
      'apps', apps, 'list', list, 'claims', claims);
  end if;
  select * into Bl from public.birlikler where id = bid;
  select coalesce(jsonb_agg(jsonb_build_object('u', u.uid, 'name', coalesce(p.name, ''), 'farm', coalesce(p.farm, ''), 'lv', p.lv) order by u.joined), '[]')
    into mem from public.birlik_uyeler u left join public.players p on p.id = u.uid where u.birlik = bid;
  n := jsonb_array_length(mem);
  if Bl.leader = me then
    select coalesce(jsonb_agg(jsonb_build_object('u', b.uid, 'name', coalesce(p.name, ''), 'farm', coalesce(p.farm, ''), 'lv', p.lv) order by b.at), '[]')
      into apps from public.birlik_basvuru b left join public.players p on p.id = b.uid
      where b.birlik = bid and b.at > now() - make_interval(hours => (bc->>'appH')::int);
  end if;
  gid := public.bl_active(bid);
  select id into lastg from public.birlik_gorev where birlik = bid order by id desc limit 1;
  mine := jsonb_build_object('id', Bl.id, 'name', Bl.name, 'leader', Bl.leader, 'cap', Bl.cap, 'acik', Bl.acik, 'done', Bl.done, 'm', mem,
    'apps', coalesce(apps, '[]'), 'gorev', public.bl_gview(coalesce(gid, lastg), me),
    'board', case when Bl.leader = me and gid is null then public.bl_board(bid, Bl.done + (select count(*) from public.birlik_gorev where birlik = bid)::int, n) end);
  return jsonb_build_object('lv', lv, 'need', (bc->>'lv')::int, 'cfg', bc, 'now', public.bv_now_ms(), 'me', mine, 'claims', claims);
end $$;

create or replace function public.bl_create(ad text, acik boolean) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); bc jsonb; bid bigint;
begin
  if me is null then raise exception 'oturum'; end if;
  if public.bv_banned(me) then raise exception 'yasakli'; end if;
  select data->'birlik' into bc from public.game_config where id = 1;
  if public.coop_lv(me) < (bc->>'lv')::int then raise exception 'seviye'; end if;
  if public.bl_of(me) is not null then raise exception 'birlik_var'; end if;
  ad := regexp_replace(trim(coalesce(ad, '')), '\s+', ' ', 'g');
  if ad !~ '^[A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû0-9 ]{3,20}$' then raise exception 'birlik_adi'; end if;
  if exists(select 1 from public.birlikler where lower(name) = lower(ad)) then raise exception 'birlik_alinmis'; end if;
  insert into public.birlikler(name, leader, cap, acik) values (ad, me, (bc->>'cap0')::int, coalesce(acik, false)) returning id into bid;
  insert into public.birlik_uyeler(birlik, uid) values (bid, me);
  delete from public.birlik_basvuru where uid = me;
  return jsonb_build_object('id', bid);
end $$;

-- Başvur: birlik herkese açıksa ve yer varsa hemen katılır; değilse başvuru bırakır
create or replace function public.bl_apply(bid bigint) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); bc jsonb; Bl record;
begin
  if me is null then raise exception 'oturum'; end if;
  if public.bv_banned(me) then raise exception 'yasakli'; end if;
  select data->'birlik' into bc from public.game_config where id = 1;
  if public.coop_lv(me) < (bc->>'lv')::int then raise exception 'seviye'; end if;
  if public.bl_of(me) is not null then raise exception 'birlik_var'; end if;
  select * into Bl from public.birlikler where id = bid for update;
  if Bl.id is null then raise exception 'birlik_yok'; end if;
  if exists(select 1 from public.blocks k where k.blocker = Bl.leader and k.blocked = me) then raise exception 'birlik_yok'; end if;
  if (select count(*) from public.birlik_uyeler where birlik = bid) >= Bl.cap then raise exception 'birlik_dolu'; end if;
  if Bl.acik then
    insert into public.birlik_uyeler(birlik, uid) values (bid, me);
    delete from public.birlik_basvuru where uid = me;
    return jsonb_build_object('joined', true);
  end if;
  delete from public.birlik_basvuru where uid = me and at <= now() - make_interval(hours => (bc->>'appH')::int);
  if not exists(select 1 from public.birlik_basvuru where birlik = bid and uid = me)
     and (select count(*) from public.birlik_basvuru where uid = me) >= (bc->>'maxApps')::int then raise exception 'basvuru_sinir'; end if;
  insert into public.birlik_basvuru(birlik, uid) values (bid, me) on conflict (birlik, uid) do update set at = now();
  return jsonb_build_object('joined', false);
end $$;

create or replace function public.bl_unapply(bid bigint) returns void language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is null then raise exception 'oturum'; end if;
  delete from public.birlik_basvuru where birlik = bid and uid = auth.uid();
end $$;

-- Lider: başvuruyu kabul et / reddet
create or replace function public.bl_decide(who uuid, ok boolean) returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); bid bigint; Bl record;
begin
  if me is null then raise exception 'oturum'; end if;
  bid := public.bl_of(me);
  select * into Bl from public.birlikler where id = bid for update;
  if Bl.id is null or Bl.leader <> me then raise exception 'lider_degil'; end if;
  if not exists(select 1 from public.birlik_basvuru where birlik = bid and uid = who) then raise exception 'basvuru_yok'; end if;
  delete from public.birlik_basvuru where birlik = bid and uid = who;
  if not ok then return; end if;
  if public.bl_of(who) is not null then raise exception 'baska_birlikte'; end if;
  if (select count(*) from public.birlik_uyeler where birlik = bid) >= Bl.cap then raise exception 'birlik_dolu'; end if;
  insert into public.birlik_uyeler(birlik, uid) values (bid, who);
  delete from public.birlik_basvuru where uid = who;
end $$;

create or replace function public.bl_kick(who uuid) returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); bid bigint;
begin
  if me is null then raise exception 'oturum'; end if;
  bid := public.bl_of(me);
  if bid is null or (select leader from public.birlikler where id = bid) <> me then raise exception 'lider_degil'; end if;
  if who = me then raise exception 'gecersiz'; end if;
  delete from public.birlik_uyeler where birlik = bid and uid = who;
end $$;

create or replace function public.bl_set(acik boolean) returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); bid bigint;
begin
  if me is null then raise exception 'oturum'; end if;
  bid := public.bl_of(me);
  if bid is null or (select leader from public.birlikler where id = bid) <> me then raise exception 'lider_degil'; end if;
  update public.birlikler set acik = coalesce(bl_set.acik, false) where id = bid;
end $$;

-- Ayrıl: lider ayrılırsa liderlik en eski üyeye geçer; tek başınaysa birlik kapanır
create or replace function public.bl_leave() returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); bid bigint; Bl record; nxt uuid;
begin
  if me is null then raise exception 'oturum'; end if;
  bid := public.bl_of(me);
  if bid is null then raise exception 'birlik_yok'; end if;
  select * into Bl from public.birlikler where id = bid for update;
  delete from public.birlik_uyeler where uid = me;
  if Bl.leader = me then
    select uid into nxt from public.birlik_uyeler where birlik = bid order by joined limit 1;
    if nxt is null then delete from public.birlikler where id = bid;
    else update public.birlikler set leader = nxt where id = bid; end if;
  end if;
end $$;

-- Lider görevi başlatır (aynı anda bir görev)
create or replace function public.bl_start(idx int) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); bid bigint; Bl record; Q jsonb; n int;
begin
  if me is null then raise exception 'oturum'; end if;
  bid := public.bl_of(me);
  select * into Bl from public.birlikler where id = bid for update;
  if Bl.id is null or Bl.leader <> me then raise exception 'lider_degil'; end if;
  if public.bl_active(bid) is not null then raise exception 'gorev_var'; end if;
  select count(*) into n from public.birlik_uyeler where birlik = bid;
  Q := public.bl_board(bid, Bl.done + (select count(*) from public.birlik_gorev where birlik = bid)::int, n)->idx;
  if Q is null then raise exception 'gecersiz'; end if;
  insert into public.birlik_gorev(birlik, quest, ends) values (bid, Q || jsonb_build_object('n', n), now() + make_interval(secs => (Q->>'d')::int));
  return Q;
end $$;

revoke all on function public.bl_of(uuid), public.bl_active(bigint), public.bl_board(bigint, int, int), public.bl_calc(bigint, uuid),
  public.bl_add(uuid, text, int), public.bl_reward(uuid, bigint), public.bl_gview(bigint, uuid) from public, anon, authenticated;
revoke all on function public.bl_info(text), public.bl_create(text, boolean), public.bl_apply(bigint), public.bl_unapply(bigint),
  public.bl_decide(uuid, boolean), public.bl_kick(uuid), public.bl_set(boolean), public.bl_leave(), public.bl_start(int) from public, anon;
grant execute on function public.bl_info(text), public.bl_create(text, boolean), public.bl_apply(bigint), public.bl_unapply(bigint),
  public.bl_decide(uuid, boolean), public.bl_kick(uuid), public.bl_set(boolean), public.bl_leave(), public.bl_start(int) to authenticated;

-- act: hasat ve hayvan/ağaç ürünü birlik görevine sayılır; blclaim ödülü verir
do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$        x := public.coop_add(uid, o->>'crop', n);
$q$;
  a2 text := $q$        s := public.bv_stat(s, 'p_' || (b->>'fruit'), n);
$q$;
  a3 text := $q$      elsif k = 'coopclaim' then
$q$;
  a text;
begin
  foreach a in array array[a1, a2, a3] loop
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'act tanimi beklenen gibi degil: %', a; end if;
  end loop;
  d := replace(d, a1, $q$        x := public.bl_add(uid, o->>'crop', n);
        if x > 0 then s := public.bv_stat(s, 'birlik_hasat', x); end if;
$q$ || a1);
  d := replace(d, a2, a2 || $q$        x := public.bl_add(uid, b->>'fruit', n);
        if x > 0 then s := public.bv_stat(s, 'birlik_hasat', x); end if;
$q$);
  d := replace(d, a3, $q$      elsif k = 'blclaim' then
        tmp := public.bl_reward(uid, (op->>'id')::bigint);
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + (tmp->>'c')::int));
        s := public.bv_addxp(s, cfg, (tmp->>'xp')::int);
        if (tmp->>'ok')::boolean then s := public.bv_stat(s, 'birlik', 1); end if;
        gres := gres || jsonb_build_array(jsonb_build_object('k', 'birlik', 'r', tmp));
$q$ || a3);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
