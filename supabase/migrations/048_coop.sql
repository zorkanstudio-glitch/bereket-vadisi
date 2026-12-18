-- 048: CO-OP. Oyuncular birlikte hasat görevi yapar (en fazla 4 kişi, seviye 30'dan itibaren).
-- Görev panosu 5 saatte bir yenilenir (3 görev, oyuncunun açtığı ekinlerden, slot numarasından türetilir: herkes aynı slotta aynı görevi görür).
-- Katılım: 'arkadas' (kurucunun arkadaşları), 'acik' (herkes), 'kod' (6 haneli davet koduyla).
-- Görev ekinlerinin hasadı (act > harvest) kişinin etkin co-op'una sayılır; hedefe ulaşan ekin artık sayılmaz.
-- Süre bitince ya da hedefler dolunca kademe: bronz %50, gümüş %75, altın %100. Ödül act > coopclaim ile alınır.
-- Toplamın en az %10'unu getiren üyeye ek pay (%50).

update public.game_config set data = data || jsonb_build_object(
  'coop', jsonb_build_object('lv', 30, 'max', 4, 'slotH', 5, 'tiers', jsonb_build_array(0.5, 0.75, 1), 'rewardPct', 40, 'xpPer', 2,
    'bonusShare', 0.1, 'bonusPct', 50, 'goldBv', 2, 'minH', 8, 'maxH', 72),
  'path', jsonb_set(data->'path', '{30}', (data->'path'->'30') - 'soon'),
  'version', (data->>'version')::int + 1);

create table public.coops (
  id bigserial primary key,
  owner uuid not null references auth.users on delete cascade,
  quest jsonb not null,
  access text not null check (access in ('arkadas', 'acik', 'kod')),
  code text unique,
  created timestamptz not null default now(),
  ends timestamptz not null,
  done_at timestamptz
);
create table public.coop_members (
  coop bigint not null references public.coops on delete cascade,
  uid uuid not null references auth.users on delete cascade,
  joined timestamptz not null default now(),
  prog jsonb not null default '{}',
  claimed boolean not null default false,
  primary key (coop, uid)
);
create index coop_members_uid on public.coop_members(uid);
create index coops_open on public.coops(ends) where done_at is null;
alter table public.coops enable row level security;
alter table public.coop_members enable row level security;
-- Doğrudan erişim yok: her şey aşağıdaki fonksiyonlarla.

-- Bir slotun görev panosu (lv: oyuncu seviyesi; yalnızca açılmış ekinler)
create or replace function public.coop_board(lv int, slot bigint) returns jsonb language plpgsql stable set search_path to '' as $$
declare cfg jsonb; cc jsonb; pool text[]; np int; res jsonb := '[]'; q int; nc int; j int; pick text; picks text[]; tmax bigint; d bigint;
  items jsonb; c numeric; xp int; qty int; t bigint;
begin
  select data into cfg from public.game_config where id = 1; cc := cfg->'coop';
  select array_agg(k order by k) into pool from jsonb_each(cfg->'crops') e(k, v) where (v->>'lv')::int <= lv;
  np := coalesce(array_length(pool, 1), 0);
  if np = 0 then return res; end if;
  for q in 0..2 loop
    nc := least(np, q + 1); picks := '{}'; j := 0;
    while coalesce(array_length(picks, 1), 0) < nc and j < 50 loop
      pick := pool[1 + abs(hashtext(slot::text || ':' || q || ':' || j)) % np];
      if not pick = any(picks) then picks := picks || pick; end if;
      j := j + 1;
    end loop;
    tmax := 0; foreach pick in array picks loop tmax := greatest(tmax, (cfg->'crops'->pick->>'t')::bigint); end loop;
    d := least((cc->>'maxH')::int * 3600, greatest((cc->>'minH')::int * 3600, tmax * 3));
    d := ceil(d / 3600.0)::bigint * 3600;
    items := '{}'; c := 0; xp := 0;
    foreach pick in array picks loop
      t := (cfg->'crops'->pick->>'t')::bigint;
      qty := greatest(10, (round(25.0 * least(d::numeric / t, 4) / nc / 5) * 5)::int);
      items := items || jsonb_build_object(pick, qty);
      c := c + qty * coalesce((cfg->'items'->pick->>'p')::numeric, 0);
      xp := xp + qty * (cc->>'xpPer')::int;
    end loop;
    res := res || jsonb_build_array(jsonb_build_object('idx', q, 'slot', slot, 'i', items, 'd', d,
      'c', (round(c * (cc->>'rewardPct')::numeric / 100 / 10) * 10)::int, 'xp', xp, 'bv', (cc->>'goldBv')::int));
  end loop;
  return res;
end $$;

-- Arkadaş mı? (iki kayıttan birinin listesinde öbürü varsa)
create or replace function public.coop_friends(a uuid, b uuid) returns boolean language sql stable set search_path to '' as $$
  select exists(select 1 from public.saves where id = a and coalesce(data->'friends', '[]') ? b::text)
      or exists(select 1 from public.saves where id = b and coalesce(data->'friends', '[]') ? a::text)
$$;

-- Bir üyenin sonucu: kademe ve ödül
create or replace function public.coop_calc(cid bigint, who uuid) returns jsonb language plpgsql stable set search_path to '' as $$
declare cc jsonb; Q jsonb; tot numeric := 0; got numeric := 0; mine numeric := 0; all_ numeric := 0; k text; v int; s numeric; ratio numeric;
  tier int := 0; mult numeric := 0; share numeric := 0; c int; xp int; bv int := 0; bonus boolean := false;
begin
  select data->'coop' into cc from public.game_config where id = 1;
  select quest into Q from public.coops where id = cid;
  if Q is null then return null; end if;
  for k, v in select key, value::int from jsonb_each_text(Q->'i') loop
    select coalesce(sum((prog->>k)::numeric), 0) into s from public.coop_members where coop = cid;
    tot := tot + v; got := got + least(s, v); all_ := all_ + s;
    mine := mine + coalesce((select (prog->>k)::numeric from public.coop_members where coop = cid and uid = who), 0);
  end loop;
  ratio := case when tot > 0 then got / tot else 0 end;
  if ratio >= (cc->'tiers'->>2)::numeric then tier := 3; mult := 1;
  elsif ratio >= (cc->'tiers'->>1)::numeric then tier := 2; mult := (cc->'tiers'->>1)::numeric;
  elsif ratio >= (cc->'tiers'->>0)::numeric then tier := 1; mult := (cc->'tiers'->>0)::numeric; end if;
  share := case when all_ > 0 then mine / all_ else 0 end;
  bonus := tier > 0 and share >= (cc->>'bonusShare')::numeric;
  c := round((Q->>'c')::numeric * mult * (1 + case when bonus then (cc->>'bonusPct')::numeric / 100 else 0 end))::int;
  xp := round((Q->>'xp')::numeric * mult * (1 + case when bonus then (cc->>'bonusPct')::numeric / 100 else 0 end))::int;
  if tier = 3 then bv := coalesce((Q->>'bv')::int, 0); end if;
  return jsonb_build_object('tier', tier, 'ratio', round(ratio, 3), 'share', round(share, 3), 'bonus', bonus, 'c', c, 'xp', xp, 'bv', bv);
end $$;

-- Hasat sayımı (act > harvest içinden)
create or replace function public.coop_add(who uuid, crop text, n int) returns void language plpgsql set search_path to '' as $$
declare cid bigint; Q jsonb; need int; have numeric; inc int; k text; v int; fin boolean := true;
begin
  select c.id, c.quest into cid, Q from public.coops c join public.coop_members m on m.coop = c.id
    where m.uid = who and c.done_at is null and c.ends > now() limit 1;
  if cid is null or not (Q->'i' ? crop) then return; end if;
  perform 1 from public.coops where id = cid for update;
  need := (Q->'i'->>crop)::int;
  select coalesce(sum((prog->>crop)::numeric), 0) into have from public.coop_members where coop = cid;
  inc := least(n, greatest(0, need - have)::int);
  if inc <= 0 then return; end if;
  update public.coop_members set prog = prog || jsonb_build_object(crop, coalesce((prog->>crop)::int, 0) + inc) where coop = cid and uid = who;
  for k, v in select key, value::int from jsonb_each_text(Q->'i') loop
    select coalesce(sum((prog->>k)::numeric), 0) into have from public.coop_members where coop = cid;
    if have < v then fin := false; end if;
  end loop;
  if fin then update public.coops set done_at = now() where id = cid; end if;
end $$;

-- Ödülü al (act > coopclaim içinden): {c, xp, bv}
create or replace function public.coop_reward(who uuid, cid bigint) returns jsonb language plpgsql set search_path to '' as $$
declare C record; r jsonb;
begin
  select * into C from public.coops where id = cid;
  if C.id is null then raise exception 'gecersiz'; end if;
  if C.done_at is null and C.ends > now() then raise exception 'suruyor'; end if;
  perform 1 from public.coop_members where coop = cid and uid = who and not claimed for update;
  if not found then raise exception 'alindi'; end if;
  r := public.coop_calc(cid, who);
  update public.coop_members set claimed = true where coop = cid and uid = who;
  return r;
end $$;

create or replace function public.coop_lv(who uuid) returns int language sql stable set search_path to '' as $$
  select coalesce((data->>'lv')::int, 1) from public.saves where id = who $$;

create or replace function public.coop_active(who uuid) returns bigint language sql stable set search_path to '' as $$
  select c.id from public.coops c join public.coop_members m on m.coop = c.id
  where m.uid = who and c.done_at is null and c.ends > now() limit 1 $$;

-- Bir co-op'un görünümü
create or replace function public.coop_view(cid bigint, who uuid) returns jsonb language plpgsql stable set search_path to '' as $$
declare C record; mem jsonb; me boolean;
begin
  select * into C from public.coops where id = cid;
  me := exists(select 1 from public.coop_members where coop = cid and uid = who);
  select coalesce(jsonb_agg(jsonb_build_object('u', m.uid, 'name', coalesce(p.name, ''), 'farm', coalesce(p.farm, ''), 'lv', p.lv, 'prog', m.prog, 'claimed', m.claimed) order by m.joined), '[]')
    into mem from public.coop_members m left join public.players p on p.id = m.uid where m.coop = cid;
  return jsonb_build_object('id', C.id, 'owner', C.owner, 'access', C.access, 'code', case when me then C.code end, 'q', C.quest,
    'ends', (extract(epoch from C.ends) * 1000)::bigint, 'done', C.done_at is not null or C.ends <= now(), 'm', mem,
    'res', case when me then public.coop_calc(cid, who) end);
end $$;

-- CO-OP sekmesi: pano, benimkiler, katılabileceklerim
create or replace function public.coop_list() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := auth.uid(); cc jsonb; lv int; slot bigint; hrs int; mine jsonb; open_ jsonb; act_ bigint;
begin
  if me is null then raise exception 'oturum'; end if;
  select data->'coop' into cc from public.game_config where id = 1;
  lv := public.coop_lv(me); hrs := (cc->>'slotH')::int;
  slot := floor(extract(epoch from now()) / (hrs * 3600))::bigint;
  act_ := public.coop_active(me);
  select coalesce(jsonb_agg(public.coop_view(c.id, me) order by c.created desc), '[]') into mine
    from public.coops c join public.coop_members m on m.coop = c.id
    where m.uid = me and (c.done_at is null and c.ends > now() or not m.claimed);
  select coalesce(jsonb_agg(public.coop_view(x.id, me) order by x.created desc), '[]') into open_ from (
    select c.id, c.created from public.coops c
    where c.done_at is null and c.ends > now() + interval '30 minutes'
      and not exists(select 1 from public.coop_members m where m.coop = c.id and m.uid = me)
      and (select count(*) from public.coop_members m where m.coop = c.id) < (cc->>'max')::int
      and (c.access = 'acik' or c.access = 'arkadas' and public.coop_friends(c.owner, me))
      and not exists(select 1 from public.blocks b where b.blocker = me and b.blocked = c.owner)
    order by c.created desc limit 30) x;
  return jsonb_build_object('lv', lv, 'need', (cc->>'lv')::int, 'max', (cc->>'max')::int, 'active', act_,
    'board', public.coop_board(lv, slot), 'next', ((slot + 1) * hrs * 3600 * 1000)::bigint, 'now', public.bv_now_ms(),
    'mine', mine, 'open', open_);
end $$;

create or replace function public.coop_create(idx int, acc text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); cc jsonb; lv int; slot bigint; Q jsonb; cid bigint; cd text; tries int := 0;
begin
  if me is null then raise exception 'oturum'; end if;
  if public.bv_banned(me) then raise exception 'yasakli'; end if;
  select data->'coop' into cc from public.game_config where id = 1;
  lv := public.coop_lv(me);
  if lv < (cc->>'lv')::int then raise exception 'seviye'; end if;
  if acc not in ('arkadas', 'acik', 'kod') then raise exception 'gecersiz'; end if;
  if public.coop_active(me) is not null then raise exception 'coop_var'; end if;
  slot := floor(extract(epoch from now()) / ((cc->>'slotH')::int * 3600))::bigint;
  Q := public.coop_board(lv, slot)->idx;
  if Q is null then raise exception 'gecersiz'; end if;
  if acc = 'kod' then
    loop
      cd := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 6));
      exit when not exists(select 1 from public.coops where code = cd);
      tries := tries + 1; if tries > 20 then raise exception 'kod'; end if;
    end loop;
  end if;
  insert into public.coops(owner, quest, access, code, ends) values (me, Q, acc, cd, now() + make_interval(secs => (Q->>'d')::int)) returning id into cid;
  insert into public.coop_members(coop, uid) values (cid, me);
  return public.coop_view(cid, me);
end $$;

create or replace function public.coop_join(cid bigint, kod text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); cc jsonb; C record;
begin
  if me is null then raise exception 'oturum'; end if;
  if public.bv_banned(me) then raise exception 'yasakli'; end if;
  select data->'coop' into cc from public.game_config where id = 1;
  if public.coop_lv(me) < (cc->>'lv')::int then raise exception 'seviye'; end if;
  if public.coop_active(me) is not null then raise exception 'coop_var'; end if;
  if kod is not null and kod <> '' then
    select * into C from public.coops where code = upper(trim(kod)) for update;
  else
    select * into C from public.coops where id = cid for update;
  end if;
  if C.id is null then raise exception 'coop_yok'; end if;
  if C.done_at is not null or C.ends <= now() then raise exception 'coop_bitti'; end if;
  if C.access = 'kod' and (kod is null or upper(trim(kod)) <> C.code) then raise exception 'coop_yok'; end if;
  if C.access = 'arkadas' and not public.coop_friends(C.owner, me) then raise exception 'coop_arkadas'; end if;
  if (select count(*) from public.coop_members where coop = C.id) >= (cc->>'max')::int then raise exception 'coop_dolu'; end if;
  insert into public.coop_members(coop, uid) values (C.id, me);
  return public.coop_view(C.id, me);
end $$;

-- Ayrıl: üye ayrılırsa katkısı gider. Kurucu yalnızken ayrılırsa co-op silinir; başkaları varsa kurucu ayrılamaz.
create or replace function public.coop_leave(cid bigint) returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); C record; n int;
begin
  if me is null then raise exception 'oturum'; end if;
  select * into C from public.coops where id = cid for update;
  if C.id is null then raise exception 'coop_yok'; end if;
  if C.done_at is not null or C.ends <= now() then raise exception 'coop_bitti'; end if;
  select count(*) into n from public.coop_members where coop = cid;
  if C.owner = me then
    if n > 1 then raise exception 'coop_kurucu'; end if;
    delete from public.coops where id = cid;
  else
    delete from public.coop_members where coop = cid and uid = me;
  end if;
end $$;

revoke all on function public.coop_board(int, bigint), public.coop_friends(uuid, uuid), public.coop_calc(bigint, uuid), public.coop_add(uuid, text, int),
  public.coop_reward(uuid, bigint), public.coop_lv(uuid), public.coop_active(uuid), public.coop_view(bigint, uuid) from public, anon, authenticated;
revoke all on function public.coop_list(), public.coop_create(int, text), public.coop_join(bigint, text), public.coop_leave(bigint) from public, anon;
grant execute on function public.coop_list(), public.coop_create(int, text), public.coop_join(bigint, text), public.coop_leave(bigint) to authenticated;

-- act: hasat co-op'a sayılır, coopclaim ödülü verir
do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$        s := public.bv_stat(s, 'harvest', n);
$q$;
  a2 text := $q$      elsif k = 'share' then
$q$;
  a text;
begin
  foreach a in array array[a1, a2] loop
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'act tanimi beklenen gibi degil: %', a; end if;
  end loop;
  d := replace(d, a1, a1 || $q$        perform public.coop_add(uid, o->>'crop', n);
$q$);
  d := replace(d, a2, $q$      elsif k = 'coopclaim' then
        tmp := public.coop_reward(uid, (op->>'id')::bigint);
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint + (tmp->>'c')::int));
        s := public.bv_addxp(s, cfg, (tmp->>'xp')::int);
        s := jsonb_set(s, '{bv}', to_jsonb(coalesce((s->>'bv')::int, 0) + (tmp->>'bv')::int));
        gres := gres || jsonb_build_array(jsonb_build_object('k', 'coop', 'r', tmp));

$q$ || a2);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
